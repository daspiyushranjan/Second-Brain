import { prisma } from "@/db/prisma";
import { chunkText } from "./chunking";
import { generateEmbedding } from "@/services/llm/embeddings";
import { logger } from "@/utils/logger";
import { randomUUID } from "crypto";

export interface RetrievedKnowledgeItem {
  id: string;
  documentId: string | null;
  eventId: string | null;
  title: string | null;
  content: string;
  chunkIndex: number;
  documentTitle?: string | null;
  similarity: number;
}

/**
 * Ingests a document's raw text:
 * 1. Chunks the text content.
 * 2. Generates 1536-dimensional embeddings.
 * 3. Persists chunks and vectors to Supabase PostgreSQL knowledge_chunks table.
 * 4. Updates document status to INDEXED.
 */
export async function ingestDocumentChunks(
  documentId: string,
  eventId: string | null,
  title: string,
  rawText: string
): Promise<{ chunksIndexed: number }> {
  try {
    // 1. Mark document as PARSING if it exists
    const docExists = await prisma.document.findUnique({ where: { id: documentId } }).catch(() => null);
    if (!docExists) {
      logger.warn(`Document ${documentId} not found in database; skipping chunk persistence.`);
      return { chunksIndexed: 0 };
    }

    await prisma.document.update({
      where: { id: documentId },
      data: { status: "PARSING" },
    }).catch(() => null);

    const chunks = chunkText(rawText);
    logger.info(`Chunked document "${title}" into ${chunks.length} chunks`);

    let validEventId: string | null = null;
    if (eventId) {
      const ev = await prisma.event.findUnique({ where: { id: eventId } }).catch(() => null);
      if (ev) validEventId = ev.id;
    }

    // 2. Remove any previous chunks for this document
    await prisma.knowledgeChunk.deleteMany({
      where: { documentId },
    });

    // 3. Generate embeddings and persist chunks
    let indexedCount = 0;
    for (const chunk of chunks) {
      const chunkId = randomUUID();
      const embedding = await generateEmbedding(chunk.content);
      const vectorString = `[${embedding.join(",")}]`;

      await prisma.$queryRawUnsafe(
        `INSERT INTO knowledge_chunks ("id", "documentId", "eventId", "title", "content", "embedding", "chunkIndex", "tokenCount", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, NOW(), NOW())`,
        chunkId,
        documentId,
        validEventId,
        title,
        chunk.content,
        vectorString,
        chunk.chunkIndex,
        chunk.tokenCount
      );

      indexedCount++;
    }

    // 4. Mark document as INDEXED
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "INDEXED" },
    }).catch(() => null);

    logger.info(`Successfully indexed ${indexedCount} chunks for document "${title}"`);
    return { chunksIndexed: indexedCount };
  } catch (error) {
    logger.error(`Failed to ingest chunks for document "${title}"`, error);
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "FAILED" },
    }).catch(() => {});
    throw error;
  }
}

/**
 * Searches the Knowledge Base using vector cosine similarity against Supabase pgvector.
 * Gracefully falls back to text search if vector search is unavailable.
 */
export async function searchKnowledgeBase(
  query: string,
  eventId?: string | null,
  limit = 5
): Promise<RetrievedKnowledgeItem[]> {
  try {
    const queryEmbedding = await generateEmbedding(query);
    const vectorString = `[${queryEmbedding.join(",")}]`;

    // Perform vector cosine distance query via pgvector (<=>)
    const rawResults = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        documentId: string | null;
        eventId: string | null;
        title: string | null;
        content: string;
        chunkIndex: number;
        documentTitle: string | null;
        similarity: number;
      }>
    >(
      `SELECT 
         kc."id",
         kc."documentId",
         kc."eventId",
         kc."title",
         kc."content",
         kc."chunkIndex",
         d."title" as "documentTitle",
         (1 - (kc."embedding" <=> $1::vector))::float as "similarity"
       FROM knowledge_chunks kc
       LEFT JOIN documents d ON kc."documentId" = d."id"
       WHERE ($2::text IS NULL OR kc."eventId" = $2::text)
         AND kc."embedding" IS NOT NULL
       ORDER BY kc."embedding" <=> $1::vector ASC
       LIMIT $3`,
      vectorString,
      eventId || null,
      limit
    );

    return rawResults.map((r) => ({
      id: r.id,
      documentId: r.documentId,
      eventId: r.eventId,
      title: r.title,
      content: r.content,
      chunkIndex: r.chunkIndex,
      documentTitle: r.documentTitle,
      similarity: Number(r.similarity) || 0,
    }));
  } catch (error) {
    logger.warn("Vector similarity query failed, falling back to basic text retrieval", { error: String(error) });

    // Fallback: full-text search across content and title
    const fallbackChunks = await prisma.knowledgeChunk.findMany({
      where: {
        AND: [
          eventId ? { eventId } : {},
          {
            OR: [
              { content: { contains: query, mode: "insensitive" } },
              { title: { contains: query, mode: "insensitive" } },
            ],
          },
        ],
      },
      take: limit,
      include: {
        document: { select: { title: true } },
      },
    });

    return fallbackChunks.map((c) => ({
      id: c.id,
      documentId: c.documentId,
      eventId: c.eventId,
      title: c.title,
      content: c.content,
      chunkIndex: c.chunkIndex,
      documentTitle: c.document?.title || null,
      similarity: 0.8,
    }));
  }
}
