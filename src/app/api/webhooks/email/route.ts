import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { emailService } from "@/services/email";
import { coordinatorAgent } from "@/agents/coordinator";
import { logActivity } from "@/utils/activity";
import { successResponse, errorResponse } from "@/utils/response";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

/**
 * INBOUND EMAIL WEBHOOK ENDPOINT
 * Receives incoming emails from real email providers (e.g. Resend, SendGrid inbound parse, or external webhooks).
 * 
 * Security:
 * - Validates EMAIL_WEBHOOK_SECRET via 'x-webhook-secret' header or 'Authorization: Bearer <secret>'.
 * 
 * Pipeline:
 * - Ingests message into `communications` table.
 * - Resolves sponsor context.
 * - Triggers the full Loop 4 Multi-Agent Coordinated Triage workflow via CoordinatorAgent.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Webhook Secret Validation
    const secretHeader = req.headers.get("x-webhook-secret");
    const authHeader = req.headers.get("authorization");

    const isValidSecret = emailService.validateWebhookSignature(secretHeader, authHeader);
    if (!isValidSecret) {
      logger.warn("Inbound email webhook rejected: Invalid or missing webhook secret.");
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED_WEBHOOK",
            message: "Invalid or missing webhook secret in 'x-webhook-secret' or 'Authorization' header.",
          },
        },
        { status: 401 }
      );
    }

    // 2. Parse Raw Payload
    const rawBody = await req.json().catch(() => ({}));
    const inbound = emailService.parseInboundWebhook(rawBody);

    logger.info(`Processing inbound email webhook from ${inbound.sender} (Subject: ${inbound.subject})`);

    // 3. Resolve Target Event
    let eventId = (rawBody.eventId as string) || req.nextUrl.searchParams.get("eventId");
    if (!eventId) {
      const activeEvent = await prisma.event.findFirst({
        orderBy: { startDate: "asc" },
      });
      if (activeEvent) {
        eventId = activeEvent.id;
      }
    }

    if (!eventId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "NO_ACTIVE_EVENT",
            message: "No event context found in database to associate with incoming email.",
          },
        },
        { status: 400 }
      );
    }

    // 4. Resolve Sponsor Context (if sender is a registered sponsor contact)
    let sponsorId: string | null = null;
    const matchedSponsor = await prisma.sponsor.findFirst({
      where: {
        eventId,
        contactEmail: {
          equals: inbound.sender.trim(),
          mode: "insensitive",
        },
      },
    });
    if (matchedSponsor) {
      sponsorId = matchedSponsor.id;
    }

    // 5. Ingest into Communications Table
    const communication = await prisma.communication.create({
      data: {
        eventId,
        sponsorId,
        channel: "EMAIL",
        direction: "INBOUND",
        sender: inbound.sender,
        recipient: inbound.recipient,
        subject: inbound.subject,
        body: inbound.body,
        status: "PROCESSED",
      },
    });

    // 6. Log Activity
    await logActivity({
      agentName: "communication",
      eventId,
      action: `Received Inbound Email Webhook from ${inbound.sender}`,
      entityType: "Communication",
      entityId: communication.id,
      severity: "INFO",
      details: {
        messageId: inbound.messageId,
        subject: inbound.subject,
        sponsorId,
      },
    });

    // 7. Dispatch directly to Coordinator Agent (Loop 4 multi-agent pipeline)
    const workflowResult = await coordinatorAgent.execute(
      {
        instruction: `Process inbound email from ${inbound.sender}: "${inbound.subject}"`,
        sourceEvent: {
          type: "incoming_email",
          payload: {
            communicationId: communication.id,
            sponsorId,
            sender: inbound.sender,
            subject: inbound.subject,
            body: inbound.body,
            messageId: inbound.messageId,
            receivedAt: inbound.receivedAt,
          },
        },
      },
      {
        eventId,
        timestamp: new Date().toISOString(),
      }
    );

    return successResponse({
      received: true,
      communicationId: communication.id,
      workflowId: workflowResult.output?.workflowId,
      orchestrationStatus: workflowResult.output?.overallStatus,
    });
  } catch (error) {
    logger.error("Inbound email webhook handling threw exception", error);
    return errorResponse(error, "Failed to process incoming email webhook");
  }
}
