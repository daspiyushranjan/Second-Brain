import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateTaskSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        event: { select: { id: true, name: true } },
        plan: { select: { id: true, title: true } },
        dependencies: {
          include: {
            dependsOnTask: { select: { id: true, title: true, status: true, priority: true } },
          },
        },
        dependents: {
          include: {
            task: { select: { id: true, title: true, status: true, priority: true } },
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundError(`Task with ID ${id} not found`);
    }

    return successResponse(task);
  } catch (error) {
    return errorResponse(error, "Failed to retrieve task details");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = UpdateTaskSchema.parse(body);

    const updatedTask = await prisma.$transaction(async (tx) => {
      const existing = await tx.task.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Task with ID ${id} not found`);
      }

      const task = await tx.task.update({
        where: { id },
        data: {
          ...(validated.title ? { title: validated.title } : {}),
          ...(validated.description !== undefined ? { description: validated.description } : {}),
          ...(validated.priority ? { priority: validated.priority } : {}),
          ...(validated.status ? { status: validated.status } : {}),
          ...(validated.deadline !== undefined
            ? { deadline: validated.deadline ? new Date(validated.deadline) : null }
            : {}),
          ...(validated.assignedTo !== undefined ? { assignedTo: validated.assignedTo } : {}),
          ...(validated.requiresApproval !== undefined
            ? { requiresApproval: validated.requiresApproval }
            : {}),
          ...(validated.planId !== undefined ? { planId: validated.planId } : {}),
        },
        include: {
          event: { select: { id: true, name: true } },
          plan: { select: { id: true, title: true } },
        },
      });

      await logActivity(
        {
          eventId: task.eventId,
          action: "Updated Task",
          entityType: "Task",
          entityId: task.id,
          details: {
            previousStatus: existing.status,
            newStatus: task.status,
            updates: validated,
          },
          severity: "INFO",
        },
        tx
      );

      return task;
    });

    return successResponse(updatedTask);
  } catch (error) {
    return errorResponse(error, "Failed to update task");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.task.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Task with ID ${id} not found`);
      }

      await tx.task.delete({ where: { id } });

      await logActivity(
        {
          eventId: existing.eventId,
          action: "Deleted Task",
          entityType: "Task",
          entityId: id,
          details: { title: existing.title, status: existing.status },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete task");
  }
}
