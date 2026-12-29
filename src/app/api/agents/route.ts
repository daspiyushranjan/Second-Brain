import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId");

    // Fetch live agent runs and approvals from database
    const [recentRuns, pendingApprovals, activeRunsCount] = await Promise.all([
      prisma.agentRun.findMany({
        where: agentId ? { agentName: agentId } : undefined,
        take: 20,
        orderBy: { createdAt: "desc" },
      }),
      prisma.approval.findMany({
        where: {
          status: "PENDING",
          ...(agentId ? { requestedByAgent: agentId } : {}),
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.agentRun.groupBy({
        by: ["agentName"],
        where: { status: "RUNNING" },
        _count: true,
      }),
    ]);

    const activeRunMap = new Map(
      activeRunsCount.map((item) => [item.agentName.toLowerCase(), item._count])
    );

    const agentDirectory = [
      {
        id: "coordinator",
        name: "Coordinator Agent",
        role: "Central Brain",
        description: "Receives inputs, delegates, coordinates workflows, and tracks overall progress.",
        status: (activeRunMap.get("coordinator") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
      {
        id: "communication",
        name: "Communication Agent",
        role: "External Communications",
        description: "Extracts commitments, deadlines, and requests; drafts responses for human approval.",
        status: (activeRunMap.get("communication") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
      {
        id: "knowledge",
        name: "Knowledge Agent",
        role: "Memory & RAG",
        description: "Stores and retrieves event information and documents via pgvector semantic search.",
        status: (activeRunMap.get("knowledge") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
      {
        id: "planning",
        name: "Planning Agent",
        role: "Task & Plan Architect",
        description: "Turns information into actionable plans, tasks, deadlines, and identifies conflicts.",
        status: (activeRunMap.get("planning") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
      {
        id: "execution",
        name: "Execution Agent",
        role: "Action Executor",
        description: "Carries out only human-approved operations against databases and tools.",
        status: (activeRunMap.get("execution") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
      {
        id: "verification",
        name: "Verification Agent",
        role: "Truth & Evidence Verifier",
        description: "Independently checks database and API states to verify actions succeeded.",
        status: (activeRunMap.get("verification") || 0) > 0 ? "running" : "idle",
        implementationStatus: "scaffolded (intelligence in Loop 4)",
      },
    ];

    return successResponse({
      agents: agentDirectory,
      recentRuns,
      pendingApprovals,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve agents overview");
  }
}
