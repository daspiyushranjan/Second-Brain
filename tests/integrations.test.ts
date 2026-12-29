import dotenv from "dotenv";
dotenv.config();

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  EmailIntegrationService,
  MockEmailProvider,
  ResendEmailProvider,
  SendGridEmailProvider,
} from "@/services/email";
import {
  CalendarIntegrationService,
  MockCalendarProvider,
  GoogleCalendarProvider,
  calendarService,
} from "@/services/calendar";
import { executionAgent } from "@/agents/execution";
import { verificationAgent } from "@/agents/verification";
import { prisma } from "@/db/prisma";

// Mock prisma and logger
vi.mock("@/db/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ healthy: 1 }]),
    integration: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    communication: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    task: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    sponsorCommitment: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    verificationRecord: {
      create: vi.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({ id: "vr-mock-123", ...data })
      ),
    },
    activityLog: {
      create: vi.fn().mockResolvedValue({ id: "act-123" }),
    },
    agentRun: {
      create: vi.fn().mockResolvedValue({ id: "run-123" }),
    },
    event: {
      findFirst: vi.fn().mockResolvedValue({ id: "evt-test-123" }),
    },
    sponsor: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock("@/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe("Loop 5: Real External Integrations (Email & Calendar)", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  // ===========================================================================
  // 1. Email Integration Service & Providers
  // ===========================================================================
  describe("Email Integration Service & Providers", () => {
    it("MockEmailProvider simulates email dispatch and maintains in-memory log", async () => {
      const mockProvider = new MockEmailProvider();
      const res = await mockProvider.send(
        {
          to: "sponsor@acme.com",
          subject: "Sponsorship Confirmation",
          body: "Thank you for partnering with Summit 2026.",
        },
        "events@secondbrain.app"
      );

      expect(res.status).toBe("sent");
      expect(res.provider).toBe("mock");
      expect(res.messageId).toContain("mock_email_");
      expect(mockProvider.getSentMails()).toHaveLength(1);

      const verification = await mockProvider.verify();
      expect(verification.ok).toBe(true);
    });

    it("ResendEmailProvider dispatches email via Resend API", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: "resend_msg_abc123" }),
      });

      const resendProvider = new ResendEmailProvider("re_test_key_12345");
      const res = await resendProvider.send(
        {
          to: "speaker@summit.com",
          subject: "Stage Time Confirmed",
          body: "Your keynote is scheduled for 10:00 AM.",
        },
        "events@secondbrain.app"
      );

      expect(res.status).toBe("sent");
      expect(res.provider).toBe("resend");
      expect(res.messageId).toBe("resend_msg_abc123");
      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.resend.com/emails",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer re_test_key_12345",
          }),
        })
      );
    });

    it("ResendEmailProvider retries once on 500 server error and succeeds on attempt 2", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: "Internal Server Error",
          json: async () => ({ message: "Temporary upstream blip" }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: "resend_retry_success" }),
        });

      const resendProvider = new ResendEmailProvider("re_test_key_retry");
      const res = await resendProvider.send(
        {
          to: "attendee@summit.com",
          subject: "Ticket Confirmation",
          body: "Your ticket has been confirmed.",
        },
        "events@secondbrain.app"
      );

      expect(res.status).toBe("sent");
      expect(res.messageId).toBe("resend_retry_success");
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it("SendGridEmailProvider dispatches email via SendGrid v3 API", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 202,
        headers: new Headers({ "x-message-id": "sg_msg_98765" }),
        json: async () => ({}),
      });

      const sgProvider = new SendGridEmailProvider("SG.test_key_valid");
      const res = await sgProvider.send(
        {
          to: "vip@summit.com",
          subject: "VIP Pass",
          body: "Your VIP lanyard is available at registration.",
        },
        "events@secondbrain.app"
      );

      expect(res.status).toBe("sent");
      expect(res.provider).toBe("sendgrid");
      expect(res.messageId).toBe("sg_msg_98765");
    });

    it("validates webhook signature against EMAIL_WEBHOOK_SECRET", () => {
      const emailService = new EmailIntegrationService();
      // Accepts secret matching either x-webhook-secret or Bearer token
      expect(emailService.validateWebhookSignature("placeholder_webhook_secret", null)).toBe(true);
    });

    it("parses inbound email webhook payloads into normalized format", () => {
      const emailService = new EmailIntegrationService();
      const normalized = emailService.parseInboundWebhook({
        from: "partner@innovate.org",
        subject: "Booth Space Inquiry",
        text: "We want to confirm our 20x20 booth location.",
        id: "inbound_msg_456",
      });

      expect(normalized.sender).toBe("partner@innovate.org");
      expect(normalized.subject).toBe("Booth Space Inquiry");
      expect(normalized.body).toContain("20x20 booth location");
      expect(normalized.messageId).toBe("inbound_msg_456");
    });
  });

  // ===========================================================================
  // 2. Calendar Integration Service & Providers
  // ===========================================================================
  describe("Calendar Integration Service & Providers", () => {
    it("MockCalendarProvider creates, reads, and deletes calendar events", async () => {
      const mockCalendar = new MockCalendarProvider();
      const startTime = "2026-11-25T14:00:00.000Z";
      const endTime = "2026-11-25T15:00:00.000Z";

      const created = await mockCalendar.createEvent({
        title: "Sponsor Kickoff Meeting",
        description: "Align on deliverables and branding guidelines",
        startTime,
        endTime,
        attendees: ["sponsor@acme.com", "lead@secondbrain.app"],
        location: "Virtual Meeting Room A",
      });

      expect(created.eventId).toContain("mock_cal_");
      expect(created.title).toBe("Sponsor Kickoff Meeting");
      expect(created.status).toBe("confirmed");

      // Independent read-back
      const retrieved = await mockCalendar.getEvent(created.eventId);
      expect(retrieved).not.toBeNull();
      expect(retrieved?.title).toBe("Sponsor Kickoff Meeting");
      expect(retrieved?.attendees).toHaveLength(2);

      // Deletion
      const deleted = await mockCalendar.deleteEvent(created.eventId);
      expect(deleted).toBe(true);
      expect(await mockCalendar.getEvent(created.eventId)).toBeNull();
    });

    it("GoogleCalendarProvider generates valid OAuth authorization URL", () => {
      const google = new GoogleCalendarProvider(
        "test-client-id.apps.googleusercontent.com",
        "test-client-secret",
        "http://localhost:3000/api/integrations/calendar/callback"
      );

      const authUrl = google.getAuthUrl("test-state-123");
      expect(authUrl).toContain("https://accounts.google.com/o/oauth2/v2/auth");
      expect(authUrl).toContain("client_id=test-client-id.apps.googleusercontent.com");
      expect(authUrl).toContain("redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fintegrations%2Fcalendar%2Fcallback");
      expect(authUrl).toContain("scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcalendar.events");
      expect(authUrl).toContain("state=test-state-123");
    });

    it("GoogleCalendarProvider exchanges code for OAuth tokens", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "ya29.test_access_token",
            refresh_token: "1//test_refresh_token",
            expires_in: 3600,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ email: "organizer@secondbrain.app" }),
        });

      const google = new GoogleCalendarProvider(
        "test-client-id",
        "test-client-secret",
        "http://localhost:3000/callback"
      );

      const tokens = await google.exchangeCodeForTokens("valid_auth_code_123");
      expect(tokens.accessToken).toBe("ya29.test_access_token");
      expect(tokens.refreshToken).toBe("1//test_refresh_token");
      expect(tokens.email).toBe("organizer@secondbrain.app");
    });

    it("GoogleCalendarProvider creates event via Google Calendar API", async () => {
      vi.spyOn(prisma.integration, "findUnique").mockResolvedValue({
        id: "int-1",
        provider: "google_calendar",
        isConnected: true,
        config: {
          accessToken: "ya29.valid_token",
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
      } as any);

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: "gcal_event_777",
          status: "confirmed",
          summary: "Keynote Rehearsal",
          htmlLink: "https://calendar.google.com/calendar/event?eid=gcal_event_777",
          start: { dateTime: "2026-11-26T10:00:00Z" },
          end: { dateTime: "2026-11-26T11:00:00Z" },
        }),
      });

      const google = new GoogleCalendarProvider("id", "secret", "uri");
      const event = await google.createEvent({
        title: "Keynote Rehearsal",
        startTime: "2026-11-26T10:00:00Z",
        endTime: "2026-11-26T11:00:00Z",
      });

      expect(event.eventId).toBe("gcal_event_777");
      expect(event.provider).toBe("google");
      expect(event.title).toBe("Keynote Rehearsal");
    });
  });

  // ===========================================================================
  // 3. Execution Agent Integration Actions (Human Approval Gated)
  // ===========================================================================
  describe("Execution Agent Integration Actions (Approval Gated)", () => {
    const context = {
      eventId: "evt-test-123",
      timestamp: new Date().toISOString(),
    };

    it("rejects email_send when human approval token is missing", async () => {
      await expect(
        executionAgent.execute(
          {
            taskId: "task-mail-1",
            actionType: "email_send",
            actionPayload: {
              to: "sponsor@acme.com",
              subject: "Unauthorized Email",
              body: "This should fail",
            },
            humanApprovalToken: "", // Missing token
          },
          context
        )
      ).rejects.toThrow(/Human approval token is strictly required/);
    });

    it("rejects calendar_event_create when human approval token is missing", async () => {
      await expect(
        executionAgent.execute(
          {
            taskId: "task-cal-1",
            actionType: "calendar_event_create",
            actionPayload: {
              title: "Unauthorized Event",
              startTime: new Date().toISOString(),
            },
            humanApprovalToken: "   ", // Whitespace only
          },
          context
        )
      ).rejects.toThrow(/Human approval token is strictly required/);
    });

    it("dispatches approved email and updates communication record status", async () => {
      const commUpdateSpy = vi.spyOn(prisma.communication, "update").mockResolvedValue({
        id: "comm-123",
        responseStatus: "SENT",
      } as any);

      const result = await executionAgent.execute(
        {
          taskId: "task-email-approved",
          actionType: "email_send",
          actionPayload: {
            to: "sponsor@acme.com",
            subject: "Approved Sponsorship Terms",
            body: "Your Gold Tier sponsorship package is confirmed.",
            communicationId: "comm-123",
          },
          humanApprovalToken: "token-approved-human-123",
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(result.output?.targetService).toBe("email");
      expect(result.output?.recordId).toBeDefined();
      expect(commUpdateSpy).toHaveBeenCalledWith({
        where: { id: "comm-123" },
        data: expect.objectContaining({
          status: "REPLIED",
          extractedData: expect.objectContaining({
            suggestedReply: expect.stringContaining("Gold Tier"),
          }),
        }),
      });
    });

    it("creates approved calendar event and links calendar ID to task", async () => {
      vi.spyOn(prisma.task, "findUnique").mockResolvedValue({
        id: "task-999",
        title: "Setup Sponsor Booth",
        description: "Initial task description",
      } as any);

      const taskUpdateSpy = vi.spyOn(prisma.task, "update").mockResolvedValue({
        id: "task-999",
        title: "Setup Sponsor Booth",
        description: "Initial task description\n[Calendar Event: mock_cal_123]",
      } as any);

      const result = await executionAgent.execute(
        {
          taskId: "task-cal-approved",
          actionType: "calendar_event_create",
          actionPayload: {
            title: "Setup Sponsor Booth",
            description: "Onsite booth buildout",
            startTime: "2026-11-27T09:00:00Z",
            endTime: "2026-11-27T11:00:00Z",
            taskId: "task-999",
          },
          humanApprovalToken: "token-approved-human-cal",
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(result.output?.targetService).toBe("calendar");
      expect(taskUpdateSpy).toHaveBeenCalledWith({
        where: { id: "task-999" },
        data: {
          description: expect.stringContaining("[Calendar Event:"),
        },
      });
    });
  });

  // ===========================================================================
  // 4. Verification Agent Independent Ground Truth Checks
  // ===========================================================================
  describe("Verification Agent Independent Verification of External Integrations", () => {
    const context = {
      eventId: "evt-test-123",
      timestamp: new Date().toISOString(),
    };

    it("verifies dispatched email ground truth with associated communication record", async () => {
      vi.spyOn(prisma.communication, "findUnique").mockResolvedValue({
        id: "comm-888",
        status: "REPLIED",
      } as any);

      const result = await verificationAgent.execute(
        {
          executionResult: {
            actionExecuted: "email_send",
            targetService: "email",
            recordId: "msg_abc_999",
            executionTimestamp: new Date().toISOString(),
            rawResponse: {
              emailResult: {
                messageId: "msg_abc_999",
                status: "sent",
                recipient: "sponsor@acme.com",
              },
            },
            verificationPending: true,
          },
          expectedState: {
            tableOrService: "email",
            recordId: "msg_abc_999",
            expectedFields: {
              status: "sent",
              communicationId: "comm-888",
            },
          },
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(result.output?.verified).toBe(true);
      expect(result.output?.evidence.matchesExpected).toBe(true);
    });

    it("verifies calendar event ground truth from active calendar provider", async () => {
      // First create an event using the shared calendarService
      const mockEvent = await calendarService.createEvent({
        title: "VIP Networking Dinner",
        startTime: "2026-11-28T19:00:00Z",
        endTime: "2026-11-28T21:00:00Z",
      });

      const result = await verificationAgent.execute(
        {
          executionResult: {
            actionExecuted: "calendar_event_create",
            targetService: "calendar",
            recordId: mockEvent.eventId,
            executionTimestamp: new Date().toISOString(),
            rawResponse: { calendarResult: mockEvent },
            verificationPending: true,
          },
          expectedState: {
            tableOrService: "calendar",
            recordId: mockEvent.eventId,
            expectedFields: {
              title: "VIP Networking Dinner",
              status: "confirmed",
            },
          },
        },
        context
      );

      expect(result.status).toBe("completed");
      expect(result.output?.verified).toBe(true);
      expect(result.output?.evidence.foundData?.title).toBe("VIP Networking Dinner");
    });

    it("flags discrepancy when calendar event cannot be found on calendar provider", async () => {
      const result = await verificationAgent.execute(
        {
          executionResult: {
            actionExecuted: "calendar_event_create",
            targetService: "calendar",
            recordId: "nonexistent_calendar_event_id",
            executionTimestamp: new Date().toISOString(),
            rawResponse: {},
            verificationPending: true,
          },
          expectedState: {
            tableOrService: "calendar",
            recordId: "nonexistent_calendar_event_id",
            expectedFields: {
              title: "Ghost Event",
            },
          },
        },
        context
      );

      expect(result.status).toBe("failed");
      expect(result.output?.verified).toBe(false);
      expect(result.output?.evidence.discrepancies).toBeDefined();
      expect(result.output?.evidence.discrepancies?.[0]).toContain("was not found on active calendar provider");
    });
  });
});
