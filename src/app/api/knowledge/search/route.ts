import { NextRequest } from "next/server";
import { successResponse, errorResponse } from "@/utils/response";
import { searchKnowledgeBase } from "@/services/knowledge/vector-store";
import { knowledgeAgent } from "@/agents/knowledge";

export const dynamic = "force-dynamic";

const MAX_QUERY_LENGTH = 2000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const searchRateLimiter = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  // Prevent unbounded map growth
  if (searchRateLimiter.size > 500) {
    for (const [k, v] of searchRateLimiter.entries()) {
      if (now >= v.resetAt) searchRateLimiter.delete(k);
    }
  }
  const entry = searchRateLimiter.get(ip);
  if (!entry || now >= entry.resetAt) {
    searchRateLimiter.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  entry.count++;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "localhost";
    if (!checkRateLimit(clientIp)) {
      return errorResponse(new Error("Rate limit exceeded. Please wait a minute."), "Too many requests", 429);
    }

    const body = await req.json();
    const query = String(body.query || "").trim();
    const eventId = body.eventId ? String(body.eventId) : undefined;
    const topK = body.topK ? Math.min(Math.max(Number(body.topK), 1), 20) : 5;

    if (!query) {
      return errorResponse(new Error("Search query cannot be empty"), "Query required", 400);
    }
    if (query.length > MAX_QUERY_LENGTH) {
      return errorResponse(new Error(`Search query exceeds ${MAX_QUERY_LENGTH} characters`), "Query too long", 400);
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
