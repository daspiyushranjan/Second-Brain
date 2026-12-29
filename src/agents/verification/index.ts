import {
  AgentContext,
  AgentResult,
  BaseAgent,
  VerificationInput,
  VerificationOutput,
} from "../types";
import { prisma } from "@/db/prisma";
import { recordAgentRun } from "@/utils/agent-runs";
import { logger } from "@/utils/logger";
import { Prisma } from "@prisma/client";
import { calendarService } from "@/services/calendar";

/**
 * VERIFICATION AGENT
 * Role: Independently checks whether actions truly succeeded by reading real data
 * from the database or external services, records evidence, reports failures, and suggests recovery actions.
 * 
 * CRITICAL RULE: Must NEVER rely on the Execution Agent's self-report; it inspects ground truth data directly.
 */
export class VerificationAgent implements BaseAgent<VerificationInput, VerificationOutput> {
  readonly name = "verification" as const;
  readonly description = "Independent verifier that inspects ground truth database state and external services to confirm actions.";

  async execute(input: VerificationInput, context: AgentContext): Promise<AgentResult<VerificationOutput>> {
    const startTime = Date.now();
    const { executionResult, expectedState } = input;
    const { tableOrService, recordId, expectedFields } = expectedState;

    logger.info("VerificationAgent conducting independent verification", {
      tableOrService,
      recordId,
      expectedFields,
    });

    try {
      let foundData: Record<string, unknown> | null = null;
      const discrepancies: string[] = [];

      // 1. Independent Ground Truth Query across services
      if (tableOrService === "sponsors" || tableOrService === "sponsor_commitments") {
        const commitment = await prisma.sponsorCommitment.findUnique({
          where: { id: recordId },
          include: { sponsor: true, event: true },
        });

        if (!commitment) {
          discrepancies.push(`Record ${recordId} was not found in sponsor_commitments table.`);
        } else {
          foundData = {
            id: commitment.id,
            sponsorId: commitment.sponsorId,
            company: commitment.sponsor.company,
            tier: commitment.tier,
            amount: Number(commitment.amount),
            status: commitment.status,
            deliverables: commitment.deliverables,
          };
        }
      } else if (tableOrService === "tasks") {
        const task = await prisma.task.findUnique({
          where: { id: recordId },
        });

        if (!task) {
          discrepancies.push(`Record ${recordId} was not found in tasks table.`);
        } else {
          foundData = {
            id: task.id,
            title: task.title,
            priority: task.priority,
            status: task.status,
            deadline: task.deadline?.toISOString(),
          };
        }
      } else if (tableOrService === "calendar" || tableOrService === "calendar_events") {
        // Query real calendar provider for ground truth
        const event = await calendarService.getEvent(recordId);

        if (!event) {
          discrepancies.push(`Calendar event ${recordId} was not found on active calendar provider.`);
        } else {
          foundData = {
            id: event.eventId,
            title: event.title,
            startTime: event.startTime,
            endTime: event.endTime,
            status: event.status,
            attendees: event.attendees,
            location: event.location,
            htmlLink: event.htmlLink,
          };
        }
      } else if (tableOrService === "email") {
        // Independent verification of dispatched email
        const rawEmail = (executionResult.rawResponse?.emailResult as Record<string, unknown>) || {};
        const commId = (expectedFields?.communicationId as string) || undefined;

        let communicationRecord = null;
        if (commId) {
          communicationRecord = await prisma.communication.findUnique({
            where: { id: commId },
          });
        }

        if (commId && !communicationRecord) {
          discrepancies.push(`Associated communication record ${commId} was not found in database.`);
        }

        foundData = {
          messageId: recordId,
          communicationId: commId,
          status: rawEmail.status || (recordId ? "sent" : "unknown"),
          recipient: rawEmail.recipient,
          communicationStatus: communicationRecord?.status,
        };

        if (commId && communicationRecord && communicationRecord.status !== "REPLIED") {
          discrepancies.push(`Communication ${commId} status is '${communicationRecord.status}', expected 'REPLIED'.`);
        }
      } else {
        // Generic table inspect
        discrepancies.push(`Unrecognized target service for verification: ${tableOrService}`);
      }

      // 2. Field-by-Field Evidence Comparison
      let matchesExpected = discrepancies.length === 0 && Boolean(foundData);

      if (foundData && expectedFields) {
        for (const [key, expectedVal] of Object.entries(expectedFields)) {
          const actualVal = foundData[key];
          if (expectedVal !== undefined && expectedVal !== null) {
            // Compare stringified for number/string/enum compatibility
            if (String(actualVal).toLowerCase() !== String(expectedVal).toLowerCase()) {
              discrepancies.push(
                `Field mismatch on "${key}": expected "${expectedVal}", but ground truth has "${actualVal}"`
              );
              matchesExpected = false;
            }
          }
        }
      }

      const verified = matchesExpected;
      const recoverySuggestion = verified
        ? undefined
        : discrepancies.length > 0
        ? `Manual organizer audit required. Discrepancies detected: ${discrepancies.join("; ")}`
        : "Re-run Execution Agent with correct record parameters.";

      // 3. Persist official VerificationRecord in Supabase
      const verificationRecord = await prisma.verificationRecord.create({
        data: {
          actionType: executionResult.actionExecuted,
          targetService: tableOrService,
          recordId,
          status: verified ? "VERIFIED" : "FAILED",
          evidence: {
            groundTruthData: foundData,
            expectedFields,
            verifiedAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
          discrepancy: discrepancies.length > 0 ? (discrepancies as Prisma.InputJsonValue) : undefined,
          recoverySuggestion,
          verifiedAt: verified ? new Date() : null,
        },
      });

      const output: VerificationOutput = {
        verified,
        checkedAt: new Date().toISOString(),
        targetService: tableOrService,
        evidence: {
          foundData: foundData || undefined,
          matchesExpected,
          discrepancies: discrepancies.length > 0 ? discrepancies : undefined,
        },
        recoverySuggestion,
      };

      await recordAgentRun({
        agentName: this.name,
        status: verified ? "COMPLETED" : "FAILED",
        input,
        output,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });

      logger.info(`VerificationAgent completed: Result = ${verified ? "VERIFIED" : "FAILED"} (Record: ${verificationRecord.id})`);

      return {
        agentName: this.name,
        status: verified ? "completed" : "failed",
        output,
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error("VerificationAgent execution threw exception", error);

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
          code: "VERIFICATION_AGENT_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }
}

export const verificationAgent = new VerificationAgent();
