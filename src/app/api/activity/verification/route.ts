import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { z } from "zod";
import { logActivity } from "@/utils/activity";

export const dynamic = "force-dynamic";

const CreateVerificationSchema = z.object({
  actionType: z.string().min(2, "Action type is required"),
  targetService: z.string().min(2, "Target service is required"),
  recordId: z.string().min(1, "Record ID is required"),
  agentRunId: z.string().optional().nullable(),
  status: z.enum(["VERIFIED", "FAILED", "PENDING"]).default("PENDING"),
  evidence: z.record(z.any()),
  discrepancy: z.record(z.any()).optional().nullable(),
  recoverySuggestion: z.string().optional().nullable(),
});

export async function GET() {
  try {
    const verifications = await prisma.verificationRecord.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
    });
    return successResponse(verifications);
  } catch (error) {
    return errorResponse(error, "Failed to retrieve verification records");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateVerificationSchema.parse(body);

    const record = await prisma.$transaction(async (tx) => {
      const rec = await tx.verificationRecord.create({
        data: {
          actionType: validated.actionType,
          targetService: validated.targetService,
          recordId: validated.recordId,
          agentRunId: validated.agentRunId || null,
          status: validated.status,
          evidence: (validated.evidence || {}) as Prisma.InputJsonValue,
          discrepancy: validated.discrepancy ? (validated.discrepancy as Prisma.InputJsonValue) : undefined,
          recoverySuggestion: validated.recoverySuggestion,
          verifiedAt: validated.status === "VERIFIED" ? new Date() : null,
        },
      });

      await logActivity(
        {
          action: "Audited Action Verification",
          entityType: "VerificationRecord",
          entityId: rec.id,
          details: {
            actionType: rec.actionType,
            service: rec.targetService,
            recordId: rec.recordId,
            status: rec.status,
          },
          severity: rec.status === "VERIFIED" ? "SUCCESS" : rec.status === "FAILED" ? "ERROR" : "INFO",
        },
        tx
      );

      return rec;
    });

    return successResponse(record, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create verification record");
  }
}
