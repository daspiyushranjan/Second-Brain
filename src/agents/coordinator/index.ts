import {
  AgentContext,
  AgentResult,
  BaseAgent,
  CommunicationOutput,
  CoordinatorInput,
  CoordinatorOutput,
  WorkflowStepResult,
} from "../types";
import { communicationAgent } from "../communication";
import { knowledgeAgent } from "../knowledge";
import { planningAgent } from "../planning";
import { executionAgent } from "../execution";
import { verificationAgent } from "../verification";
import { prisma } from "@/db/prisma";
import { recordAgentRun } from "@/utils/agent-runs";
import { logActivity } from "@/utils/activity";
import { logger } from "@/utils/logger";
import { Prisma, SponsorTier } from "@prisma/client";
import { resolveTargetSponsor } from "./sponsor-resolver";

/**
 * COORDINATOR AGENT
 * Role: Central Brain. Receives inputs, decides which agents handle what, delegates,
 * coordinates between agents, tracks overall workflow, and collects results.
 * 
 * Drives the end-to-end multi-agent orchestration lifecycle across communication,
 * knowledge retrieval, planning, human approval, execution, and verification.
 */
export class CoordinatorAgent implements BaseAgent<CoordinatorInput, CoordinatorOutput> {
  readonly name = "coordinator" as const;
  readonly description = "Central brain that orchestrates workflows across all specialized agents.";

  async execute(input: CoordinatorInput, context: AgentContext): Promise<AgentResult<CoordinatorOutput>> {
    const startTime = Date.now();
    logger.info("CoordinatorAgent orchestrating workflow", { input, context });

    try {
      const output = await this.orchestrateWorkflow(input, context);

      await recordAgentRun({
        agentName: this.name,
        status: output.overallStatus === "failed" ? "FAILED" : "COMPLETED",
        input,
        output,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: output.workflowId,
      });

      return {
        agentName: this.name,
        status: output.overallStatus === "failed" ? "failed" : "completed",
        output,
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error("CoordinatorAgent orchestration failed", error);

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
          code: "COORDINATOR_ORCHESTRATION_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }

  /**
   * Orchestrates an autonomous event operations workflow based on incoming input.
   */
  async orchestrateWorkflow(input: CoordinatorInput, context: AgentContext): Promise<CoordinatorOutput> {
    let validEventId: string | null = null;
    if (context.eventId) {
      const ev = await prisma.event.findUnique({ where: { id: context.eventId } }).catch(() => null);
      if (ev) validEventId = ev.id;
    }
    const delegatedSteps: WorkflowStepResult[] = [];

    // 1. Create Workflow Record in Supabase
    const workflowTitle = input.instruction || "Event Operations Workflow";
    const workflow = await prisma.workflow.create({
      data: {
        title: workflowTitle,
        trigger: input.sourceEvent?.type || "manual_trigger",
        status: "RUNNING",
        eventId: validEventId,
        context: { input, initialContext: context } as unknown as Prisma.InputJsonValue,
      },
    });

    const workflowContext: AgentContext = {
      ...context,
      workflowId: workflow.id,
      eventId: validEventId || undefined,
    };

    await logActivity({
      agentName: this.name,
      eventId: validEventId || undefined,
      action: `Created Workflow: ${workflowTitle}`,
      entityType: "Workflow",
      entityId: workflow.id,
      severity: "INFO",
      details: { title: workflowTitle, trigger: workflow.trigger },
    });

    try {
      // -----------------------------------------------------------------------
      // STEP 1: Communication Agent Analysis
      // -----------------------------------------------------------------------
      let commOutput: CommunicationOutput | null | undefined = null;
      if (input.sourceEvent?.type === "incoming_email" || input.sourceEvent?.type === "sponsor_update") {
        const rawPayload = input.sourceEvent.payload as {
          messageId?: string;
          sender: string;
          subject?: string;
          body: string;
          receivedAt?: string;
        };

        const stepRecord = await prisma.workflowStep.create({
          data: {
            workflowId: workflow.id,
            agentName: "communication",
            stepOrder: 1,
            status: "RUNNING",
            input: rawPayload as Prisma.InputJsonValue,
          },
        });

        const commResult = await communicationAgent.execute(
          {
            rawMessage: {
              messageId: rawPayload.messageId,
              sender: rawPayload.sender || "unknown@partner.com",
              subject: rawPayload.subject,
              body: rawPayload.body || "",
              receivedAt: rawPayload.receivedAt || new Date().toISOString(),
            },
          },
          { ...workflowContext, workflowId: workflow.id }
        );

        commOutput = commResult.output;

        await prisma.workflowStep.update({
          where: { id: stepRecord.id },
          data: {
            status: commResult.status === "completed" ? "COMPLETED" : "FAILED",
            output: (commResult.output || {}) as Prisma.InputJsonValue,
            completedAt: new Date(),
          },
        });

        delegatedSteps.push({
          stepId: stepRecord.id,
          agentName: "communication",
          status: commResult.status,
          summary: `Extracted intent & entities from ${rawPayload.sender}`,
          output: commResult.output,
        });
      }

      // -----------------------------------------------------------------------
      // STEP 2: Knowledge Agent Retrieval
      // -----------------------------------------------------------------------
      const step2Record = await prisma.workflowStep.create({
        data: {
          workflowId: workflow.id,
          agentName: "knowledge",
          stepOrder: 2,
          status: "RUNNING",
          input: { query: workflowTitle } as Prisma.InputJsonValue,
        },
      });

      const knowledgeResult = await knowledgeAgent.execute(
        {
          query: workflowTitle,
          filterByEventId: validEventId || undefined,
          topK: 3,
        },
        workflowContext
      );

      await prisma.workflowStep.update({
        where: { id: step2Record.id },
        data: {
          status: knowledgeResult.status === "completed" ? "COMPLETED" : "FAILED",
          output: (knowledgeResult.output || {}) as Prisma.InputJsonValue,
          completedAt: new Date(),
        },
      });

      delegatedSteps.push({
        stepId: step2Record.id,
        agentName: "knowledge",
        status: knowledgeResult.status,
        summary: `Retrieved ${knowledgeResult.output?.relevantChunks.length || 0} contextual knowledge sources`,
        output: knowledgeResult.output,
      });

      // -----------------------------------------------------------------------
      // STEP 3: Planning Agent Proposals
      // -----------------------------------------------------------------------
      const step3Record = await prisma.workflowStep.create({
        data: {
          workflowId: workflow.id,
          agentName: "planning",
          stepOrder: 3,
          status: "RUNNING",
          input: { goal: workflowTitle } as Prisma.InputJsonValue,
        },
      });

      const planningResult = await planningAgent.execute(
        {
          goal: workflowTitle,
          contextData: {
            communications: commOutput ? [commOutput] : undefined,
            knowledgeContext: knowledgeResult.output,
          },
        },
        workflowContext
      );

      await prisma.workflowStep.update({
        where: { id: step3Record.id },
        data: {
          status: planningResult.status === "completed" ? "COMPLETED" : "FAILED",
          output: (planningResult.output || {}) as Prisma.InputJsonValue,
          completedAt: new Date(),
        },
      });

      delegatedSteps.push({
        stepId: step3Record.id,
        agentName: "planning",
        status: planningResult.status,
        summary: `Proposed ${planningResult.output?.proposedTasks.length || 0} tasks and identified conflicts`,
        output: planningResult.output,
      });

      // -----------------------------------------------------------------------
      // STEP 4: Sponsor Resolution & Human-in-the-Loop Approval Gate
      // -----------------------------------------------------------------------
      const proposedCommitment = commOutput?.extractedEntities?.commitments?.[0];
      const actionType = proposedCommitment ? "UPDATE_SPONSOR_COMMITMENT" : "APPROVE_PLAN";

      let targetSponsorId: string | undefined = undefined;
      let targetSponsorName: string | undefined = undefined;
      let existingCommitmentId: string | undefined = undefined;
      let previousAmount: number | undefined = undefined;
      let previousTier: string | undefined = undefined;

      const rawPayload = input.sourceEvent?.payload as
        | {
            messageId?: string;
            communicationId?: string;
            sponsorId?: string;
            sender?: string;
            subject?: string;
            body?: string;
          }
        | undefined;

      if (proposedCommitment || rawPayload?.sponsorId || rawPayload?.sender) {
        const resolved = await resolveTargetSponsor({
          eventId: validEventId,
          explicitSponsorId: rawPayload?.sponsorId,
          senderEmail: rawPayload?.sender,
          extractedSponsorName: proposedCommitment?.sponsorName,
          sponsorsMentioned: commOutput?.extractedEntities?.sponsorsMentioned,
          communicationId: rawPayload?.communicationId || rawPayload?.messageId,
        });

        if (resolved.sponsor) {
          targetSponsorId = resolved.sponsor.id;
          targetSponsorName = resolved.sponsor.company || resolved.sponsor.name;

          // Check if this sponsor has an existing commitment for this event
          const existingComm = await prisma.sponsorCommitment.findFirst({
            where: {
              sponsorId: targetSponsorId,
              ...(validEventId ? { eventId: validEventId } : {}),
            },
            orderBy: { createdAt: "desc" },
          });

          if (existingComm) {
            existingCommitmentId = existingComm.id;
            previousAmount = Number(existingComm.amount);
            previousTier = existingComm.tier;
          }

          // Link communication to this sponsor if not yet linked
          const commId = rawPayload?.communicationId || rawPayload?.messageId;
          if (commId) {
            await prisma.communication
              .update({
                where: { id: commId },
                data: { sponsorId: targetSponsorId },
              })
              .catch(() => null);
          }
        }
      }

      const sponsorDisplayName = targetSponsorName || proposedCommitment?.sponsorName || "Sponsor";
      const newAmountVal =
        proposedCommitment?.amount !== undefined && proposedCommitment.amount !== null
          ? Number(proposedCommitment.amount)
          : 0;

      const amountChangeNote =
        previousAmount !== undefined
          ? ` (current: $${previousAmount} ${previousTier || ""}, new: $${newAmountVal})`
          : ` ($${newAmountVal})`;

      const approvalDesc = proposedCommitment
        ? `Approve sponsorship commitment update for ${sponsorDisplayName}: Tier ${proposedCommitment.tier || "GOLD"}${amountChangeNote}`
        : `Approve proposed operational tasks for "${workflowTitle}"`;

      const approvalPayload = {
        workflowId: workflow.id,
        eventId: validEventId,
        sponsorId: targetSponsorId,
        sponsorName: sponsorDisplayName,
        commitmentId: existingCommitmentId,
        previousAmount,
        previousTier,
        senderEmail: rawPayload?.sender,
        proposedCommitment: proposedCommitment
          ? {
              ...proposedCommitment,
              sponsorId: targetSponsorId,
              commitmentId: existingCommitmentId,
            }
          : undefined,
        planOutput: planningResult.output,
      };

      const approval = await prisma.approval.create({
        data: {
          workflowId: workflow.id,
          requestedByAgent: "coordinator",
          actionType,
          description: approvalDesc,
          payload: approvalPayload as Prisma.InputJsonValue,
          status: "PENDING",
        },
      });

      // Pause workflow for human authorization
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: { status: "PAUSED_FOR_APPROVAL" },
      });

      await logActivity({
        agentName: this.name,
        eventId: validEventId || undefined,
        action: `Requested Human Approval: ${actionType}`,
        entityType: "Approval",
        entityId: approval.id,
        severity: "WARNING",
        details: { approvalId: approval.id, description: approvalDesc },
      });

      return {
        workflowId: workflow.id,
        orchestrationSummary: `Workflow initiated and paused for human approval. Approval ID: ${approval.id}`,
        delegatedSteps,
        overallStatus: "waiting_human_approval",
      };
    } catch (workflowErr) {
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: { status: "FAILED" },
      });
      throw workflowErr;
    }
  }

  /**
   * Resumes workflow execution following a human organizer approval decision.
   * Executes Step 5 (Execution Agent) and Step 6 (Verification Agent).
   */
  async resumeWorkflowWithApproval(approvalId: string): Promise<{
    workflowId: string;
    executed: boolean;
    verified: boolean;
    verificationEvidence: unknown;
  }> {
    const approval = await prisma.approval.findUnique({
      where: { id: approvalId },
      include: { workflow: true },
    });

    if (!approval || !approval.workflow) {
      throw new Error(`Approval ${approvalId} or associated workflow not found`);
    }

    if (approval.status !== "APPROVED") {
      throw new Error(`Cannot execute unapproved action. Current status: ${approval.status}`);
    }

    const workflow = approval.workflow;
    const payload = (approval.payload as Record<string, unknown>) || {};
    const proposedCommitment = payload.proposedCommitment as Record<string, unknown> | undefined;

    // Set Workflow to RUNNING
    await prisma.workflow.update({
      where: { id: workflow.id },
      data: { status: "RUNNING" },
    });

    const workflowContext: AgentContext = {
      workflowId: workflow.id,
      eventId: workflow.eventId || undefined,
      timestamp: new Date().toISOString(),
    };

    // -------------------------------------------------------------------------
    // STEP 5: Execution Agent
    // -------------------------------------------------------------------------
    const step5Record = await prisma.workflowStep.create({
      data: {
        workflowId: workflow.id,
        agentName: "execution",
        stepOrder: 5,
        status: "RUNNING",
        input: payload as Prisma.InputJsonValue,
      },
    });

    // 1. Resolve target sponsor with high precision (NEVER default to random sponsor)
    let sponsorId: string | undefined =
      (payload.sponsorId as string) ||
      (proposedCommitment?.sponsorId as string);
    let commitmentId: string | undefined =
      (payload.commitmentId as string) ||
      (proposedCommitment?.commitmentId as string);

    if (!sponsorId) {
      const sourcePayload = (workflow.context as Record<string, unknown> | null)?.input as
        | { sourceEvent?: { payload?: Record<string, unknown> } }
        | undefined;
      const rawPayload = sourcePayload?.sourceEvent?.payload;

      const resolved = await resolveTargetSponsor({
        eventId: workflow.eventId,
        explicitSponsorId: (payload.sponsorId as string),
        senderEmail: (payload.senderEmail as string) || (rawPayload?.sender as string),
        extractedSponsorName: (proposedCommitment?.sponsorName as string) || (payload.sponsorName as string),
        sponsorsMentioned: proposedCommitment?.sponsorName ? [String(proposedCommitment.sponsorName)] : [],
      });
      if (resolved.sponsor) {
        sponsorId = resolved.sponsor.id;
      }
    }

    // If no existing sponsor was found, create one specifically for this partner (never take another sponsor's record!)
    if (!sponsorId && workflow.eventId) {
      const companyName =
        (proposedCommitment?.sponsorName as string) ||
        (payload.sponsorName as string) ||
        "Sponsor Representative";
      const newSponsor = await prisma.sponsor.create({
        data: {
          eventId: workflow.eventId,
          name: companyName,
          company: companyName,
          contactEmail: (payload.senderEmail as string) || null,
          status: "COMMITTED",
        },
      });
      sponsorId = newSponsor.id;
    }

    if (!sponsorId) {
      throw new Error(`Cannot execute commitment update: Unable to resolve or create sponsor for workflow ${workflow.id}`);
    }

    // 2. Resolve existing commitment if commitmentId was not explicitly set
    if (!commitmentId && sponsorId && workflow.eventId) {
      const existing = await prisma.sponsorCommitment.findFirst({
        where: { sponsorId, eventId: workflow.eventId },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        commitmentId = existing.id;
      }
    }

    const newAmount =
      proposedCommitment?.amount !== undefined && proposedCommitment.amount !== null
        ? Number(proposedCommitment.amount)
        : 15000;
    const newTier = (proposedCommitment?.tier as SponsorTier) || "GOLD";
    const deliverables =
      (proposedCommitment?.notes as string) || "Keynote speaking slot & VIP booth";

    const execResult = await executionAgent.execute(
      {
        taskId: approval.id,
        actionType: "database_write",
        actionPayload: {
          commitmentId,
          sponsorId,
          eventId: workflow.eventId,
          amount: newAmount,
          tier: newTier,
          deliverables,
          status: "AGREED",
        },
        humanApprovalToken: `approved_${approval.id}_${Date.now()}`,
      },
      workflowContext
    );

    await prisma.workflowStep.update({
      where: { id: step5Record.id },
      data: {
        status: execResult.status === "completed" ? "COMPLETED" : "FAILED",
        output: (execResult.output || {}) as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    const executedRecordId = execResult.output?.recordId || approval.id;

    // -------------------------------------------------------------------------
    // STEP 6: Verification Agent (Independent Proof)
    // -------------------------------------------------------------------------
    const step6Record = await prisma.workflowStep.create({
      data: {
        workflowId: workflow.id,
        agentName: "verification",
        stepOrder: 6,
        status: "RUNNING",
        input: { recordId: executedRecordId } as Prisma.InputJsonValue,
      },
    });

    const verifResult = await verificationAgent.execute(
      {
        executionResult: execResult.output!,
        expectedState: {
          tableOrService: "sponsor_commitments",
          recordId: executedRecordId,
          expectedFields: {
            sponsorId,
            tier: newTier,
            amount: newAmount,
            status: "AGREED",
          },
        },
      },
      workflowContext
    );

    await prisma.workflowStep.update({
      where: { id: step6Record.id },
      data: {
        status: verifResult.status === "completed" ? "COMPLETED" : "FAILED",
        output: (verifResult.output || {}) as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    const isVerified = verifResult.output?.verified || false;

    // Finalize Workflow Status
    await prisma.workflow.update({
      where: { id: workflow.id },
      data: { status: isVerified ? "COMPLETED" : "FAILED" },
    });

    await logActivity({
      agentName: this.name,
      eventId: workflow.eventId || undefined,
      action: isVerified ? "Completed Workflow & Verified Action" : "Workflow Verification Discrepancy",
      entityType: "Workflow",
      entityId: workflow.id,
      severity: isVerified ? "SUCCESS" : "ERROR",
      details: {
        workflowId: workflow.id,
        verified: isVerified,
        evidence: verifResult.output?.evidence,
      },
    });

    return {
      workflowId: workflow.id,
      executed: execResult.status === "completed",
      verified: isVerified,
      verificationEvidence: verifResult.output?.evidence,
    };
  }
}

export const coordinatorAgent = new CoordinatorAgent();
