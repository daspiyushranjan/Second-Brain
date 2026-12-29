import { NextRequest } from "next/server";
import { SponsorStatus } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { successResponse, errorResponse } from "@/utils/response";
import { CreateSponsorSchema } from "@/types/schemas";
import { logActivity } from "@/utils/activity";
import { logger } from "@/utils/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const eventId = searchParams.get("eventId");
    const query = searchParams.get("query") || searchParams.get("search");

    const [sponsors, commitmentTotal, events] = await Promise.all([
      prisma.sponsor.findMany({
        relationLoadStrategy: "join",
        where: {
          ...(status ? { status: status as SponsorStatus } : {}),
          ...(eventId ? { eventId } : {}),
          ...(query
            ? {
                OR: [
                  { name: { contains: query, mode: "insensitive" } },
                  { company: { contains: query, mode: "insensitive" } },
                  { contactEmail: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        take: 100,
        orderBy: { createdAt: "desc" },
        include: {
          event: {
            select: { id: true, name: true },
          },
          commitments: {
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      prisma.sponsorCommitment.aggregate({
        where: eventId ? { eventId } : undefined,
        _sum: {
          amount: true,
        },
        _count: true,
      }),
      prisma.event.findMany({
        select: { id: true, name: true },
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const durationMs = Date.now() - startTime;
    logger.info(`[Perf] /api/sponsors GET completed in ${durationMs}ms`);

    const response = successResponse({
      sponsors,
      summary: {
        totalSponsors: sponsors.length,
        totalCommitmentsCount: commitmentTotal._count,
        totalCommittedAmount: commitmentTotal._sum.amount ? Number(commitmentTotal._sum.amount) : 0,
      },
      events,
    });
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to retrieve sponsors and commitments");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateSponsorSchema.parse(body);

    const sponsor = await prisma.$transaction(async (tx) => {
      const sp = await tx.sponsor.create({
        data: {
          name: validated.name,
          company: validated.company,
          contactName: validated.contactName,
          contactEmail: validated.contactEmail,
          contactPhone: validated.contactPhone,
          status: validated.status || "PROSPECT",
          notes: validated.notes,
          eventId: validated.eventId,
        },
        include: {
          event: { select: { id: true, name: true } },
          commitments: true,
        },
      });

      await logActivity(
        {
          eventId: validated.eventId,
          action: "Registered Sponsor",
          entityType: "Sponsor",
          entityId: sp.id,
          details: {
            company: sp.company,
            contact: sp.name,
            status: sp.status,
          },
          severity: "SUCCESS",
        },
        tx
      );

      return sp;
    });

    return successResponse(sponsor, 201);
  } catch (error) {
    return errorResponse(error, "Failed to create sponsor");
  }
}
