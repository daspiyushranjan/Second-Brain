import { NextRequest, NextResponse } from "next/server";
import { calendarService } from "@/services/calendar";
import { getEnv } from "@/config/env";
import { errorResponse, successResponse } from "@/utils/response";

export const dynamic = "force-dynamic";

/**
 * Initiates the Google Calendar OAuth 2.0 flow.
 * If accessed directly via browser navigation, redirects to the Google consent screen.
 * If requested with 'Accept: application/json', returns the authorization URL.
 */
export async function GET(req: NextRequest) {
  try {
    const env = getEnv();
    const googleProvider = calendarService.getGoogleProvider();

    if (!googleProvider) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "PROVIDER_NOT_CONFIGURED",
            message: "Google Calendar provider is not configured.",
          },
        },
        { status: 400 }
      );
    }

    if (
      !env.CALENDAR_CLIENT_ID ||
      env.CALENDAR_CLIENT_ID === "placeholder_calendar_client_id"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "OAUTH_CREDENTIALS_MISSING",
            message: "CALENDAR_CLIENT_ID is not configured in .env. Please configure your Google OAuth credentials first.",
          },
        },
        { status: 400 }
      );
    }

    const state = Math.random().toString(36).substring(2, 15);
    const authUrl = googleProvider.getAuthUrl(state);

    const acceptHeader = req.headers.get("accept") || "";
    if (acceptHeader.includes("application/json")) {
      return successResponse({ authUrl });
    }

    return NextResponse.redirect(authUrl);
  } catch (error) {
    return errorResponse(error, "Failed to generate Google Calendar auth URL");
  }
}
