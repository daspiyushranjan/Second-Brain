import { NextRequest } from "next/server";
import { successResponse, errorResponse } from "@/utils/response";
import { searchKnowledgeBase } from "@/services/knowledge/vector-store";
import { knowledgeAgent } from "@/agents/knowledge";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const query = String(body.query || "").trim();
    const eventId = body.eventId ? String(body.eventId) : undefined;
    const topK = body.topK ? Number(body.topK) : 5;

    if (!query) {
      return errorResponse(new Error("Search query cannot be empty"), "Query required", 400);
    }

    // Call Knowledge Agent RAG
    const result = await knowledgeAgent.execute(
      {
        query,
        filterByEventId: eventId,
        topK,
      },
      {
        eventId,
        timestamp: new Date().toISOString(),
      }
    );

    return successResponse({
      query,
      answer: result.output?.synthesizedAnswer,
      confidenceScore: result.output?.confidenceScore,
      relevantChunks: result.output?.relevantChunks || [],
    });
  } catch (error) {
    return errorResponse(error, "Failed to execute knowledge base search");
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get("query") || searchParams.get("q") || "";
    const eventId = searchParams.get("eventId") || undefined;
    const limit = Number(searchParams.get("limit") || 5);

    if (!query.trim()) {
      return errorResponse(new Error("Query parameter 'query' is required"), "Query required", 400);
    }

    const matches = await searchKnowledgeBase(query, eventId, limit);
    return successResponse({
      query,
      matches,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve vector matches");
  }
}
