import { NextRequest } from "next/server";
import { TaskStatus, TaskPriority } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { CreateTaskSchema, CreatePlanSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const eventId = searchParams.get("eventId");

    const [plans, tasks, events] = await Promise.all([
      prisma.plan.findMany({
        relationLoadStrategy: "join",
        where: eventId ? { eventId } : undefined,
        take: 50,
        orderBy: { createdAt: "desc" },
        include: {
          event: { select: { id: true, name: true } },
          _count: {
            select: { tasks: true },
          },
        },
      }),
      prisma.task.findMany({
        relationLoadStrategy: "join",
        where: {
          ...(status ? { status: status as TaskStatus } : {}),
          ...(priority ? { priority: priority as TaskPriority } : {}),
          ...(eventId ? { eventId } : {}),
        },
        take: 100,
        orderBy: [{ priority: "desc" }, { deadline: "asc" }, { createdAt: "desc" }],
        include: {
          event: {
            select: { id: true, name: true },
          },
          plan: {
            select: { id: true, title: true },
          },
          dependencies: {
            include: {
              dependsOnTask: { select: { id: true, title: true, status: true } },
            },
          },
          dependents: {
            include: {
              task: { select: { id: true, title: true, status: true } },
            },
          },
        },
      }),
      prisma.event.findMany({
        select: { id: true, name: true },
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const durationMs = Date.now() - startTime;
    logger.info(`[Perf] /api/planning GET completed in ${durationMs}ms`);

    const response = successResponse({
      plans,
      tasks,
      events,
    });
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to retrieve planning and task data");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Check if body is a Plan or Task creation
    if (body.goal) {
      const validated = CreatePlanSchema.parse(body);
      const plan = await prisma.$transaction(async (tx) => {
        const p = await tx.plan.create({
          data: {
            title: validated.title,
            goal: validated.goal,
            summary: validated.summary,
            status: validated.status || "DRAFT",
            eventId: validated.eventId,
          },
          include: {
            event: { select: { id: true, name: true } },
          },
        });

        await logActivity(
          {
            eventId: validated.eventId,
            action: "Created Operational Plan",
            entityType: "Plan",
            entityId: p.id,
            details: { title: p.title, goal: p.goal },
            severity: "SUCCESS",
          },
          tx
        );

        return p;
      });

      return successResponse(plan, 201);
    } else {
      const validated = CreateTaskSchema.parse(body);
      const task = await prisma.$transaction(async (tx) => {
        const t = await tx.task.create({
          data: {
            title: validated.title,
            description: validated.description,
            priority: validated.priority,
            status: validated.status,
            deadline: validated.deadline ? new Date(validated.deadline) : null,
            assignedTo: validated.assignedTo,
            requiresApproval: validated.requiresApproval,
            eventId: validated.eventId,
            planId: validated.planId || null,
          },
          include: {
            event: { select: { id: true, name: true } },
            plan: { select: { id: true, title: true } },
          },
        });

        await logActivity(
          {
            eventId: validated.eventId,
            action: "Created Task",
            entityType: "Task",
            entityId: t.id,
            details: {
              title: t.title,
              priority: t.priority,
              status: t.status,
              requiresApproval: t.requiresApproval,
            },
            severity: "INFO",
          },
          tx
        );

        return t;
      });

      return successResponse(task, 201);
    }
  } catch (error) {
    return errorResponse(error, "Failed to create planning item");
  }
}
