import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { calendarService } from "@/services/calendar";
import { logActivity } from "@/utils/activity";
import { logger } from "@/utils/logger";
import { getEnv } from "@/config/env";

export const dynamic = "force-dynamic";

/**
 * Handles the Google OAuth 2.0 redirect callback.
 * Exchanges the authorization code for access and refresh tokens,
 * persists them into the `integrations` table, and logs the connection.
 */
export async function GET(req: NextRequest) {
  const env = getEnv();
  const searchParams = req.nextUrl.searchParams;
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  const baseUrl = env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  if (error) {
    logger.error("Google Calendar OAuth error callback received", { error });
    return NextResponse.redirect(`${baseUrl}/integrations?calendar_error=${encodeURIComponent(error)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${baseUrl}/integrations?calendar_error=missing_code`);
  }

  try {
    const googleProvider = calendarService.getGoogleProvider();
    if (!googleProvider) {
      throw new Error("Google Calendar provider is not available");
    }

    // Exchange authorization code for tokens
    const tokens = await googleProvider.exchangeCodeForTokens(code);
    const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString();

    // Persist or update integration record in Supabase
    const integration = await prisma.integration.upsert({
      where: { provider: "google_calendar" },
      create: {
        provider: "google_calendar",
        isConnected: true,
        config: {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt,
          email: tokens.email,
          connectedAt: new Date().toISOString(),
        },
        lastSyncAt: new Date(),
      },
      update: {
        isConnected: true,
        config: {
          accessToken: tokens.accessToken,
          ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
          expiresAt,
          email: tokens.email,
          connectedAt: new Date().toISOString(),
        },
        lastSyncAt: new Date(),
      },
    });

    await logActivity({
      agentName: "coordinator",
      action: `Connected Google Calendar (${tokens.email || "Primary Calendar"})`,
      entityType: "Integration",
      entityId: integration.id,
      severity: "SUCCESS",
      details: {
        provider: "google_calendar",
        email: tokens.email,
        connectedAt: new Date().toISOString(),
      },
    });

    logger.info(`Google Calendar successfully connected for ${tokens.email || "organizer"}`);

    return NextResponse.redirect(`${baseUrl}/integrations?calendar_connected=true`);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logger.error("Failed to exchange Google OAuth code for tokens", err);
    return NextResponse.redirect(
      `${baseUrl}/integrations?calendar_error=${encodeURIComponent(errMsg)}`
    );
  }
}
