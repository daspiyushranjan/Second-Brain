import { NextRequest } from "next/server";
import { ActivitySeverityType } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const severity = searchParams.get("severity");
    const entityType = searchParams.get("entityType");
    const eventId = searchParams.get("eventId");

    const [activityLogs, verificationRecords] = await Promise.all([
      prisma.activityLog.findMany({
        relationLoadStrategy: "join",
        where: {
          ...(severity ? { severity: severity as ActivitySeverityType } : {}),
          ...(entityType ? { entityType } : {}),
          ...(eventId ? { eventId } : {}),
        },
        take: 100,
        orderBy: { createdAt: "desc" },
        include: {
          event: { select: { id: true, name: true } },
        },
      }),
      prisma.verificationRecord.findMany({
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const durationMs = Date.now() - startTime;
    const response = successResponse({
      totalActivityLogs: activityLogs.length,
      totalVerifications: verificationRecords.length,
      activityLogs,
      verificationRecords,
    });
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to retrieve activity and verification logs");
  }
}
