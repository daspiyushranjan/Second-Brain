import { NextRequest } from "next/server";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { getEnv } from "@/config/env";
import { emailService } from "@/services/email";
import { calendarService } from "@/services/calendar";
import { logActivity } from "@/utils/activity";

export const dynamic = "force-dynamic";

// Short 60s TTL cache for external email credential verification to avoid
// synchronous external API round-trips on every /integrations page load.
let emailVerifyCache: { ok: boolean; message: string; provider: string; expiresAt: number } | null = null;
const EMAIL_VERIFY_TTL_MS = 60_000;

export async function GET() {
  try {
    const env = getEnv();

    // Run database reachability check and integrations lookup in parallel
    const dbStart = Date.now();
    let dbStatus = "unreachable";
    let dbLatencyMs = 0;
    let databaseIntegrations: Array<Record<string, unknown>> = [];

    try {
      const [, integrations] = await Promise.all([
        prisma.$queryRaw`SELECT 1 as healthy`,
        prisma.integration.findMany({
          select: {
            id: true,
            provider: true,
            isConnected: true,
            lastSyncAt: true,
            createdAt: true,
            updatedAt: true,
            config: true,
          },
        }),
      ]);
      dbStatus = "connected";
      dbLatencyMs = Date.now() - dbStart;
      databaseIntegrations = integrations;
    } catch {
      dbStatus = "error";
    }

    // 2. Real LLM API Key evaluation
    const isLlmConfigured = Boolean(
      env.LLM_API_KEY &&
      env.LLM_API_KEY.trim() !== "" &&
      env.LLM_API_KEY !== "placeholder_llm_key" &&
      env.LLM_API_KEY.length > 5
    );

    // 3. Real Embedding API Key evaluation
    const isEmbeddingConfigured = Boolean(
      env.EMBEDDING_API_KEY &&
      env.EMBEDDING_API_KEY.trim() !== "" &&
      env.EMBEDDING_API_KEY !== "placeholder_embedding_key" &&
      env.EMBEDDING_API_KEY.length > 5
    );

    // 4. Live Email provider evaluation
    let emailStatus = "simulation_mode";
    let emailDetails = "Using mock/simulation mode (ready for dev & testing)";

    if (env.EMAIL_INTEGRATION_PROVIDER !== "mock") {
      const isEmailKeySet = Boolean(
        env.EMAIL_API_KEY &&
        env.EMAIL_API_KEY.trim() !== "" &&
        env.EMAIL_API_KEY !== "placeholder_email_key"
      );

      if (!isEmailKeySet) {
        emailStatus = "not_configured";
        emailDetails = `API key missing in .env for ${env.EMAIL_INTEGRATION_PROVIDER}`;
      } else {
        const now = Date.now();
        let verifyResult: { ok: boolean; message: string };
        if (
          emailVerifyCache &&
          emailVerifyCache.provider === env.EMAIL_INTEGRATION_PROVIDER &&
          now < emailVerifyCache.expiresAt
        ) {
          verifyResult = { ok: emailVerifyCache.ok, message: emailVerifyCache.message };
        } else {
          verifyResult = await emailService.verifyCredentials();
          emailVerifyCache = {
            ...verifyResult,
            provider: env.EMAIL_INTEGRATION_PROVIDER,
            expiresAt: now + EMAIL_VERIFY_TTL_MS,
          };
        }
        if (verifyResult.ok) {
          emailStatus = "connected";
          emailDetails = `Authenticated & live dispatch ready (${env.EMAIL_FROM})`;
        } else {
          emailStatus = "error";
          emailDetails = verifyResult.message;
        }
      }
    }

    // 5. Live Calendar provider evaluation (reusing databaseIntegrations from above)
    let calendarStatus = "simulation_mode";
    let calendarDetails = "Using mock/simulation mode (ready for dev & testing)";

    const calendarIntegration = databaseIntegrations.find(
      (item) => item.provider === "google_calendar"
    ) as { isConnected?: boolean; config?: { email?: string } } | undefined;

    const isGoogleConfigured = Boolean(
      env.CALENDAR_CLIENT_ID &&
      env.CALENDAR_CLIENT_ID.trim() !== "" &&
      env.CALENDAR_CLIENT_ID !== "placeholder_calendar_client_id"
    );

    if (env.CALENDAR_INTEGRATION_PROVIDER !== "mock") {
      if (!isGoogleConfigured) {
        calendarStatus = "not_configured";
        calendarDetails = "CALENDAR_CLIENT_ID missing in .env";
      } else if (calendarIntegration && calendarIntegration.isConnected) {
        const config = calendarIntegration.config as { email?: string } | null;
        calendarStatus = "connected";
        calendarDetails = config?.email
          ? `Connected to Google Calendar (${config.email})`
          : "Connected & authorized to primary calendar";
      } else {
        calendarStatus = "not_connected";
        calendarDetails = "OAuth credentials configured in .env; click Connect to authenticate";
      }
    } else {
      // If mock, but the user has already linked Google Calendar via OAuth in DB
      if (calendarIntegration && calendarIntegration.isConnected) {
        const config = calendarIntegration.config as { email?: string } | null;
        calendarStatus = "connected";
        calendarDetails = `Connected to Google Calendar (${config?.email || "Primary"})`;
      }
    }

    const configuredServices = [
      {
        id: "database",
        name: "Supabase Hosted PostgreSQL & pgvector",
        category: "Data & Vector Layer",
        provider: "supabase",
        model: "PostgreSQL 15+ (pgvector)",
        status: dbStatus,
        details: dbStatus === "connected" ? `Active connection (${dbLatencyMs}ms latency)` : "Connection failed",
      },
      {
        id: "llm",
        name: "Large Language Model Provider",
        category: "AI & Intelligence",
        provider: env.LLM_PROVIDER,
        model: env.LLM_MODEL,
        status: isLlmConfigured ? "connected" : "not_configured",
        details: isLlmConfigured
          ? `Model: ${env.LLM_MODEL} (API key active)`
          : "API key missing or placeholder in .env",
      },
      {
        id: "embedding",
        name: "Vector Embeddings & Semantic Search",
        category: "Knowledge & RAG",
        provider: env.EMBEDDING_PROVIDER,
        model: env.EMBEDDING_MODEL,
        status: isEmbeddingConfigured ? "connected" : "not_configured",
        details: isEmbeddingConfigured
          ? `${env.EMBEDDING_DIMENSION}d dimensions (${env.EMBEDDING_MODEL})`
          : "Embedding key missing or placeholder in .env",
      },
      {
        id: "email",
        name: "Inbound & Outbound Email Connector",
        category: "Communication",
        provider: env.EMAIL_INTEGRATION_PROVIDER,
        model: env.EMAIL_FROM,
        status: emailStatus,
        details: emailDetails,
        webhookUrl: `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/email`,
      },
      {
        id: "calendar",
        name: "Calendar Scheduling & Sync",
        category: "Planning",
        provider: env.CALENDAR_INTEGRATION_PROVIDER,
        model: "Google Calendar API v3",
        status: calendarStatus,
        details: calendarDetails,
        isConnected: calendarStatus === "connected",
      },
    ];

    return successResponse({
      databaseIntegrations,
      configuredServices,
    });
  } catch (error) {
    return errorResponse(error, "Failed to retrieve integrations");
  }
}

/**
 * Handles test actions (e.g. test email dispatch from the UI).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action;

    if (action === "test_email") {
      const to = body.to || "test@example.com";
      const subject = body.subject || "Second Brain Test Email";
      const messageBody = body.body || "This is a test notification confirming email integration.";

      const result = await emailService.sendEmail({
        to,
        subject,
        body: messageBody,
      });

      await logActivity({
        agentName: "communication",
        action: `Sent test email to ${to}`,
        entityType: "Email",
        severity: "INFO",
        details: { result },
      });

      return successResponse({ result });
    }

    if (action === "test_calendar") {
      const startTime = new Date(Date.now() + 3600000).toISOString();
      const endTime = new Date(Date.now() + 7200000).toISOString();

      const result = await calendarService.createEvent({
        title: body.title || "Second Brain Planning Checkpoint",
        description: body.description || "Automated sync event created from Integrations.",
        startTime,
        endTime,
      });

      await logActivity({
        agentName: "planning",
        action: `Created test calendar event: "${result.title}"`,
        entityType: "CalendarEvent",
        severity: "INFO",
        details: { result },
      });

      return successResponse({ result });
    }

    return errorResponse(new Error(`Unrecognized action: ${action}`), "Invalid action", 400);
  } catch (error) {
    return errorResponse(error, "Failed to perform integration action");
  }
}
