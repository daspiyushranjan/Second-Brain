import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  coordinatorAgent,
  communicationAgent,
  knowledgeAgent,
  planningAgent,
  executionAgent,
  verificationAgent,
} from "../src/agents";
import { prisma } from "../src/db/prisma";
import { llmClient } from "../src/services/llm/client";
import { UnauthorizedError } from "../src/utils/errors";

describe("Loop 4: Multi-Agent Intelligence & Coordinated Workflows", () => {
  const context = {
    eventId: "test-event-123",
    timestamp: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.restoreAllMocks();

    // Default Prisma mocks for agent runs and audit logging
    vi.spyOn(prisma.agentRun, "create").mockResolvedValue({
      id: "run-1",
      agentName: "mock",
      status: "COMPLETED",
    } as any);

    vi.spyOn(prisma.activityLog, "create").mockResolvedValue({
      id: "act-1",
    } as any);

    vi.spyOn(prisma.event, "findUnique").mockResolvedValue({
      id: "test-event-123",
      name: "Summit",
    } as any);
  });

  // ---------------------------------------------------------------------------
  // 1. Communication Agent Tests
  // ---------------------------------------------------------------------------
  describe("Communication Agent", () => {
    it("extracts intent, commitments, deadlines, and flags reply for mandatory human approval", async () => {
      vi.spyOn(llmClient, "generateCompletion").mockResolvedValue({
        content: JSON.stringify({
          senderName: "Sarah Jenkins",
          sponsorsMentioned: ["Acme Corp"],
          deadlines: ["2026-12-01"],
          requests: ["Keynote slot confirmation"],
          actionItems: ["Draft revised contract"],
          commitments: [
            {
              sponsorName: "Acme Corp",
              tier: "GOLD",
              amount: 15000,
              deadline: "2026-12-01",
              notes: "Requires keynote slot",
            },
          ],
          suggestedReply: {
            subject: "Re: Sponsorship Upgrade",
            body: "Thank you Sarah, we are reviewing your Gold Tier request.",
          },
        }),
        model: "mock-model",
        provider: "mock",
        durationMs: 120,
      });

      const result = await communicationAgent.execute(
        {
          rawMessage: {
            sender: "sarah@acme.com",
            subject: "Sponsorship Upgrade",
            body: "Hi team, we'd like to upgrade to Gold Tier ($15k) with a keynote speaking slot.",
            receivedAt: new Date().toISOString(),
          },
        },
        context
      );

      expect(result.agentName).toBe("communication");
      expect(result.status).toBe("completed");
      expect(result.requiresApproval).toBe(true);
      expect(result.output?.suggestedReply?.needsHumanApproval).toBe(true);
      expect(result.output?.extractedEntities.commitments).toHaveLength(1);
      expect(result.output?.extractedEntities.commitments[0].amount).toBe(15000);
      expect(result.output?.extractedEntities.commitments[0].tier).toBe("GOLD");
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Knowledge Agent Tests
  // ---------------------------------------------------------------------------
  describe("Knowledge Agent", () => {
    it("retrieves chunks and synthesizes answer citing source documents", async () => {
      vi.spyOn(prisma, "$queryRawUnsafe").mockResolvedValue([
        {
          id: "chunk-1",
          documentId: "doc-1",
          eventId: "test-event-123",
          title: "Sponsorship Prospectus",
          content: "Gold Tier sponsors receive a keynote speaking slot and 10 VIP passes for $15,000.",
          chunkIndex: 0,
          documentTitle: "Sponsorship Prospectus",
          similarity: 0.89,
        },
      ]);

      vi.spyOn(llmClient, "generateCompletion").mockResolvedValue({
        content: "Based on the Sponsorship Prospectus, Gold Tier includes a keynote speaking slot and 10 VIP passes for $15,000.",
        model: "mock-model",
        provider: "mock",
        durationMs: 95,
      });

      const result = await knowledgeAgent.execute(
        {
          query: "What are the Gold Tier deliverables and pricing?",
          filterByEventId: "test-event-123",
        },
        context
      );

      expect(result.agentName).toBe("knowledge");
      expect(result.status).toBe("completed");
      expect(result.output?.relevantChunks).toHaveLength(1);
      expect(result.output?.synthesizedAnswer).toContain("Gold Tier");
      expect(result.output?.confidenceScore).toBeGreaterThan(0.7);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Planning Agent Tests
  // ---------------------------------------------------------------------------
  describe("Planning Agent", () => {
    it("proposes structured tasks, priorities, deadlines, and identifies prerequisites", async () => {
      vi.spyOn(llmClient, "generateCompletion").mockResolvedValue({
        content: JSON.stringify({
          summary: "Execution plan for Gold Tier sponsor upgrade",
          proposedTasks: [
            {
              title: "Update Sponsor Contract",
              description: "Draft addendum for Gold Tier and keynote slot",
              priority: "high",
              deadline: "2026-11-25",
              suggestedAssignee: "Sponsorship Lead",
              dependencies: [],
            },
            {
              title: "Reserve Main Stage Keynote Slot",
              description: "Block 30 minutes in agenda schedule",
              priority: "critical",
              deadline: "2026-11-26",
              suggestedAssignee: "Content Lead",
              dependencies: ["Update Sponsor Contract"],
            },
          ],
          identifiedConflicts: [],
          missingInformation: ["Speaker bio and presentation title"],
        }),
        model: "mock-model",
        provider: "mock",
        durationMs: 140,
      });

      const result = await planningAgent.execute(
        {
          goal: "Upgrade Acme Corp to Gold Tier sponsor",
          contextData: {},
        },
        context
      );

      expect(result.agentName).toBe("planning");
      expect(result.status).toBe("completed");
      expect(result.output?.proposedTasks).toHaveLength(2);
      expect(result.output?.proposedTasks[0].priority).toBe("high");
      expect(result.output?.missingInformation).toContain("Speaker bio and presentation title");
      expect(result.requiresApproval).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Coordinator Agent Tests
  // ---------------------------------------------------------------------------
  describe("Coordinator Agent", () => {
    it("orchestrates multi-agent triage and creates workflow paused for human approval", async () => {
      vi.spyOn(prisma.workflow, "create").mockResolvedValue({
        id: "wf-123",
        title: "Test Workflow",
        status: "RUNNING",
        trigger: "incoming_email",
      } as any);

      vi.spyOn(prisma.workflow, "update").mockResolvedValue({} as any);
      vi.spyOn(prisma.workflowStep, "create").mockResolvedValue({ id: "ws-1" } as any);
      vi.spyOn(prisma.workflowStep, "update").mockResolvedValue({} as any);

      vi.spyOn(prisma.approval, "create").mockResolvedValue({
        id: "appr-456",
        workflowId: "wf-123",
        status: "PENDING",
      } as any);

      // Mock sub-agents
      vi.spyOn(communicationAgent, "execute").mockResolvedValue({
        agentName: "communication",
        status: "completed",
        output: {
          extractedEntities: {
            sponsorsMentioned: ["Acme Corp"],
            deadlines: ["2026-12-01"],
            requests: ["Upgrade to Gold"],
            actionItems: ["Draft addendum"],
            commitments: [
              {
                sponsorName: "Acme Corp",
                tier: "GOLD",
                amount: 15000,
                notes: "Keynote slot required",
              },
            ],
          },
          suggestedReply: {
            subject: "Re: Gold Upgrade",
            body: "Thank you for the update.",
            needsHumanApproval: true,
          },
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(knowledgeAgent, "execute").mockResolvedValue({
        agentName: "knowledge",
        status: "completed",
        output: {
          relevantChunks: [],
          synthesizedAnswer: "Acme currently has a Silver agreement for $5,000.",
          confidenceScore: 0.9,
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(planningAgent, "execute").mockResolvedValue({
        agentName: "planning",
        status: "completed",
        output: {
          summary: "Plan to upgrade Acme to Gold Tier",
          proposedTasks: [],
          identifiedConflicts: [],
          missingInformation: [],
        },
        executedAt: new Date().toISOString(),
      });

      const result = await coordinatorAgent.execute(
        {
          instruction: "Process sponsor upgrade request from Acme Corp",
          sourceEvent: {
            type: "incoming_email",
            payload: {
              sender: "sponsor@acme.com",
              subject: "Gold Upgrade",
              body: "We want to upgrade to Gold Tier for $15,000.",
            },
          },
        },
        context
      );

      expect(result.agentName).toBe("coordinator");
      expect(result.status).toBe("completed");
      expect(result.output?.workflowId).toBe("wf-123");
      expect(result.output?.overallStatus).toBe("waiting_human_approval");
      expect(result.output?.delegatedSteps).toHaveLength(3);
    });

    it("resumes workflow on approval, triggering Execution and Verification Agents", async () => {
      vi.spyOn(prisma.approval, "findUnique").mockResolvedValue({
        id: "appr-123",
        status: "APPROVED",
        payload: {
          proposedCommitment: {
            sponsorName: "Acme Corp",
            tier: "GOLD",
            amount: 15000,
            notes: "Keynote speaking slot",
          },
        },
        workflow: {
          id: "wf-123",
          eventId: "test-event-123",
          status: "PAUSED_FOR_APPROVAL",
        },
      } as any);

      vi.spyOn(prisma.workflow, "update").mockResolvedValue({} as any);
      vi.spyOn(prisma.workflowStep, "create").mockResolvedValue({ id: "ws-exec" } as any);
      vi.spyOn(prisma.workflowStep, "update").mockResolvedValue({} as any);

      vi.spyOn(prisma.sponsor, "findFirst").mockResolvedValue({
        id: "sp-1",
        name: "Acme Corp",
      } as any);

      vi.spyOn(executionAgent, "execute").mockResolvedValue({
        agentName: "execution",
        status: "completed",
        output: {
          actionExecuted: "database_write",
          targetService: "sponsor_commitments",
          recordId: "comm-123",
          executionTimestamp: new Date().toISOString(),
          rawResponse: { status: "committed" },
          verificationPending: true,
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(verificationAgent, "execute").mockResolvedValue({
        agentName: "verification",
        status: "completed",
        output: {
          verified: true,
          checkedAt: new Date().toISOString(),
          targetService: "sponsor_commitments",
          evidence: {
            foundData: { id: "comm-123", tier: "GOLD", amount: 15000 },
            matchesExpected: true,
          },
        },
        executedAt: new Date().toISOString(),
      });

      const resumeRes = await coordinatorAgent.resumeWorkflowWithApproval("appr-123");
      expect(resumeRes.workflowId).toBe("wf-123");
      expect(resumeRes.executed).toBe(true);
      expect(resumeRes.verified).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Execution Agent Tests
  // ---------------------------------------------------------------------------
  describe("Execution Agent", () => {
    it("strictly rejects actions missing a valid human approval token", async () => {
      await expect(
        executionAgent.execute(
          {
            taskId: "task-1",
            actionType: "database_write",
            actionPayload: { status: "COMMITTED" },
            humanApprovalToken: "", // Missing token
          },
          context
        )
      ).rejects.toThrow(UnauthorizedError);
    });

    it("applies database write and reads back record when token is valid", async () => {
      vi.spyOn(prisma.sponsorCommitment, "update").mockResolvedValue({
        id: "comm-123",
        tier: "GOLD",
        amount: 15000 as any,
      } as any);

      vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue({
        id: "comm-123",
        tier: "GOLD",
        amount: 15000 as any,
      } as any);

      const result = await executionAgent.execute(
        {
          taskId: "comm-123",
          actionType: "database_write",
          actionPayload: {
            commitmentId: "comm-123",
            tier: "GOLD",
            amount: 15000,
          },
          humanApprovalToken: "valid-approval-token-xyz",
        },
        context
      );

      expect(result.agentName).toBe("execution");
      expect(result.status).toBe("completed");
      expect(result.output?.verificationPending).toBe(true);
      expect(result.output?.rawResponse.readBackConfirmed).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Verification Agent Tests
  // ---------------------------------------------------------------------------
  describe("Verification Agent", () => {
    it("confirms verified: true when database ground truth matches expected fields", async () => {
      vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue({
        id: "comm-123",
        sponsorId: "sp-1",
        tier: "GOLD",
        amount: 15000 as any,
        status: "AGREED",
        deliverables: "Keynote slot",
        sponsor: { company: "Acme Corp" },
        event: { id: "test-event-123" },
      } as any);

      vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
        id: "vr-1",
        status: "VERIFIED",
      } as any);

      const result = await verificationAgent.execute(
        {
          executionResult: {
            actionExecuted: "database_write",
            targetService: "sponsor_commitments",
            recordId: "comm-123",
            executionTimestamp: new Date().toISOString(),
            rawResponse: {},
            verificationPending: true,
          },
          expectedState: {
            tableOrService: "sponsor_commitments",
            recordId: "comm-123",
            expectedFields: {
              tier: "GOLD",
              amount: 15000,
              status: "AGREED",
            },
          },
        },
        context
      );

      expect(result.agentName).toBe("verification");
      expect(result.output?.verified).toBe(true);
      expect(result.output?.evidence.matchesExpected).toBe(true);
    });

    it("flags discrepancies and returns verified: false when database values do not match", async () => {
      vi.spyOn(prisma.sponsorCommitment, "findUnique").mockResolvedValue({
        id: "comm-123",
        sponsorId: "sp-1",
        tier: "SILVER", // Discrepancy! Expected GOLD
        amount: 5000 as any, // Discrepancy! Expected 15000
        status: "PROPOSED",
        deliverables: "None",
        sponsor: { company: "Acme Corp" },
        event: { id: "test-event-123" },
      } as any);

      vi.spyOn(prisma.verificationRecord, "create").mockResolvedValue({
        id: "vr-2",
        status: "FAILED",
      } as any);

      const result = await verificationAgent.execute(
        {
          executionResult: {
            actionExecuted: "database_write",
            targetService: "sponsor_commitments",
            recordId: "comm-123",
            executionTimestamp: new Date().toISOString(),
            rawResponse: {},
            verificationPending: true,
          },
          expectedState: {
            tableOrService: "sponsor_commitments",
            recordId: "comm-123",
            expectedFields: {
              tier: "GOLD",
              amount: 15000,
              status: "AGREED",
            },
          },
        },
        context
      );

      expect(result.agentName).toBe("verification");
      expect(result.output?.verified).toBe(false);
      expect(result.output?.evidence.matchesExpected).toBe(false);
      expect(result.output?.evidence.discrepancies).toHaveLength(3);
      expect(result.output?.recoverySuggestion).toBeDefined();
    });
  });
});
