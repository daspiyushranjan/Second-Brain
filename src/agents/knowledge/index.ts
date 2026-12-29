import {
  AgentContext,
  AgentResult,
  BaseAgent,
  KnowledgeInput,
  KnowledgeOutput,
  RetrievedChunk,
} from "../types";
import { searchKnowledgeBase } from "@/services/knowledge/vector-store";
import { llmClient } from "@/services/llm/client";
import { recordAgentRun } from "@/utils/agent-runs";
import { logger } from "@/utils/logger";

/**
 * KNOWLEDGE AGENT
 * Role: System's memory. Stores and processes event information, documents, and emails;
 * retrieves relevant information; connects related information.
 * Uses Supabase pgvector and RAG so answers come strictly from stored data.
 */
export class KnowledgeAgent implements BaseAgent<KnowledgeInput, KnowledgeOutput> {
  readonly name = "knowledge" as const;
  readonly description = "Memory and RAG retrieval agent backed by Supabase pgvector.";

  async execute(input: KnowledgeInput, context: AgentContext): Promise<AgentResult<KnowledgeOutput>> {
    const startTime = Date.now();
    logger.info("KnowledgeAgent executing query", { query: input.query, context });

    try {
      const topK = input.topK || 5;
      const eventId = input.filterByEventId || context.eventId || null;

      // 1. Vector similarity search against Supabase pgvector
      const retrieved = await searchKnowledgeBase(input.query, eventId, topK);

      const relevantChunks: RetrievedChunk[] = retrieved.map((item) => ({
        documentId: item.documentId || "unknown",
        title: item.documentTitle || item.title || "Document",
        content: item.content,
        score: item.similarity,
        metadata: { chunkIndex: item.chunkIndex },
      }));

      // 2. Synthesize answer with LLM if chunks exist
      let synthesizedAnswer = "No relevant knowledge base documents found matching your query.";
      let confidenceScore = 0.0;

      if (relevantChunks.length > 0) {
        const contextText = relevantChunks
          .map((c, i) => `[Source ${i + 1}: ${c.title}]\n${c.content}`)
          .join("\n\n---\n\n");

        const prompt = `Context Information:\n${contextText}\n\nQuestion: ${input.query}\n\nPlease synthesize a concise, accurate answer based strictly on the provided context information.`;

        const systemPrompt =
          "You are the Knowledge Agent for Second Brain, an autonomous event operations platform. Answer the question using ONLY the provided sources. Do not speculate or invent facts not present in the sources. Cite the source document title when referencing details.";

        try {
          const llmRes = await llmClient.generateCompletion({
            prompt,
            systemPrompt,
            temperature: 0.1,
          });
          synthesizedAnswer = llmRes.content.trim();
          confidenceScore = relevantChunks[0]?.score > 0.7 ? 0.95 : 0.8;
        } catch (llmErr) {
          logger.warn("KnowledgeAgent LLM synthesis failed, returning raw chunks", { error: String(llmErr) });
          synthesizedAnswer = relevantChunks.map((c) => c.content).slice(0, 2).join("\n\n");
          confidenceScore = 0.6;
        }
      }

      const output: KnowledgeOutput = {
        relevantChunks,
        synthesizedAnswer,
        confidenceScore,
      };

      await recordAgentRun({
        agentName: this.name,
        status: "COMPLETED",
        input,
        output,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });

      return {
        agentName: this.name,
        status: "completed",
        output,
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error("KnowledgeAgent execution failed", error);

      await recordAgentRun({
        agentName: this.name,
        status: "FAILED",
        input,
        error: errMsg,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });

      return {
        agentName: this.name,
        status: "failed",
        error: {
          code: "KNOWLEDGE_AGENT_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }
}

export const knowledgeAgent = new KnowledgeAgent();
