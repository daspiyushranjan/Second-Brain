import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { logActivity } from "@/utils/activity";
import { NotFoundError } from "@/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        event: { select: { id: true, name: true } },
        chunks: {
          select: {
            id: true,
            title: true,
            content: true,
            chunkIndex: true,
            tokenCount: true,
            createdAt: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundError(`Document with ID ${id} not found`);
    }

    return successResponse(document);
  } catch (error) {
    return errorResponse(error, "Failed to retrieve document details");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.document.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Document with ID ${id} not found`);
      }

      await tx.document.delete({ where: { id } });

      await logActivity(
        {
          eventId: existing.eventId,
          action: "Deleted Document",
          entityType: "Document",
          entityId: id,
          details: { title: existing.title },
          severity: "WARNING",
        },
        tx
      );

      return { id, deleted: true };
    });

    return successResponse(result);
  } catch (error) {
    return errorResponse(error, "Failed to delete document");
  }
}
