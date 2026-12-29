import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { CreateCommitmentSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateCommitmentSchema.parse(body);

    const commitment = await prisma.$transaction(async (tx) => {
      const comm = await tx.sponsorCommitment.create({
        data: {
          sponsorId: validated.sponsorId,
          eventId: validated.eventId,
          tier: validated.tier,
          amount: validated.amount,
          currency: validated.currency || "USD",
          deliverables: validated.deliverables,
          status: validated.status || "PROPOSED",
          agreementDate: validated.agreementDate ? new Date(validated.agreementDate) : null,
          notes: validated.notes,
        },
        include: {
          sponsor: { select: { id: true, name: true, company: true } },
          event: { select: { id: true, name: true } },
        },
      });

      await logActivity(
        {
          eventId: validated.eventId,
          action: "Added Sponsor Commitment",
          entityType: "Commitment",
          entityId: comm.id,
          details: {
            sponsorId: validated.sponsorId,
            sponsorCompany: comm.sponsor.company,
            tier: comm.tier,
            amount: Number(comm.amount),
            currency: comm.currency,
            status: comm.status,
          },
          severity: "SUCCESS",
        },
        tx
      );

      return comm;
    });

    return successResponse(commitment, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create sponsor commitment");
  }
}
