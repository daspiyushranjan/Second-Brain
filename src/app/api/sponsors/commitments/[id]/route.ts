import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateCommitmentSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = UpdateCommitmentSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.sponsorCommitment.findUnique({
        where: { id },
        include: { sponsor: { select: { company: true } } },
      });

      if (!existing) {
        throw new NotFoundError(`Commitment with ID ${id} not found`);
      }

      const commitment = await tx.sponsorCommitment.update({
        where: { id },
        data: {
          ...(validated.tier ? { tier: validated.tier } : {}),
          ...(validated.amount !== undefined ? { amount: validated.amount } : {}),
          ...(validated.currency ? { currency: validated.currency } : {}),
          ...(validated.deliverables !== undefined ? { deliverables: validated.deliverables } : {}),
          ...(validated.status ? { status: validated.status } : {}),
          ...(validated.agreementDate !== undefined
            ? { agreementDate: validated.agreementDate ? new Date(validated.agreementDate) : null }
            : {}),
          ...(validated.notes !== undefined ? { notes: validated.notes } : {}),
        },
      });

      // Preserve change history in activity log
      await logActivity(
        {
          eventId: commitment.eventId,
          action: "Modified Sponsor Commitment",
          entityType: "Commitment",
          entityId: commitment.id,
          details: {
            sponsorId: commitment.sponsorId,
            sponsorCompany: existing.sponsor.company,
            previousTier: existing.tier,
            newTier: commitment.tier,
            previousAmount: Number(existing.amount),
            newAmount: Number(commitment.amount),
            previousStatus: existing.status,
            newStatus: commitment.status,
            updates: validated,
          },
          severity: "INFO",
        },
        tx
      );

      return commitment;
    });

    return successResponse(updated);
  } catch (error) {
    return errorResponse(error, "Failed to update commitment");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.sponsorCommitment.findUnique({
        where: { id },
        include: { sponsor: { select: { company: true } } },
      });

      if (!existing) {
        throw new NotFoundError(`Commitment with ID ${id} not found`);
      }

      await tx.sponsorCommitment.delete({ where: { id } });

      await logActivity(
        {
          eventId: existing.eventId,
          action: "Cancelled Sponsor Commitment",
          entityType: "Commitment",
          entityId: id,
          details: {
            sponsorId: existing.sponsorId,
            sponsorCompany: existing.sponsor.company,
            tier: existing.tier,
            amount: Number(existing.amount),
          },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete commitment");
  }
}
