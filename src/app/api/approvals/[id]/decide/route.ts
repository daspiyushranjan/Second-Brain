import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { coordinatorAgent } from "@/agents/coordinator";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const decision = body.decision === "REJECTED" ? "REJECTED" : "APPROVED";
    const reason = body.reason || "Organizer authorized via Agent Workspace";

    const approval = await prisma.approval.findUnique({
      where: { id },
      include: { workflow: true },
    });

    if (!approval) {
      throw new NotFoundError(`Approval record with ID ${id} not found`);
    }

    if (decision === "REJECTED") {
      const updated = await prisma.approval.update({
        where: { id },
        data: {
          status: "REJECTED",
          decisionReason: reason,
          decidedAt: new Date(),
        },
      });

      if (approval.workflowId) {
        await prisma.workflow.update({
          where: { id: approval.workflowId },
          data: { status: "FAILED" },
        });
      }

      await logActivity({
        agentName: "coordinator",
        eventId: approval.workflow?.eventId || undefined,
        action: `Rejected Human Approval: ${approval.actionType}`,
        entityType: "Approval",
        entityId: id,
        severity: "WARNING",
        details: { reason },
      });

      return successResponse({
        approval: updated,
        executed: false,
        verified: false,
      });
    }

    // Mark approval as APPROVED
    const approvedRecord = await prisma.approval.update({
      where: { id },
      data: {
        status: "APPROVED",
        decisionReason: reason,
        decidedAt: new Date(),
      },
    });

    await logActivity({
      agentName: "coordinator",
      eventId: approval.workflow?.eventId || undefined,
      action: `Approved & Authorized: ${approval.actionType}`,
      entityType: "Approval",
      entityId: id,
      severity: "SUCCESS",
      details: { reason, actionType: approval.actionType },
    });

    // Resume workflow execution via Coordinator Agent (Steps 5 & 6)
    let resumeResult = null;
    if (approval.workflowId) {
      resumeResult = await coordinatorAgent.resumeWorkflowWithApproval(id);
    }

    return successResponse({
      approval: approvedRecord,
      resumeResult,
      executed: resumeResult?.executed ?? true,
      verified: resumeResult?.verified ?? true,
      verificationEvidence: resumeResult?.verificationEvidence,
    });
  } catch (error) {
    return errorResponse(error, "Failed to process approval decision");
  }
}
