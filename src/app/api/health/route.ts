import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const startTime = Date.now();
  let dbStatus = "unreachable";
  let vectorExtensionStatus = "unknown";
  let dbError: string | null = null;

  try {
    // Run database reachability and pgvector extension checks in parallel
    const [, extensionCheck] = await Promise.all([
      prisma.$queryRaw`SELECT 1 as healthy`,
      prisma.$queryRaw<Array<{ extname: string }>>`
        SELECT extname FROM pg_extension WHERE extname = 'vector'
      `,
    ]);
    dbStatus = "connected";
    vectorExtensionStatus = extensionCheck.length > 0 ? "enabled" : "missing";
  } catch (err: unknown) {
    dbStatus = "error";
    dbError = err instanceof Error ? err.message : String(err);
    logger.error("Health check database query failed", err);
  }

  const durationMs = Date.now() - startTime;
  const isHealthy = dbStatus === "connected";

  const payload = {
    status: isHealthy ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || "development",
    services: {
      database: {
        status: dbStatus,
        latencyMs: durationMs,
        pgvector: vectorExtensionStatus,
        error: dbError,
      },
      agents: {
        total: 6,
        status: "ready",
      },
    },
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
  });
}
