import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UploadDocumentSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { ingestDocumentChunks } from "@/services/knowledge/vector-store";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get("query") || searchParams.get("search");
    const eventId = searchParams.get("eventId");

    const [documents, totalChunks] = await Promise.all([
      prisma.document.findMany({
        relationLoadStrategy: "join",
        where: {
          ...(eventId ? { eventId } : {}),
          ...(query
            ? {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { rawText: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        take: 100,
        orderBy: { createdAt: "desc" },
        include: {
          event: { select: { id: true, name: true } },
          _count: {
            select: { chunks: true },
          },
        },
      }),
      prisma.knowledgeChunk.count(),
    ]);

    return successResponse({
      totalDocuments: documents.length,
      totalChunks,
      documents,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve knowledge base items");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = UploadDocumentSchema.parse(body);

    const document = await prisma.$transaction(async (tx) => {
      let targetEventId = validated.eventId;
      if (!targetEventId) {
        const firstEvent = await tx.event.findFirst({ select: { id: true } });
        targetEventId = firstEvent?.id || null;
      }

      const doc = await tx.document.create({
        data: {
          title: validated.title,
          fileType: validated.fileType,
          rawText: validated.rawText,
          status: "UPLOADED", // Pending embedding generation in Loop 4
          eventId: targetEventId,
          fileSize: Buffer.byteLength(validated.rawText, "utf8"),
        },
        include: {
          event: { select: { id: true, name: true } },
        },
      });

      await logActivity(
        {
          eventId: targetEventId,
          action: "Uploaded Document",
          entityType: "Document",
          entityId: doc.id,
          details: {
            title: doc.title,
            fileType: doc.fileType,
            bytes: doc.fileSize,
            status: "UPLOADED",
          },
          severity: "SUCCESS",
        },
        tx
      );

      return doc;
    });

    // Ingest and generate embeddings for knowledge base in real-time
    try {
      await ingestDocumentChunks(
        document.id,
        document.eventId,
        document.title,
        validated.rawText
      );
    } catch (ingestErr) {
      logger.warn(`Background chunk ingestion warning for document ${document.id}:`, { error: String(ingestErr) });
    }

    const reloaded = await prisma.document.findUnique({
      where: { id: document.id },
      include: {
        event: { select: { id: true, name: true } },
        _count: { select: { chunks: true } },
      },
    });

    return successResponse(reloaded || document, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create document");
  }
}
