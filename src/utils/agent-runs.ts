import { prisma } from "@/db/prisma";
import { logActivity } from "@/utils/activity";
import { logger } from "@/utils/logger";
import { AgentName } from "@/agents/types";
import { Prisma } from "@prisma/client";

export interface LogAgentRunParams {
  agentName: AgentName;
  status: "RUNNING" | "WAITING_APPROVAL" | "COMPLETED" | "FAILED";
  triggerType?: string;
  input?: unknown;
  output?: unknown;
  error?: string | null;
  durationMs?: number;
  eventId?: string | null;
  workflowId?: string | null;
}

/**
 * Persists an agent execution run in the agent_runs table and logs an activity audit record.
 */
export async function recordAgentRun(params: LogAgentRunParams) {
  try {
    let validEventId: string | null = null;
    if (params.eventId) {
      const ev = await prisma.event.findUnique({ where: { id: params.eventId } }).catch(() => null);
      if (ev) validEventId = ev.id;
    }

    const run = await prisma.agentRun.create({
      data: {
        agentName: params.agentName,
        triggerType: params.triggerType || "autonomous_agent",
        status: params.status,
        input: params.input ? (params.input as Prisma.InputJsonValue) : Prisma.JsonNull,
        output: params.output ? (params.output as Prisma.InputJsonValue) : Prisma.JsonNull,
        error: params.error ? ({ message: params.error } as Prisma.InputJsonValue) : undefined,
        executionDurationMs: params.durationMs || null,
        eventId: validEventId,
        workflowId: params.workflowId || null,
        completedAt: params.status === "COMPLETED" || params.status === "FAILED" ? new Date() : null,
      },
    });

    await logActivity({
      agentName: params.agentName,
      eventId: params.eventId || undefined,
      action: `Agent [${params.agentName}] ${params.status.toLowerCase()}`,
      entityType: "AgentRun",
      entityId: run.id,
      severity: params.status === "FAILED" ? "ERROR" : params.status === "COMPLETED" ? "SUCCESS" : "INFO",
      details: {
        agent: params.agentName,
        status: params.status,
        durationMs: params.durationMs,
        workflowId: params.workflowId,
      },
    });

    return run;
  } catch (err) {
    logger.error(`Failed to record agent run for ${params.agentName}`, err);
    return null;
  }
}
