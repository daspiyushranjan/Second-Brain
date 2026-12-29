import { prisma } from "@/db/prisma";
import { Prisma } from "@prisma/client";

export interface RecordActivityParams {
  eventId?: string | null;
  userId?: string | null;
  agentName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown> | Prisma.InputJsonValue | null;
  severity?: "INFO" | "WARNING" | "ERROR" | "SUCCESS";
}

/**
 * Persists an activity log entry to the database.
 * Supports executing within an existing Prisma transaction client or the singleton client.
 */
export async function logActivity(
  params: RecordActivityParams,
  tx?: Prisma.TransactionClient
) {
  const client = tx || prisma;
  return client.activityLog.create({
    data: {
      eventId: params.eventId || null,
      userId: params.userId || null,
      agentName: params.agentName || "System Core",
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId || null,
      details: (params.details as Prisma.InputJsonValue) || Prisma.JsonNull,
      severity: params.severity || "INFO",
    },
  });
}
