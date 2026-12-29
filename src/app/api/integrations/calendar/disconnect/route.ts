import { prisma } from "@/db/prisma";
import { Prisma } from "@prisma/client";
import { logActivity } from "@/utils/activity";
import { successResponse, errorResponse } from "@/utils/response";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

/**
 * Disconnects the calendar integration by clearing stored tokens in the database.
 */
export async function POST() {
  try {
    const existing = await prisma.integration.findUnique({
      where: { provider: "google_calendar" },
    });

    if (existing) {
      await prisma.integration.update({
        where: { provider: "google_calendar" },
        data: {
          isConnected: false,
          config: Prisma.DbNull,
          lastSyncAt: new Date(),
        },
      });

      await logActivity({
        agentName: "coordinator",
        action: "Disconnected Google Calendar integration",
        entityType: "Integration",
        entityId: existing.id,
        severity: "INFO",
        details: { provider: "google_calendar" },
      });
    }

    logger.info("Google Calendar disconnected successfully");
    return successResponse({ disconnected: true });
  } catch (error) {
    return errorResponse(error, "Failed to disconnect Google Calendar");
  }
}
