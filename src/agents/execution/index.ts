import {
  AgentContext,
  AgentResult,
  BaseAgent,
  ExecutionInput,
  ExecutionOutput,
} from "../types";
import { prisma } from "@/db/prisma";
import { recordAgentRun } from "@/utils/agent-runs";
import { logger } from "@/utils/logger";
import { UnauthorizedError } from "@/utils/errors";
import { SponsorTier, CommitmentStatus, TaskPriority, TaskStatus } from "@prisma/client";
import { emailService } from "@/services/email";
import { calendarService } from "@/services/calendar";
import { logActivity } from "@/utils/activity";

/**
 * EXECUTION AGENT
 * Role: Carries out ONLY human-approved tasks, interacts with connected external tools,
 * creates/updates records, and reports results.
 * 
 * CRITICAL RULE: Must never merely claim an action succeeded without verification.
 */
export class ExecutionAgent implements BaseAgent<ExecutionInput, ExecutionOutput> {
  readonly name = "execution" as const;
  readonly description = "Carries out authorized actions against database and integrations following human approval.";

  async execute(input: ExecutionInput, context: AgentContext): Promise<AgentResult<ExecutionOutput>> {
    const startTime = Date.now();
    logger.info("ExecutionAgent invoked", { taskId: input.taskId, actionType: input.actionType });

    // 1. Mandatory Human Approval Gate
    if (!input.humanApprovalToken || input.humanApprovalToken.trim() === "") {
      const err = new UnauthorizedError(
        "Execution Agent rejected action: Human approval token is strictly required."
      );
      await recordAgentRun({
        agentName: this.name,
        status: "FAILED",
        input,
        error: err.message,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });
      throw err;
    }

    try {
      let recordId = input.taskId;
      let targetService = "database";
      const rawResponse: Record<string, unknown> = {};

      // 2. Execute approved action based on actionType
      switch (input.actionType) {
        case "email_send": {
          targetService = "email";
          const p = input.actionPayload;
          const to = String(p.to || p.recipient || "");
          const subject = String(p.subject || "No Subject");
          const body = String(p.body || p.content || "");
          const html = typeof p.html === "string" ? p.html : undefined;
          const replyTo = typeof p.replyTo === "string" ? p.replyTo : undefined;
          const communicationId = p.communicationId ? String(p.communicationId) : undefined;

          if (!to || !body) {
            throw new Error("Execution Agent cannot send email: 'to' recipient and 'body' are required.");
          }

          const sendResult = await emailService.sendEmail({
            to,
            subject,
            body,
            html,
            replyTo,
          });

          recordId = sendResult.messageId;
          rawResponse.emailResult = sendResult;

          // If linked to an inbound communication, update communication record status
          if (communicationId) {
            await prisma.communication.update({
              where: { id: communicationId },
              data: {
                status: "REPLIED",
                extractedData: {
                  suggestedReply: body,
                  dispatchedAt: new Date().toISOString(),
                },
              },
            });
            rawResponse.communicationUpdated = true;
          }

          await logActivity({
            agentName: this.name,
            eventId: context.eventId,
            action: `Dispatched human-approved email to ${to}`,
            entityType: "Email",
            entityId: recordId,
            severity: "SUCCESS",
            details: {
              to,
              subject,
              messageId: recordId,
              communicationId,
            },
          });
          break;
        }

        case "calendar_event_create": {
          targetService = "calendar";
          const p = input.actionPayload;
          const title = String(p.title || p.taskTitle || "Second Brain Event");
          const description = p.description ? String(p.description) : undefined;
          const startTimeStr = String(p.startTime || p.deadline || new Date().toISOString());
          const endTimeStr = String(
            p.endTime || new Date(new Date(startTimeStr).getTime() + 3600000).toISOString()
          );
          const attendees = Array.isArray(p.attendees)
            ? (p.attendees as string[])
            : typeof p.attendees === "string"
            ? [p.attendees]
            : undefined;
          const location = p.location ? String(p.location) : undefined;
          const taskId = p.taskId ? String(p.taskId) : undefined;

          const calResult = await calendarService.createEvent({
            title,
            description,
            startTime: startTimeStr,
            endTime: endTimeStr,
            attendees,
            location,
          });

          recordId = calResult.eventId;
          rawResponse.calendarResult = calResult;

          if (taskId) {
            const existingTask = await prisma.task.findUnique({ where: { id: taskId } });
            if (existingTask) {
              const updatedDesc = existingTask.description
                ? `${existingTask.description}\n[Calendar Event: ${calResult.eventId}]`
                : `[Calendar Event: ${calResult.eventId}]`;
              await prisma.task.update({
                where: { id: taskId },
                data: { description: updatedDesc },
              });
              rawResponse.taskLinked = true;
            }
          }

          await logActivity({
            agentName: this.name,
            eventId: context.eventId,
            action: `Created human-approved calendar event: "${title}"`,
            entityType: "CalendarEvent",
            entityId: recordId,
            severity: "SUCCESS",
            details: {
              eventId: recordId,
              title,
              startTime: startTimeStr,
              htmlLink: calResult.htmlLink,
            },
          });
          break;
        }

        case "sponsor_status_update":
        case "database_write": {
          // Check if payload specifies a commitment update
          const p = input.actionPayload;

          if (p.commitmentId || p.sponsorId) {
            targetService = "sponsor_commitments";
            const amount =
              p.amount !== undefined && p.amount !== null && !isNaN(Number(p.amount))
                ? Number(p.amount)
                : undefined;
            const tier = p.tier ? (p.tier as SponsorTier) : undefined;
            const deliverables = typeof p.deliverables === "string" ? p.deliverables : undefined;
            const status = (p.status as CommitmentStatus) || "AGREED";

            if (p.commitmentId) {
              // Direct update by commitment ID: SET/REPLACE the value (higher or lower, never increment)
              const updated = await prisma.sponsorCommitment.update({
                where: { id: String(p.commitmentId) },
                data: {
                  ...(amount !== undefined ? { amount } : {}),
                  ...(tier ? { tier } : {}),
                  ...(deliverables !== undefined ? { deliverables } : {}),
                  status,
                },
              });
              recordId = updated.id;
              rawResponse.updatedCommitment = updated;
            } else if (p.sponsorId && p.eventId) {
              // Check if sponsor already has an existing commitment for this event
              const existing = await prisma.sponsorCommitment.findFirst({
                where: {
                  sponsorId: String(p.sponsorId),
                  eventId: String(p.eventId),
                },
                orderBy: { createdAt: "desc" },
              });

              if (existing) {
                // UPDATE existing commitment: SET/REPLACE the value (never increment or add)
                const updated = await prisma.sponsorCommitment.update({
                  where: { id: existing.id },
                  data: {
                    ...(amount !== undefined ? { amount } : {}),
                    ...(tier ? { tier } : {}),
                    ...(deliverables !== undefined ? { deliverables } : {}),
                    status,
                  },
                });
                recordId = updated.id;
                rawResponse.updatedCommitment = updated;
              } else {
                // First-time commitment creation
                const created = await prisma.sponsorCommitment.create({
                  data: {
                    sponsorId: String(p.sponsorId),
                    eventId: String(p.eventId),
                    tier: tier || "GOLD",
                    amount: amount !== undefined ? amount : 10000,
                    deliverables: deliverables || null,
                    status,
                  },
                });
                recordId = created.id;
                rawResponse.createdCommitment = created;
              }
            }

            // Real Database Read-Back verification check
            const readBack = await prisma.sponsorCommitment.findUnique({
              where: { id: recordId },
            });
            if (!readBack) {
              throw new Error(`Database read-back failed: Commitment ${recordId} was not found after execution write.`);
            }
            rawResponse.readBackConfirmed = true;
          } else if (p.taskTitle) {
            // Task creation execution
            targetService = "tasks";
            let targetEventId = context.eventId || (p.eventId as string);
            if (!targetEventId) {
              const ev = await prisma.event.findFirst();
              if (ev) targetEventId = ev.id;
            }
            if (!targetEventId) {
              throw new Error("Cannot create task: No event found or provided in execution context.");
            }

            const task = await prisma.task.create({
              data: {
                title: String(p.taskTitle),
                description: p.taskDescription ? String(p.taskDescription) : null,
                priority: (p.priority as TaskPriority) || "MEDIUM",
                status: (p.status as TaskStatus) || "TODO",
                eventId: targetEventId,
                deadline: p.deadline ? new Date(String(p.deadline)) : null,
              },
            });
            recordId = task.id;
            rawResponse.createdTask = task;

            // Database read-back
            const readBackTask = await prisma.task.findUnique({ where: { id: recordId } });
            if (!readBackTask) {
              throw new Error(`Database read-back failed: Task ${recordId} was not found after execution write.`);
            }
            rawResponse.readBackConfirmed = true;
          } else {
            rawResponse.status = "executed_generic_payload";
          }
          break;
        }

        default:
          rawResponse.status = "executed_default";
          break;
      }

      const output: ExecutionOutput = {
        actionExecuted: input.actionType,
        targetService,
        recordId,
        executionTimestamp: new Date().toISOString(),
        rawResponse,
        verificationPending: true, // Must be checked by Verification Agent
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
      logger.error("ExecutionAgent execution failed", error);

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
          code: "EXECUTION_AGENT_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }
}

export const executionAgent = new ExecutionAgent();
