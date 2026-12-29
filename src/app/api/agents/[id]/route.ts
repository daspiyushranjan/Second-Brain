import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const agentName = id.toLowerCase();

    const [runs, approvals, totalCount] = await Promise.all([
      prisma.agentRun.findMany({
        where: { agentName },
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
      prisma.approval.findMany({
        where: { requestedByAgent: agentName },
        take: 20,
        orderBy: { createdAt: "desc" },
      }),
      prisma.agentRun.count({
        where: { agentName },
      }),
    ]);

    return successResponse({
      agentId: agentName,
      totalRuns: totalCount,
      recentRuns: runs,
      approvals,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve agent history");
  }
}
