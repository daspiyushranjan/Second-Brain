import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveTargetSponsor } from "../src/agents/coordinator/sponsor-resolver";
import { executionAgent } from "../src/agents/execution";
import { coordinatorAgent } from "../src/agents/coordinator";
import { verificationAgent } from "../src/agents/verification";
import { prisma } from "../src/db/prisma";

describe("Sponsor Commitment Workflow Fixes", () => {
  const eventId = "evt-summit-2026";
  const context = {
    eventId,
    timestamp: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({
      id: "run-test",
      status: "COMPLETED",
    } as any);

    vi.spyOn(prisma.activityLog, "create").mockResolvedValue({
      id: "act-test",
    } as any);

    vi.spyOn(prisma.event, "findUnique").mockResolvedValue({
      id: eventId,
      name: "Summit 2026",
    } as any);
  });

  // ===========================================================================
  // 1. Sponsor Identity Resolution Tests
  // ===========================================================================
  describe("Sponsor Identity Resolution (resolveTargetSponsor)", () => {
    const sponsorA = {
      id: "sp-alpha-111",
      eventId,
      name: "Alice Alpha",
      company: "Alpha Robotics",
      contactEmail: "alice@alpharobotics.com",
    };

    const sponsorB = {
      id: "sp-beta-222",
      eventId,
      name: "Bob Beta",
      company: "Beta Systems",
      contactEmail: "bob@betasystems.io",
    };

    it("resolves sponsor correctly by explicit sponsorId", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(sponsorA as any);

      const res = await resolveTargetSponsor({
        eventId,
        explicitSponsorId: "sp-alpha-111",
      });

      expect(res.sponsor?.id).toBe("sp-alpha-111");
      expect(res.sponsor?.company).toBe("Alpha Robotics");
      expect(res.matchReason).toContain("explicit_sponsor_id");
    });

    it("resolves sponsor correctly by sender contactEmail", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(null);
      (vi.spyOn(prisma.sponsor, "findFirst") as any).mockImplementation(async (args: any) => {
        if (args?.where?.contactEmail?.equals === "bob@betasystems.io") {
          return sponsorB as any;
        }
        return null;
      });

      const res = await resolveTargetSponsor({
        eventId,
        senderEmail: "bob@betasystems.io",
      });

      expect(res.sponsor?.id).toBe("sp-beta-222");
      expect(res.sponsor?.company).toBe("Beta Systems");
      expect(res.matchReason).toContain("email_exact");
    });

    it("resolves sponsor correctly by corporate email domain", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(null);
      vi.spyOn(prisma.sponsor, "findFirst")
        .mockResolvedValueOnce(null) // exact email fails
        .mockResolvedValueOnce(sponsorA as any); // domain contains "alpharobotics"

      const res = await resolveTargetSponsor({
        eventId,
        senderEmail: "partnerships@alpharobotics.com",
      });

      expect(res.sponsor?.id).toBe("sp-alpha-111");
      expect(res.matchReason).toContain("email_domain");
    });

    it("resolves sponsor correctly by extracted sponsor company name", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(null);
      (vi.spyOn(prisma.sponsor, "findFirst") as any).mockImplementation(async (args: any) => {
        if (args?.where?.OR) {
          const matchCompany = args.where.OR.some(
            (cond: any) => cond?.company?.equals === "Beta Systems" || cond?.company?.contains === "Beta Systems"
          );
          if (matchCompany) return sponsorB as any;
        }
        return null;
      });

      const res = await resolveTargetSponsor({
        eventId,
        extractedSponsorName: "Beta Systems",
      });

      expect(res.sponsor?.id).toBe("sp-beta-222");
      expect(res.matchReason).toContain("name_exact");
    });

    it("returns null when no sponsor matches, never defaulting to an arbitrary sponsor", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(null);
      vi.spyOn(prisma.sponsor, "findFirst").mockResolvedValue(null);

      const res = await resolveTargetSponsor({
        eventId,
        extractedSponsorName: "Unknown Nonexistent Corp",
        senderEmail: "stranger@random.com",
      });

      expect(res.sponsor).toBeNull();
      expect(res.matchReason).toBeNull();
    });
  });

  // ===========================================================================
  // 2. Commitment Amount Replacement (Higher & Lower)
  // ===========================================================================
  describe("Execution Agent Amount Replacement (Not Addition)", () => {
    it("REPLACES amount when decreasing (e.g. from $50,000 to $20,000), never increments", async () => {
      const existingCommitment = {
        id: "comm-50k",
        sponsorId: "sp-beta-222",
        eventId,
        tier: "PLATINUM",
        amount: 50000,
        status: "AGREED",
      };

      vi.spyOn(prisma.sponsorCommitment, "findFirst").mockResolvedValue(existingCommitment as any);
      const updateSpy = vi.spyOn(prisma.sponsorCommitment, "update").mockResolvedValue({
        ...existingCommitment,
        tier: "GOLD",
        amount: 20000 as any,
      } as any);

      vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue({
        id: "comm-50k",
        sponsorId: "sp-beta-222",
        tier: "GOLD",
        amount: 20000 as any,
      } as any);

      const result = await executionAgent.execute(
        {
          taskId: "appr-decrease",
          actionType: "database_write",
          actionPayload: {
            sponsorId: "sp-beta-222",
            eventId,
            amount: 20000, // Reduced from 50,000 to 20,000
            tier: "GOLD",
            status: "AGREED",
          },
          humanApprovalToken: "token-valid-1",
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(updateSpy).toHaveBeenCalledWith({
        where: { id: "comm-50k" },
        data: expect.objectContaining({
          amount: 20000,
          tier: "GOLD",
        }),
      });
      // Verifying rawResponse contains the exact replaced amount (not 50000 + 20000 = 70000)
      expect(Number((result.output?.rawResponse as any)?.updatedCommitment?.amount)).toBe(20000);
    });

    it("REPLACES amount when increasing (e.g. from $10,000 to $35,000), never increments", async () => {
      const existingCommitment = {
        id: "comm-10k",
        sponsorId: "sp-alpha-111",
        eventId,
        tier: "SILVER",
        amount: 10000,
        status: "AGREED",
      };

      vi.spyOn(prisma.sponsorCommitment, "findFirst").mockResolvedValue(existingCommitment as any);
      const updateSpy = vi.spyOn(prisma.sponsorCommitment, "update").mockResolvedValue({
        ...existingCommitment,
        tier: "GOLD",
        amount: 35000 as any,
      } as any);

      vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue({
        id: "comm-10k",
        sponsorId: "sp-alpha-111",
        tier: "GOLD",
        amount: 35000 as any,
      } as any);

      const result = await executionAgent.execute(
        {
          taskId: "appr-increase",
          actionType: "database_write",
          actionPayload: {
            sponsorId: "sp-alpha-111",
            eventId,
            amount: 35000, // Increased from 10,000 to 35,000
            tier: "GOLD",
            status: "AGREED",
          },
          humanApprovalToken: "token-valid-2",
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(updateSpy).toHaveBeenCalledWith({
        where: { id: "comm-10k" },
        data: expect.objectContaining({
          amount: 35000,
          tier: "GOLD",
        }),
      });
      expect(Number((result.output?.rawResponse as any)?.updatedCommitment?.amount)).toBe(35000);
    });
  });

  // ===========================================================================
  // 3. Two Different Sponsors Independent Workflows
  // ===========================================================================
  describe("Two Different Sponsors Independent Workflows (No Cross-Contamination)", () => {
    const sponsorAlpha = {
      id: "sp-alpha-111",
      eventId,
      name: "Alpha Corp Rep",
      company: "Alpha Corp",
      contactEmail: "contact@alphacorp.com",
    };

    const sponsorBeta = {
      id: "sp-beta-222",
      eventId,
      name: "Beta Inc Rep",
      company: "Beta Inc",
      contactEmail: "contact@betainc.com",
    };

    it("processes increase for Sponsor Alpha and decrease for Sponsor Beta independently", async () => {
      // --- SPONSOR ALPHA (Increase from $10,000 to $30,000) ---
      vi.spyOn(prisma.approval, "findUnique").mockResolvedValueOnce({
        id: "appr-alpha",
        status: "APPROVED",
        payload: {
          sponsorId: "sp-alpha-111",
          proposedCommitment: {
            sponsorId: "sp-alpha-111",
            sponsorName: "Alpha Corp",
            tier: "GOLD",
            amount: 30000,
            notes: "Increase commitment to Gold",
          },
        },
        workflow: {
          id: "wf-alpha",
          eventId,
          status: "PAUSED_FOR_APPROVAL",
        },
      } as any);

      vi.spyOn(prisma.workflow, "update").mockResolvedValue({} as any);
      vi.spyOn(prisma.workflowStep, "create").mockResolvedValue({ id: "ws-1" } as any);
      vi.spyOn(prisma.workflowStep, "update").mockResolvedValue({} as any);

      vi.spyOn(prisma.sponsorCommitment, "findFirst").mockResolvedValueOnce({
        id: "comm-alpha-old",
        sponsorId: "sp-alpha-111",
        eventId,
        amount: 10000,
        tier: "SILVER",
      } as any);

      vi.spyOn(executionAgent, "execute").mockResolvedValueOnce({
        agentName: "execution",
        status: "completed",
        output: {
          actionExecuted: "database_write",
          targetService: "sponsor_commitments",
          recordId: "comm-alpha-old",
          executionTimestamp: new Date().toISOString(),
          rawResponse: { updatedCommitment: { id: "comm-alpha-old", sponsorId: "sp-alpha-111", amount: 30000, tier: "GOLD" } },
          verificationPending: true,
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(verificationAgent, "execute").mockResolvedValueOnce({
        agentName: "verification",
        status: "completed",
        output: {
          verified: true,
          checkedAt: new Date().toISOString(),
          targetService: "sponsor_commitments",
          evidence: {
            foundData: { id: "comm-alpha-old", sponsorId: "sp-alpha-111", tier: "GOLD", amount: 30000 },
            matchesExpected: true,
          },
        },
        executedAt: new Date().toISOString(),
      });

      const alphaRes = await coordinatorAgent.resumeWorkflowWithApproval("appr-alpha");
      expect(alphaRes.workflowId).toBe("wf-alpha");
      expect(alphaRes.executed).toBe(true);
      expect(alphaRes.verified).toBe(true);
      expect((alphaRes.verificationEvidence as any)?.foundData?.sponsorId).toBe("sp-alpha-111");
      expect((alphaRes.verificationEvidence as any)?.foundData?.amount).toBe(30000);

      // --- SPONSOR BETA (Decrease from $50,000 to $25,000) ---
      vi.spyOn(prisma.approval, "findUnique").mockResolvedValueOnce({
        id: "appr-beta",
        status: "APPROVED",
        payload: {
          sponsorId: "sp-beta-222",
          proposedCommitment: {
            sponsorId: "sp-beta-222",
            sponsorName: "Beta Inc",
            tier: "GOLD",
            amount: 25000,
            notes: "Decrease commitment to Gold",
          },
        },
        workflow: {
          id: "wf-beta",
          eventId,
          status: "PAUSED_FOR_APPROVAL",
        },
      } as any);

      vi.spyOn(prisma.sponsorCommitment, "findFirst").mockResolvedValueOnce({
        id: "comm-beta-old",
        sponsorId: "sp-beta-222",
        eventId,
        amount: 50000,
        tier: "PLATINUM",
      } as any);

      vi.spyOn(executionAgent, "execute").mockResolvedValueOnce({
        agentName: "execution",
        status: "completed",
        output: {
          actionExecuted: "database_write",
          targetService: "sponsor_commitments",
          recordId: "comm-beta-old",
          executionTimestamp: new Date().toISOString(),
          rawResponse: { updatedCommitment: { id: "comm-beta-old", sponsorId: "sp-beta-222", amount: 25000, tier: "GOLD" } },
          verificationPending: true,
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(verificationAgent, "execute").mockResolvedValueOnce({
        agentName: "verification",
        status: "completed",
        output: {
          verified: true,
          checkedAt: new Date().toISOString(),
          targetService: "sponsor_commitments",
          evidence: {
            foundData: { id: "comm-beta-old", sponsorId: "sp-beta-222", tier: "GOLD", amount: 25000 },
            matchesExpected: true,
          },
        },
        executedAt: new Date().toISOString(),
      });

      const betaRes = await coordinatorAgent.resumeWorkflowWithApproval("appr-beta");
      expect(betaRes.workflowId).toBe("wf-beta");
      expect(betaRes.executed).toBe(true);
      expect(betaRes.verified).toBe(true);
      expect((betaRes.verificationEvidence as any)?.foundData?.sponsorId).toBe("sp-beta-222");
      expect((betaRes.verificationEvidence as any)?.foundData?.amount).toBe(25000);
    });
  });
});
