import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { CreateTaskDependencySchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { ValidationError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateTaskDependencySchema.parse(body);

    if (validated.taskId === validated.dependsOnTaskId) {
      throw new ValidationError("A task cannot depend on itself");
    }

    const dependency = await prisma.$transaction(async (tx) => {
      const dep = await tx.taskDependency.upsert({
        where: {
          taskId_dependsOnTaskId: {
            taskId: validated.taskId,
            dependsOnTaskId: validated.dependsOnTaskId,
          },
        },
        create: {
          taskId: validated.taskId,
          dependsOnTaskId: validated.dependsOnTaskId,
          type: validated.type || "BLOCKS",
        },
        update: {
          type: validated.type || "BLOCKS",
        },
        include: {
          task: { select: { id: true, title: true, eventId: true } },
          dependsOnTask: { select: { id: true, title: true } },
        },
      });

      await logActivity(
        {
          eventId: dep.task.eventId,
          action: "Added Task Dependency",
          entityType: "TaskDependency",
          entityId: dep.id,
          details: {
            task: dep.task.title,
            blockedBy: dep.dependsOnTask.title,
            type: dep.type,
          },
          severity: "INFO",
        },
        tx
      );

      return dep;
    });

    return successResponse(dependency, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create task dependency");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const taskId = searchParams.get("taskId");
    const dependsOnTaskId = searchParams.get("dependsOnTaskId");

    if (!taskId || !dependsOnTaskId) {
      throw new ValidationError("Both taskId and dependsOnTaskId are required");
    }

    await prisma.taskDependency.delete({
      where: {
        taskId_dependsOnTaskId: {
          taskId,
          dependsOnTaskId,
        },
      },
    });

    return successResponse({ deleted: true });
  } catch (error) {
    return errorResponse(error, "Failed to remove task dependency");
  }
}
