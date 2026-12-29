import { describe, it, expect, vi, beforeEach } from "vitest";
import { VerificationAgent } from "../src/agents/verification";
import { prisma } from "../src/db/prisma";

describe("Phase 3: Stress-Testing the Verification Agent", () => {
  let verifier: VerificationAgent;

  beforeEach(() => {
    verifier = new VerificationAgent();
    vi.restoreAllMocks();
    vi.spyOn(prisma.activityLog, "create").mockResolvedValue({} as any);
  });

  it("stress-test 1: Catches missing record ID and returns FAILED with discrepancy", async () => {
    vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue(null);
    vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
      id: "vr-fail-1",
      status: "FAILED",
    } as any);
    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({} as any);

    const result = await verifier.execute(
      {
        executionResult: {
          actionExecuted: "sponsor_commitment_update",
          targetService: "sponsor_commitments",
          recordId: "non-existent-id-999",
          executionTimestamp: new Date().toISOString(),
          rawResponse: {},
          verificationPending: true,
        },
        expectedState: {
          tableOrService: "sponsor_commitments",
          recordId: "non-existent-id-999",
          expectedFields: { amount: 25000, tier: "GOLD" },
        },
      },
      { eventId: "evt-test-1", timestamp: new Date().toISOString() }
    );

    expect(result.status).toBe("failed");
    expect(result.output?.verified).toBe(false);
    expect(result.output?.evidence.discrepancies).toBeDefined();
    expect(result.output?.evidence.discrepancies?.[0]).toContain("not found in sponsor_commitments table");
    expect(result.output?.recoverySuggestion).toContain("Manual organizer audit required");
  });

  it("stress-test 2: Catches field mismatch (expected amount $50k, actual ground truth $20k)", async () => {
    const mockCommitment = {
      id: "comm-abc",
      sponsorId: "sp-1",
      tier: "SILVER",
      amount: 20000,
      status: "AGREED",
      deliverables: "Logo on badge",
      sponsor: { company: "CyberDyne" },
      event: { name: "Summit" },
    };

    vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue(mockCommitment as any);
    vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
      id: "vr-fail-2",
      status: "FAILED",
    } as any);
    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({} as any);

    const result = await verifier.execute(
      {
        executionResult: {
          actionExecuted: "sponsor_commitment_update",
          targetService: "sponsor_commitments",
          recordId: "comm-abc",
          executionTimestamp: new Date().toISOString(),
          rawResponse: {},
          verificationPending: true,
        },
        expectedState: {
          tableOrService: "sponsor_commitments",
          recordId: "comm-abc",
          expectedFields: { amount: 50000, tier: "GOLD" },
        },
      },
      { eventId: "evt-test-1", timestamp: new Date().toISOString() }
    );

    expect(result.status).toBe("failed");
    expect(result.output?.verified).toBe(false);
    expect(result.output?.evidence.matchesExpected).toBe(false);

    // Must identify both amount and tier discrepancies
    const discStr = result.output?.evidence.discrepancies?.join(" ") || "";
    expect(discStr).toContain('Field mismatch on "amount"');
    expect(discStr).toContain('Field mismatch on "tier"');
  });

  it("stress-test 3: Rejects unrecognized service without false success", async () => {
    vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
      id: "vr-fail-3",
      status: "FAILED",
    } as any);
    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({} as any);

    const result = await verifier.execute(
      {
        executionResult: {
          actionExecuted: "unknown_action",
          targetService: "unsupported_service_xyz",
          executionTimestamp: new Date().toISOString(),
          rawResponse: {},
          verificationPending: true,
        },
        expectedState: {
          tableOrService: "unsupported_service_xyz",
          recordId: "rec-xyz",
          expectedFields: {},
        },
      },
      { eventId: "evt-test-1", timestamp: new Date().toISOString() }
    );

    expect(result.status).toBe("failed");
    expect(result.output?.verified).toBe(false);
    expect(result.output?.evidence.discrepancies?.[0]).toContain("Unrecognized target service");
  });

  it("stress-test 4: Verifies true ONLY when ground truth matches all expected fields exactly", async () => {
    const mockCommitment = {
      id: "comm-exact",
      sponsorId: "sp-exact",
      tier: "PLATINUM",
      amount: 75000,
      status: "CONFIRMED",
      deliverables: "Keynote speaking slot",
      sponsor: { company: "OmniCorp" },
      event: { name: "Summit" },
    };

    vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue(mockCommitment as any);
    vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
      id: "vr-success-1",
      status: "VERIFIED",
    } as any);
    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({} as any);

    const result = await verifier.execute(
      {
        executionResult: {
          actionExecuted: "sponsor_commitment_update",
          targetService: "sponsor_commitments",
          recordId: "comm-exact",
          executionTimestamp: new Date().toISOString(),
          rawResponse: {},
          verificationPending: true,
        },
        expectedState: {
          tableOrService: "sponsor_commitments",
          recordId: "comm-exact",
          expectedFields: {
            tier: "PLATINUM",
            amount: 75000,
            status: "CONFIRMED",
          },
        },
      },
      { eventId: "evt-test-1", timestamp: new Date().toISOString() }
    );

    expect(result.status).toBe("completed");
    expect(result.output?.verified).toBe(true);
    expect(result.output?.evidence.matchesExpected).toBe(true);
    expect(result.output?.evidence.discrepancies).toBeUndefined();
    expect(result.output?.recoverySuggestion).toBeUndefined();
  });
});
