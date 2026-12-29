import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateCommunicationStatusSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const comm = await prisma.communication.findUnique({
      where: { id },
      include: {
        event: { select: { id: true, name: true } },
        sponsor: { include: { commitments: true } },
      },
    });

    if (!comm) {
      throw new NotFoundError(`Communication with ID ${id} not found`);
    }

    return successResponse(comm);
  } catch (error) {
    return errorResponse(error, "Failed to retrieve communication details");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = UpdateCommunicationStatusSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.communication.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Communication with ID ${id} not found`);
      }

      // If an approval decision was made (e.g. human approved or rejected suggested reply)
      if (validated.approvalDecision) {
        await tx.approval.create({
          data: {
            requestedByAgent: "communication",
            actionType: "send_email_reply",
            description: `Decision on reply draft for message from ${existing.sender}: ${validated.approvalDecision}`,
            payload: {
              communicationId: id,
              subject: existing.subject,
              sender: existing.sender,
            },
            status: validated.approvalDecision,
            decisionReason: validated.decisionReason || "Organizer human decision recorded",
            decidedAt: new Date(),
          },
        });

        await logActivity(
          {
            eventId: existing.eventId,
            action: `${validated.approvalDecision === "APPROVED" ? "Approved" : "Rejected"} Suggested Response`,
            entityType: "Communication",
            entityId: id,
            details: {
              decision: validated.approvalDecision,
              reason: validated.decisionReason,
              sender: existing.sender,
            },
            severity: validated.approvalDecision === "APPROVED" ? "SUCCESS" : "WARNING",
          },
          tx
        );
      }

      const comm = await tx.communication.update({
        where: { id },
        data: {
          status: validated.status,
        },
      });

      return comm;
    });

    return successResponse(updated);
  } catch (error) {
    return errorResponse(error, "Failed to update communication");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.communication.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Communication with ID ${id} not found`);
      }

      await tx.communication.delete({ where: { id } });

      await logActivity(
        {
          eventId: existing.eventId,
          action: "Deleted Communication",
          entityType: "Communication",
          entityId: id,
          details: { sender: existing.sender, subject: existing.subject },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete communication");
  }
}
