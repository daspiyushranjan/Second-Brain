import { describe, it, expect, vi } from "vitest";
import { GET as getDashboard, POST as postDashboard } from "../src/app/api/dashboard/route";
import { GET as getEventById, DELETE as deleteEventById } from "../src/app/api/dashboard/[id]/route";
import { GET as getAgents } from "../src/app/api/agents/route";
import { GET as getInbox, POST as postInbox } from "../src/app/api/inbox/route";
import { PATCH as patchInboxItem } from "../src/app/api/inbox/[id]/route";
import { GET as getKnowledge, POST as postKnowledge } from "../src/app/api/knowledge/route";
import { POST as postKnowledgeSearch } from "../src/app/api/knowledge/search/route";
import { GET as getPlanning, POST as postPlanning } from "../src/app/api/planning/route";
import { GET as getSponsors, POST as postSponsors } from "../src/app/api/sponsors/route";
import { GET as getSponsorById, DELETE as deleteSponsorById } from "../src/app/api/sponsors/[id]/route";
import { POST as postCommitment } from "../src/app/api/sponsors/commitments/route";
import { GET as getActivity } from "../src/app/api/activity/route";
import { GET as getVerification, POST as postVerification } from "../src/app/api/activity/verification/route";
import { POST as postApprovalDecide } from "../src/app/api/approvals/[id]/decide/route";
import { POST as postEmailWebhook } from "../src/app/api/webhooks/email/route";
import { GET as getIntegrations } from "../src/app/api/integrations/route";
import { GET as getSettings, POST as postSettings } from "../src/app/api/settings/route";
import { prisma } from "../src/db/prisma";
import { coordinatorAgent } from "../src/agents/coordinator";
import { knowledgeAgent } from "../src/agents/knowledge";
import { emailService } from "../src/services/email";
import { NextRequest } from "next/server";

function createMockRequest(body?: unknown, method = "POST", url = "http://localhost:3000/api") {
  const init: Record<string, unknown> = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (method !== "GET" && method !== "HEAD" && body !== undefined) {
    init.body = JSON.stringify(body);
  }
  return new NextRequest(new URL(url), init as any);
}

describe("API Routes CRUD & Validation Suite", () => {
  describe("Dashboard & Events API", () => {
    it("/api/dashboard GET returns structured metrics and recent events", async () => {
      vi.spyOn(prisma.event, "count").mockResolvedValue(1);
      vi.spyOn(prisma.task, "count").mockResolvedValue(0);
      vi.spyOn(prisma.sponsor, "count").mockResolvedValue(0);
      vi.spyOn(prisma.communication, "count").mockResolvedValue(0);
      vi.spyOn(prisma.workflow, "count").mockResolvedValue(0);
      vi.spyOn(prisma.approval, "count").mockResolvedValue(0);
      vi.spyOn(prisma.event, "findMany").mockResolvedValue([
        {
          id: "event-1",
          name: "Test Summit",
          slug: "test-summit",
          status: "PLANNING",
          startDate: null,
          endDate: null,
          location: "Virtual",
          description: "Test event",
          createdAt: new Date(),
          updatedAt: new Date(),
          _count: { sponsors: 0, tasks: 0, communications: 0, documents: 0 },
        } as any,
      ]);

      const res = await getDashboard();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.metrics.totalEvents).toBe(1);
    });

    it("/api/dashboard POST creates event and records activity", async () => {
      const mockEvent = {
        id: "evt-new-1",
        name: "AI Hackathon",
        slug: "ai-hackathon",
        description: "Annual hackathon",
        location: "SF",
        status: "PLANNING",
        startDate: null,
        endDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          event: { create: vi.fn().mockResolvedValue(mockEvent) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        name: "AI Hackathon",
        slug: "ai-hackathon",
        location: "SF",
      });

      const res = await postDashboard(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.name).toBe("AI Hackathon");
    });

    it("/api/dashboard POST fails when slug is invalid", async () => {
      const req = createMockRequest({
        name: "Invalid Event",
        slug: "Invalid Slug With Spaces!",
      });

      const res = await postDashboard(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("/api/dashboard/[id] GET returns 404 for non-existent event", async () => {
      vi.spyOn(prisma.event, "findUnique").mockResolvedValue(null);

      const req = createMockRequest({}, "GET");
      const res = await getEventById(req, { params: Promise.resolve({ id: "missing-id" }) });
      const json = await res.json();

      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("NOT_FOUND");
    });
  });

  describe("Communications Inbox API", () => {
    it("/api/inbox POST ingests message and logs activity", async () => {
      const mockComm = {
        id: "comm-1",
        sender: "sponsor@tech.co",
        recipient: "events@secondbrain.app",
        subject: "Gold Sponsor inquiry",
        body: "We want to sponsor the hackathon.",
        channel: "EMAIL",
        direction: "INBOUND",
        status: "RECEIVED",
      };

      vi.spyOn(coordinatorAgent, "execute").mockResolvedValue({
        agentName: "coordinator",
        status: "waiting_approval",
        output: {
          workflowId: "wf-1",
          orchestrationSummary: "Done",
          delegatedSteps: [],
          overallStatus: "waiting_human_approval",
        },
        executedAt: new Date().toISOString(),
      });

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          event: { findFirst: vi.fn().mockResolvedValue({ id: "evt-1" }) },
          sponsor: { findFirst: vi.fn().mockResolvedValue(null) },
          communication: { create: vi.fn().mockResolvedValue(mockComm) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        sender: "sponsor@tech.co",
        body: "We want to sponsor the hackathon.",
        subject: "Gold Sponsor inquiry",
      });

      const res = await postInbox(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.sender).toBe("sponsor@tech.co");
    });

    it("/api/inbox/[id] PATCH records human approval decision", async () => {
      const existingComm = {
        id: "comm-1",
        sender: "sponsor@tech.co",
        subject: "Gold Sponsor inquiry",
        eventId: "evt-1",
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          communication: {
            findUnique: vi.fn().mockResolvedValue(existingComm),
            update: vi.fn().mockResolvedValue({ ...existingComm, status: "REPLIED" }),
          },
          approval: { create: vi.fn().mockResolvedValue({}) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        status: "REPLIED",
        approvalDecision: "APPROVED",
        decisionReason: "Signed off by organizer",
      }, "PATCH");

      const res = await patchInboxItem(req, { params: Promise.resolve({ id: "comm-1" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("REPLIED");
    });
  });

  describe("Knowledge Base API", () => {
    it("/api/knowledge POST creates document with UPLOADED status", async () => {
      const mockDoc = {
        id: "doc-1",
        title: "Venue Spec",
        fileType: "markdown",
        status: "UPLOADED",
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          event: { findFirst: vi.fn().mockResolvedValue({ id: "evt-1" }) },
          document: { create: vi.fn().mockResolvedValue(mockDoc) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        title: "Venue Spec",
        rawText: "Detailed layout specifications for the conference hall.",
      });

      const res = await postKnowledge(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("UPLOADED");
    });

    it("/api/knowledge POST fails when content is too short", async () => {
      const req = createMockRequest({
        title: "Short",
        rawText: "tiny",
      });

      const res = await postKnowledge(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });
  });

  describe("Planning & Tasks API", () => {
    it("/api/planning POST creates task linked to event", async () => {
      const mockTask = {
        id: "task-1",
        title: "Coordinate stage lighting",
        priority: "HIGH",
        status: "TODO",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          task: { create: vi.fn().mockResolvedValue(mockTask) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        title: "Coordinate stage lighting",
        priority: "HIGH",
        status: "TODO",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
      });

      const res = await postPlanning(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.title).toBe("Coordinate stage lighting");
    });
  });

  describe("Sponsors & Commitments API", () => {
    it("/api/sponsors POST registers sponsor and logs activity", async () => {
      const mockSponsor = {
        id: "sp-1",
        name: "Jane Doe",
        company: "Acme Corp",
        status: "PROSPECT",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          sponsor: { create: vi.fn().mockResolvedValue(mockSponsor) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        name: "Jane Doe",
        company: "Acme Corp",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
      });

      const res = await postSponsors(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.company).toBe("Acme Corp");
    });

    it("/api/sponsors/commitments POST creates a sponsor commitment contract and logs activity", async () => {
      const mockCommitment = {
        id: "comm-1",
        sponsorId: "4e25a2df-6ad7-48f5-93ec-e82245bca789",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
        tier: "GOLD",
        amount: 15000,
        currency: "USD",
        deliverables: "Keynote presentation and booth",
        status: "AGREED",
        createdAt: new Date(),
        sponsor: { id: "4e25a2df-6ad7-48f5-93ec-e82245bca789", name: "Jane Doe", company: "Acme Corp" },
        event: { id: "4e25a2df-6ad7-48f5-93ec-e82245bca123", name: "AI Summit" },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          sponsorCommitment: { create: vi.fn().mockResolvedValue(mockCommitment) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        sponsorId: "4e25a2df-6ad7-48f5-93ec-e82245bca789",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
        tier: "GOLD",
        amount: 15000,
        currency: "USD",
        deliverables: "Keynote presentation and booth",
        status: "AGREED",
      });

      const res = await postCommitment(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.tier).toBe("GOLD");
      expect(json.data.amount).toBe(15000);
    });
  });

  describe("Integrations & Settings API", () => {
    it("/api/settings POST persists parameter and logs activity", async () => {
      const mockSetting = {
        id: "set-1",
        key: "autoTriageInbound",
        value: "true",
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          setting: { upsert: vi.fn().mockResolvedValue(mockSetting) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        key: "autoTriageInbound",
        value: "true",
      });

      const res = await postSettings(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.key).toBe("autoTriageInbound");
    });

    it("/api/integrations GET verifies database and reports real statuses", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ healthy: 1 }] as any);
      vi.spyOn(prisma.integration, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.integration, "findUnique").mockResolvedValue(null);

      const res = await getIntegrations();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.configuredServices).toBeDefined();

      const dbService = json.data.configuredServices.find((s: any) => s.id === "database");
      expect(dbService).toBeDefined();
      expect(dbService.status).toBe("connected");
    });
  });

  describe("Activity & Verification API", () => {
    it("/api/activity/verification GET returns list of records", async () => {
      vi.spyOn(prisma.verificationRecord, "findMany").mockResolvedValue([
        {
          id: "vr-1",
          actionType: "database_write",
          targetService: "sponsor_commitments",
          recordId: "comm-123",
          status: "VERIFIED",
          evidence: { verified: true },
          discrepancy: null,
          recoverySuggestion: null,
          verifiedAt: new Date(),
          createdAt: new Date(),
          agentRunId: null,
        } as any,
      ]);

      const res = await getVerification();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(Array.isArray(json.data)).toBe(true);
      expect(json.data[0].status).toBe("VERIFIED");
    });

    it("/api/activity/verification POST validates and persists record", async () => {
      const mockRecord = {
        id: "vr-new",
        actionType: "email_send",
        targetService: "email",
        recordId: "msg-123",
        status: "VERIFIED",
        evidence: { delivered: true },
        discrepancy: null,
        recoverySuggestion: null,
        verifiedAt: new Date(),
        createdAt: new Date(),
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          verificationRecord: { create: vi.fn().mockResolvedValue(mockRecord) },
          activityLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return callback(tx);
      });

      const req = createMockRequest({
        actionType: "email_send",
        targetService: "email",
        recordId: "msg-123",
        status: "VERIFIED",
        evidence: { delivered: true },
      });

      const res = await postVerification(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.recordId).toBe("msg-123");
    });

    it("/api/activity/verification POST returns 400 on validation failure", async () => {
      const req = createMockRequest({
        actionType: "e", // too short (< 2)
      });

      const res = await postVerification(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });
  });

  describe("Approvals API", () => {
    it("/api/approvals/[id]/decide POST returns 404 for missing approval", async () => {
      vi.spyOn(prisma.approval, "findUnique").mockResolvedValue(null);

      const req = createMockRequest({ decision: "APPROVED" });
      const res = await postApprovalDecide(req, { params: Promise.resolve({ id: "missing-appr" }) });
      const json = await res.json();

      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
    });

    it("/api/approvals/[id]/decide POST rejects workflow when REJECTED", async () => {
      const mockApproval = {
        id: "appr-1",
        workflowId: "wf-1",
        actionType: "email_send",
        status: "PENDING",
        workflow: { eventId: "evt-1" },
      };

      vi.spyOn(prisma.approval, "findUnique").mockResolvedValue(mockApproval as any);
      vi.spyOn(prisma.approval, "update").mockResolvedValue({ ...mockApproval, status: "REJECTED" } as any);
      vi.spyOn(prisma.workflow, "update").mockResolvedValue({ id: "wf-1", status: "FAILED" } as any);
      vi.spyOn(prisma.activityLog, "create").mockResolvedValue({} as any);

      const req = createMockRequest({ decision: "REJECTED", reason: "Do not send this yet" });
      const res = await postApprovalDecide(req, { params: Promise.resolve({ id: "appr-1" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.approval.status).toBe("REJECTED");
      expect(json.data.executed).toBe(false);
    });

    it("/api/approvals/[id]/decide POST executes and verifies when APPROVED", async () => {
      const mockApproval = {
        id: "appr-2",
        workflowId: "wf-2",
        actionType: "sponsor_commitment_update",
        status: "PENDING",
        workflow: { eventId: "evt-1" },
      };

      vi.spyOn(prisma.approval, "findUnique").mockResolvedValue(mockApproval as any);
      vi.spyOn(prisma.approval, "update").mockResolvedValue({ ...mockApproval, status: "APPROVED" } as any);
      vi.spyOn(prisma.activityLog, "create").mockResolvedValue({} as any);
      vi.spyOn(coordinatorAgent, "resumeWorkflowWithApproval").mockResolvedValue({
        executed: true,
        verified: true,
        verificationEvidence: { verified: true, recordId: "comm-123" },
      } as any);

      const req = createMockRequest({ decision: "APPROVED", reason: "Approved by organizer" });
      const res = await postApprovalDecide(req, { params: Promise.resolve({ id: "appr-2" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.approval.status).toBe("APPROVED");
      expect(json.data.executed).toBe(true);
      expect(json.data.verified).toBe(true);
    });
  });

  describe("Knowledge Search API", () => {
    it("/api/knowledge/search POST fails when query is empty", async () => {
      const req = createMockRequest({ query: "" });
      const res = await postKnowledgeSearch(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("/api/knowledge/search POST invokes Knowledge Agent and returns synthesized answer", async () => {
      vi.spyOn(knowledgeAgent, "execute").mockResolvedValue({
        agentName: "knowledge",
        status: "completed",
        output: {
          synthesizedAnswer: "The WiFi password is EventPass2026.",
          confidenceScore: 0.95,
          relevantChunks: [
            {
              documentId: "doc-1",
              title: "Venue Guide",
              content: "Guest WiFi is EventPass2026.",
              score: 0.95,
            },
          ],
        },
        executedAt: new Date().toISOString(),
      });

      const req = createMockRequest({ query: "What is the WiFi password?" });
      const res = await postKnowledgeSearch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.answer).toBe("The WiFi password is EventPass2026.");
      expect(json.data.relevantChunks).toHaveLength(1);
    });
  });

  describe("Sponsors By ID API", () => {
    it("/api/sponsors/[id] GET returns 404 for missing sponsor", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue(null);

      const req = createMockRequest({}, "GET");
      const res = await getSponsorById(req, { params: Promise.resolve({ id: "non-existent" }) });
      const json = await res.json();

      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
    });

    it("/api/sponsors/[id] GET returns sponsor and history when found", async () => {
      vi.spyOn(prisma.sponsor, "findUnique").mockResolvedValue({
        id: "sp-100",
        name: "Alice",
        company: "Apex Tech",
        status: "CONFIRMED",
        commitments: [],
        communications: [],
      } as any);
      vi.spyOn(prisma.activityLog, "findMany").mockResolvedValue([]);

      const req = createMockRequest({}, "GET");
      const res = await getSponsorById(req, { params: Promise.resolve({ id: "sp-100" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.sponsor.company).toBe("Apex Tech");
    });
  });

  describe("Webhooks API", () => {
    it("/api/webhooks/email POST rejects requests without valid secret", async () => {
      vi.spyOn(emailService, "validateWebhookSignature").mockReturnValue(false);

      const req = new NextRequest(new URL("http://localhost:3000/api/webhooks/email"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: "test@example.com", text: "Hello" }),
      });

      const res = await postEmailWebhook(req);
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("UNAUTHORIZED_WEBHOOK");
    });
  });
});
