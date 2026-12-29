import { NextRequest } from "next/server";
import { CommunicationStatus, CommunicationDirection, Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { CreateCommunicationSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { coordinatorAgent } from "@/agents/coordinator";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const direction = searchParams.get("direction");
    const eventId = searchParams.get("eventId");

    const communications = await prisma.communication.findMany({
      relationLoadStrategy: "join",
      where: {
        ...(status ? { status: status as CommunicationStatus } : {}),
        ...(direction ? { direction: direction as CommunicationDirection } : {}),
        ...(eventId ? { eventId } : {}),
      },
      take: 100,
      orderBy: { receivedAt: "desc" },
      select: {
        id: true,
        eventId: true,
        sponsorId: true,
        messageId: true,
        direction: true,
        channel: true,
        sender: true,
        recipient: true,
        subject: true,
        body: true,
        extractedData: true,
        status: true,
        receivedAt: true,
        createdAt: true,
        updatedAt: true,
        sponsor: {
          select: { id: true, name: true, company: true },
        },
        event: {
          select: { id: true, name: true },
        },
      },
    });

    const durationMs = Date.now() - startTime;
    logger.info(`[Perf] /api/inbox GET completed in ${durationMs}ms (count: ${communications.length})`);

    const response = successResponse({
      total: communications.length,
      communications,
    });
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to retrieve communications inbox");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateCommunicationSchema.parse(body);

    const communication = await prisma.$transaction(async (tx) => {
      // Find default event if not explicitly provided
      let targetEventId = validated.eventId;
      if (!targetEventId) {
        const firstEvent = await tx.event.findFirst({ select: { id: true } });
        targetEventId = firstEvent?.id || null;
      }

      // Try resolving sponsor by sender email if not provided
      let resolvedSponsorId = validated.sponsorId || null;
      if (!resolvedSponsorId && targetEventId && validated.sender && tx.sponsor) {
        const matchedSponsor = await tx.sponsor.findFirst({
          where: {
            eventId: targetEventId,
            contactEmail: { equals: validated.sender.trim(), mode: "insensitive" },
          },
          select: { id: true },
        });
        if (matchedSponsor) {
          resolvedSponsorId = matchedSponsor.id;
        }
      }

      const comm = await tx.communication.create({
        data: {
          sender: validated.sender,
          recipient: validated.recipient,
          subject: validated.subject || null,
          body: validated.body,
          channel: validated.channel,
          direction: validated.direction,
          eventId: targetEventId,
          sponsorId: resolvedSponsorId,
          extractedData: validated.extractedData ? (validated.extractedData as Prisma.InputJsonValue) : undefined,
          status: "RECEIVED",
          messageId: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        },
        include: {
          event: { select: { id: true, name: true } },
          sponsor: { select: { id: true, name: true, company: true } },
        },
      });

      await logActivity(
        {
          eventId: targetEventId,
          action: "Ingested Communication",
          entityType: "Communication",
          entityId: comm.id,
          details: {
            sender: comm.sender,
            subject: comm.subject,
            channel: comm.channel,
            direction: comm.direction,
          },
          severity: "INFO",
        },
        tx
      );

      return comm;
    });

    // Trigger Coordinator Agent to autonomously triage, extract, plan, and queue for human review
    try {
      const coordResult = await coordinatorAgent.execute(
        {
          instruction: `Process inbound communication from ${communication.sender}: ${communication.subject || "Message"}`,
          sourceEvent: {
            type: "incoming_email",
            payload: {
              messageId: communication.id,
              communicationId: communication.id,
              sponsorId: communication.sponsorId || undefined,
              sender: communication.sender,
              subject: communication.subject || undefined,
              body: communication.body,
              receivedAt:
                communication.receivedAt instanceof Date
                  ? communication.receivedAt.toISOString()
                  : communication.receivedAt
                    ? String(communication.receivedAt)
                    : new Date().toISOString(),
            },
          },
        },
        {
          eventId: communication.eventId || undefined,
          timestamp: new Date().toISOString(),
        }
      );

      // Extract details and suggested reply to store on the communication record
      const commStep = coordResult.output?.delegatedSteps.find((s) => s.agentName === "communication");
      if (commStep?.output) {
        await prisma.communication.update({
          where: { id: communication.id },
          data: {
            extractedData: commStep.output as Prisma.InputJsonValue,
            status: "PROCESSED",
          },
        });
      }
    } catch (agentErr) {
      logger.warn("Autonomous triage notice during communication ingestion:", { error: String(agentErr) });
    }

    const reloaded = await prisma.communication.findUnique({
      where: { id: communication.id },
      include: {
        event: { select: { id: true, name: true } },
        sponsor: { select: { id: true, name: true, company: true } },
      },
    });

    return successResponse(reloaded || communication, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create communication");
  }
}
