import { prisma } from "@/db/prisma";
import { calendarService } from "@/services/calendar";
import { logActivity } from "@/utils/activity";
import { successResponse, errorResponse } from "@/utils/response";

export const dynamic = "force-dynamic";

/**
 * Triggers a live connectivity and sync check for the calendar integration.
 */
export async function POST() {
  try {
    const status = await calendarService.verifyConnection();

    if (status.ok) {
      await prisma.integration.upsert({
        where: { provider: "google_calendar" },
        create: {
          provider: "google_calendar",
          isConnected: true,
          lastSyncAt: new Date(),
        },
        update: {
          lastSyncAt: new Date(),
        },
      });

      await logActivity({
        agentName: "coordinator",
        action: "Synced calendar integration connectivity",
        entityType: "Integration",
        severity: "INFO",
        details: { result: status },
      });
    }

    return successResponse({
      syncSuccess: status.ok,
      message: status.message,
      connectedEmail: status.connectedEmail,
    });
  } catch (error) {
    return errorResponse(error, "Failed to sync calendar");
  }
}
