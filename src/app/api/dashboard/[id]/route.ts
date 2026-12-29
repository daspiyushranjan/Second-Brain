import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateEventSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        sponsors: { include: { commitments: true } },
        tasks: { orderBy: { deadline: "asc" } },
        plans: true,
        communications: { take: 10, orderBy: { receivedAt: "desc" } },
        documents: true,
        _count: {
          select: {
            sponsors: true,
            tasks: true,
            communications: true,
            documents: true,
          },
        },
      },
    });

    if (!event) {
      throw new NotFoundError(`Event with ID ${id} not found`);
    }

    return successResponse(event);
  } catch (error) {
    return errorResponse(error, "Failed to retrieve event details");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = UpdateEventSchema.parse(body);

    const updatedEvent = await prisma.$transaction(async (tx) => {
      const existing = await tx.event.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Event with ID ${id} not found`);
      }

      const event = await tx.event.update({
        where: { id },
        data: {
          ...(validated.name ? { name: validated.name } : {}),
          ...(validated.slug ? { slug: validated.slug } : {}),
          ...(validated.description !== undefined ? { description: validated.description } : {}),
          ...(validated.location !== undefined ? { location: validated.location } : {}),
          ...(validated.startDate ? { startDate: new Date(validated.startDate) } : {}),
          ...(validated.endDate ? { endDate: new Date(validated.endDate) } : {}),
          ...(validated.status ? { status: validated.status } : {}),
        },
      });

      await logActivity(
        {
          eventId: event.id,
          action: "Updated Event",
          entityType: "Event",
          entityId: event.id,
          details: validated,
          severity: "INFO",
        },
        tx
      );

      return event;
    });

    return successResponse(updatedEvent);
  } catch (error) {
    return errorResponse(error, "Failed to update event");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.event.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Event with ID ${id} not found`);
      }

      await tx.event.delete({ where: { id } });

      await logActivity(
        {
          action: "Deleted Event",
          entityType: "Event",
          entityId: id,
          details: { name: existing.name, slug: existing.slug },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete event");
  }
}
