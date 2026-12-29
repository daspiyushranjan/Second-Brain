import { prisma } from "@/db/prisma";
import { logger } from "@/utils/logger";

export interface ResolveSponsorParams {
  eventId?: string | null;
  explicitSponsorId?: string | null;
  senderEmail?: string | null;
  extractedSponsorName?: string | null;
  sponsorsMentioned?: string[];
  communicationId?: string | null;
}

export interface ResolvedSponsor {
  id: string;
  eventId: string;
  name: string;
  company: string;
  contactEmail: string | null;
}

export interface ResolvedSponsorResult {
  sponsor: ResolvedSponsor | null;
  matchReason: string | null;
}

const GENERIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "aol.com",
  "mail.com",
]);

/**
 * Resolves the exact target sponsor from communication signals:
 * 1. Explicit sponsorId
 * 2. Pre-linked communication sponsorId
 * 3. Sender email match (contactEmail or corporate domain)
 * 4. Extracted sponsor name from LLM entity extraction
 * 5. General sponsors mentioned in the communication
 * 
 * NEVER defaults to a random or first sponsor in the database.
 */
export async function resolveTargetSponsor(
  params: ResolveSponsorParams
): Promise<ResolvedSponsorResult> {
  const {
    eventId,
    explicitSponsorId,
    senderEmail,
    extractedSponsorName,
    sponsorsMentioned,
    communicationId,
  } = params;

  // 1. Explicit sponsor ID provided
  if (explicitSponsorId) {
    const s = await prisma.sponsor.findUnique({
      where: { id: explicitSponsorId },
      select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
    });
    if (s) {
      logger.info(`Resolved sponsor by explicit sponsorId: ${s.company} (${s.id})`);
      return { sponsor: s, matchReason: `explicit_sponsor_id:${s.id}` };
    }
  }

  // 2. Pre-linked communication record
  if (communicationId) {
    const comm = await prisma.communication
      .findUnique({
        where: { id: communicationId },
        select: {
          sponsorId: true,
          sponsor: {
            select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
          },
        },
      })
      .catch(() => null);

    if (comm?.sponsor) {
      logger.info(`Resolved sponsor by communication link: ${comm.sponsor.company} (${comm.sponsor.id})`);
      return { sponsor: comm.sponsor, matchReason: `communication_link:${comm.sponsor.id}` };
    }
  }

  const baseWhere = eventId ? { eventId } : {};

  // 3. Sender Email Match (contactEmail)
  if (senderEmail && senderEmail.includes("@")) {
    const cleanEmail = senderEmail.trim().toLowerCase();

    // Exact email match
    const byEmail = await prisma.sponsor.findFirst({
      where: {
        ...baseWhere,
        contactEmail: { equals: cleanEmail, mode: "insensitive" },
      },
      select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
    });

    if (byEmail) {
      logger.info(`Resolved sponsor by exact contactEmail: ${byEmail.company} (${byEmail.id})`);
      return { sponsor: byEmail, matchReason: `email_exact:${cleanEmail}` };
    }

    // Corporate email domain matching (e.g. elena@quantumrobotics.ai -> "quantumrobotics")
    const domainPart = cleanEmail.split("@")[1];
    if (domainPart && !GENERIC_EMAIL_DOMAINS.has(domainPart)) {
      const domainName = domainPart.split(".")[0];
      if (domainName && domainName.length >= 3) {
        const byDomain = await prisma.sponsor.findFirst({
          where: {
            ...baseWhere,
            OR: [
              { company: { contains: domainName, mode: "insensitive" } },
              { name: { contains: domainName, mode: "insensitive" } },
            ],
          },
          select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
        });

        if (byDomain) {
          logger.info(`Resolved sponsor by corporate domain: ${byDomain.company} (${byDomain.id})`);
          return { sponsor: byDomain, matchReason: `email_domain:${domainName}` };
        }
      }
    }
  }

  // 4. Extracted Sponsor Name & Mentions
  const candidateNames: string[] = [];
  if (extractedSponsorName && extractedSponsorName.trim()) {
    candidateNames.push(extractedSponsorName.trim());
  }
  if (sponsorsMentioned && Array.isArray(sponsorsMentioned)) {
    for (const name of sponsorsMentioned) {
      if (name && name.trim() && !candidateNames.includes(name.trim())) {
        candidateNames.push(name.trim());
      }
    }
  }

  for (const candidate of candidateNames) {
    // Exact name or company match (case-insensitive)
    const exactMatch = await prisma.sponsor.findFirst({
      where: {
        ...baseWhere,
        OR: [
          { company: { equals: candidate, mode: "insensitive" } },
          { name: { equals: candidate, mode: "insensitive" } },
        ],
      },
      select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
    });

    if (exactMatch) {
      logger.info(`Resolved sponsor by exact company/name: ${exactMatch.company} (${exactMatch.id})`);
      return { sponsor: exactMatch, matchReason: `name_exact:${candidate}` };
    }

    // Partial contains match (e.g. "Quantum" in "Quantum Robotics")
    const partialMatch = await prisma.sponsor.findFirst({
      where: {
        ...baseWhere,
        OR: [
          { company: { contains: candidate, mode: "insensitive" } },
          { name: { contains: candidate, mode: "insensitive" } },
        ],
      },
      select: { id: true, eventId: true, name: true, company: true, contactEmail: true },
    });

    if (partialMatch) {
      logger.info(`Resolved sponsor by partial company/name: ${partialMatch.company} (${partialMatch.id})`);
      return { sponsor: partialMatch, matchReason: `name_partial:${candidate}` };
    }
  }

  logger.warn("Could not resolve existing sponsor from provided signals", {
    eventId: eventId || undefined,
    senderEmail: senderEmail || undefined,
    extractedSponsorName: extractedSponsorName || undefined,
    candidatesCount: candidateNames.length,
  });

  return { sponsor: null, matchReason: null };
}
