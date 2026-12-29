import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { UpdateSettingsSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await prisma.setting.findMany({
      where: { isSecret: false },
      select: {
        id: true,
        key: true,
        value: true,
        description: true,
        updatedAt: true,
      },
    });

    return successResponse({
      settings,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve settings");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = UpdateSettingsSchema.parse(body);

    const setting = await prisma.$transaction(async (tx) => {
      const s = await tx.setting.upsert({
        where: { key: validated.key },
        create: {
          key: validated.key,
          value: validated.value,
          description: validated.description,
        },
        update: {
          value: validated.value,
          description: validated.description,
        },
      });

      await logActivity(
        {
          action: "Saved Application Setting",
          entityType: "Setting",
          entityId: s.id,
          details: { key: validated.key, value: validated.value },
          severity: "INFO",
        },
        tx
      );

      return s;
    });

    return successResponse(setting, 200);
  } catch (error) {
    return errorResponse(error, "Failed to update setting");
  }
}
