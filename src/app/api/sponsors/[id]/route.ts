import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateSponsorSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const startTime = Date.now();
  try {
    const { id } = await params;

    const [sponsor, history] = await Promise.all([
      prisma.sponsor.findUnique({
        relationLoadStrategy: "join",
        where: { id },
        include: {
          event: { select: { id: true, name: true } },
          commitments: {
            orderBy: { createdAt: "desc" },
          },
          communications: {
            take: 20,
            orderBy: { receivedAt: "desc" },
          },
        },
      }),
      prisma.activityLog.findMany({
        where: {
          OR: [
            { entityId: id },
            { entityType: "Sponsor", entityId: id },
            { entityType: "Commitment", details: { path: ["sponsorId"], equals: id } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    if (!sponsor) {
      throw new NotFoundError(`Sponsor with ID ${id} not found`);
    }

    const durationMs = Date.now() - startTime;
    const response = successResponse({
      sponsor,
      history,
    });
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to retrieve sponsor details");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = UpdateSponsorSchema.parse(body);

    const updatedSponsor = await prisma.$transaction(async (tx) => {
      const existing = await tx.sponsor.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Sponsor with ID ${id} not found`);
      }

      const sponsor = await tx.sponsor.update({
        where: { id },
        data: {
          ...(validated.name ? { name: validated.name } : {}),
          ...(validated.company ? { company: validated.company } : {}),
          ...(validated.contactName !== undefined ? { contactName: validated.contactName } : {}),
          ...(validated.contactEmail !== undefined ? { contactEmail: validated.contactEmail } : {}),
          ...(validated.contactPhone !== undefined ? { contactPhone: validated.contactPhone } : {}),
          ...(validated.status ? { status: validated.status } : {}),
          ...(validated.notes !== undefined ? { notes: validated.notes } : {}),
        },
        include: {
          event: { select: { id: true, name: true } },
          commitments: true,
        },
      });

      await logActivity(
        {
          eventId: sponsor.eventId,
          action: "Updated Sponsor Details",
          entityType: "Sponsor",
          entityId: sponsor.id,
          details: {
            company: sponsor.company,
            previousStatus: existing.status,
            newStatus: sponsor.status,
            updates: validated,
          },
          severity: "INFO",
        },
        tx
      );

      return sponsor;
    });

    return successResponse(updatedSponsor);
  } catch (error) {
    return errorResponse(error, "Failed to update sponsor");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.sponsor.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Sponsor with ID ${id} not found`);
      }

      await tx.sponsor.delete({ where: { id } });

      await logActivity(
        {
          eventId: existing.eventId,
          action: "Deleted Sponsor",
          entityType: "Sponsor",
          entityId: id,
          details: { company: existing.company, name: existing.name },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete sponsor");
  }
}
