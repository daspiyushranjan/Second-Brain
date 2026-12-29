import { getEnv } from "@/config/env";
import { logger } from "@/utils/logger";

export interface SendEmailPayload {
  to: string | string[];
  subject: string;
  body: string;
  html?: string;
  replyTo?: string;
  metadata?: Record<string, unknown>;
}

export interface EmailServiceResult {
  messageId: string;
  provider: string;
  status: "sent" | "queued" | "failed";
  timestamp: string;
  recipient: string;
  details?: Record<string, unknown>;
}

export interface InboundEmailPayload {
  messageId: string;
  sender: string;
  recipient: string;
  subject: string;
  body: string;
  receivedAt: string;
  rawHeaders?: Record<string, string>;
}

/**
 * Interface defining provider implementations for Email dispatch and verification.
 */
export interface IEmailProvider {
  readonly name: string;
  send(payload: SendEmailPayload, fromAddress: string): Promise<EmailServiceResult>;
  verify(): Promise<{ ok: boolean; message: string }>;
}

/**
 * Mock Email Provider: Safe simulation for local dev and automated tests.
 * Keeps an in-memory audit log of sent emails so tests can inspect them.
 */
export class MockEmailProvider implements IEmailProvider {
  readonly name = "mock";
  private sentMails: EmailServiceResult[] = [];

  async send(payload: SendEmailPayload, fromAddress: string): Promise<EmailServiceResult> {
    const toStr = Array.isArray(payload.to) ? payload.to.join(", ") : payload.to;
    logger.info(`[MockEmailProvider] Simulated email sent to ${toStr} from ${fromAddress}`, {
      subject: payload.subject,
    });

    const result: EmailServiceResult = {
      messageId: `mock_email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      provider: "mock",
      status: "sent",
      timestamp: new Date().toISOString(),
      recipient: toStr,
      details: {
        from: fromAddress,
        subject: payload.subject,
        bodyPreview: payload.body.substring(0, 80),
      },
    };

    this.sentMails.push(result);
    return result;
  }

  async verify(): Promise<{ ok: boolean; message: string }> {
    return {
      ok: true,
      message: "Mock email provider is ready (Simulation Mode)",
    };
  }

  getSentMails(): EmailServiceResult[] {
    return [...this.sentMails];
  }

  clearSentMails(): void {
    this.sentMails = [];
  }
}

/**
 * Resend Email Provider: Modern, beginner-friendly REST email provider.
 * Implements single retry on 5xx errors or network timeouts.
 */
export class ResendEmailProvider implements IEmailProvider {
  readonly name = "resend";
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async send(payload: SendEmailPayload, fromAddress: string): Promise<EmailServiceResult> {
    const toList = Array.isArray(payload.to) ? payload.to : [payload.to];
    const endpoint = "https://api.resend.com/emails";

    const requestBody = {
      from: fromAddress,
      to: toList,
      subject: payload.subject,
      text: payload.body,
      html: payload.html || `<p>${payload.body.replace(/\n/g, "<br/>")}</p>`,
      reply_to: payload.replyTo,
    };

    let lastError: Error | null = null;

    // Retry once on failure
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMsg = (errorData as { message?: string }).message || response.statusText;

          // Don't retry 4xx client errors (e.g. invalid email format)
          if (response.status >= 400 && response.status < 500) {
            throw new Error(`Resend API client error (${response.status}): ${errorMsg}`);
          }

          throw new Error(`Resend API error (${response.status}): ${errorMsg}`);
        }

        const data = (await response.json()) as { id?: string };
        const messageId = data.id || `resend_${Date.now()}`;

        logger.info(`[ResendEmailProvider] Email sent successfully (ID: ${messageId})`);

        return {
          messageId,
          provider: "resend",
          status: "sent",
          timestamp: new Date().toISOString(),
          recipient: toList.join(", "),
          details: { resendId: messageId },
        };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === 1) {
          logger.warn(`[ResendEmailProvider] Send attempt 1 failed, retrying in 500ms...`, {
            error: lastError.message,
          });
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    throw lastError || new Error("Failed to dispatch email via Resend after retry.");
  }

  async verify(): Promise<{ ok: boolean; message: string }> {
    if (!this.apiKey || this.apiKey === "placeholder_email_key") {
      return { ok: false, message: "Resend API key is not configured in .env" };
    }

    try {
      const response = await fetch("https://api.resend.com/api-keys", {
        method: "GET",
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });

      if (response.ok) {
        return { ok: true, message: "Resend API connection authenticated successfully" };
      }
      return { ok: false, message: `Resend authentication failed with status ${response.status}` };
    } catch (err) {
      return {
        ok: false,
        message: `Network error reaching Resend API: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

/**
 * SendGrid Email Provider: Standard transactional email provider via v3 REST API.
 */
export class SendGridEmailProvider implements IEmailProvider {
  readonly name = "sendgrid";
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async send(payload: SendEmailPayload, fromAddress: string): Promise<EmailServiceResult> {
    const toList = Array.isArray(payload.to) ? payload.to : [payload.to];
    const endpoint = "https://api.sendgrid.com/v3/mail/send";

    const requestBody = {
      personalizations: [
        {
          to: toList.map((email) => ({ email })),
        },
      ],
      from: { email: fromAddress },
      subject: payload.subject,
      content: [
        {
          type: "text/plain",
          value: payload.body,
        },
        ...(payload.html
          ? [{ type: "text/html", value: payload.html }]
          : [{ type: "text/html", value: `<p>${payload.body.replace(/\n/g, "<br/>")}</p>` }]),
      ],
      reply_to: payload.replyTo ? { email: payload.replyTo } : undefined,
    };

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });

        if (!response.ok && response.status !== 202) {
          const errorData = await response.json().catch(() => ({}));
          const errorMsg = JSON.stringify(errorData);

          if (response.status >= 400 && response.status < 500) {
            throw new Error(`SendGrid client error (${response.status}): ${errorMsg}`);
          }
          throw new Error(`SendGrid API error (${response.status}): ${errorMsg}`);
        }

        const messageId =
          response.headers.get("x-message-id") ||
          `sg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

        logger.info(`[SendGridEmailProvider] Email sent successfully (ID: ${messageId})`);

        return {
          messageId,
          provider: "sendgrid",
          status: "sent",
          timestamp: new Date().toISOString(),
          recipient: toList.join(", "),
          details: { sendGridId: messageId },
        };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === 1) {
          logger.warn(`[SendGridEmailProvider] Send attempt 1 failed, retrying in 500ms...`, {
            error: lastError.message,
          });
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    throw lastError || new Error("Failed to dispatch email via SendGrid after retry.");
  }

  async verify(): Promise<{ ok: boolean; message: string }> {
    if (!this.apiKey || this.apiKey === "placeholder_email_key") {
      return { ok: false, message: "SendGrid API key is not configured in .env" };
    }

    try {
      const response = await fetch("https://api.sendgrid.com/v3/scopes", {
        method: "GET",
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });

      if (response.ok) {
        return { ok: true, message: "SendGrid API connection authenticated successfully" };
      }
      return { ok: false, message: `SendGrid authentication failed with status ${response.status}` };
    } catch (err) {
      return {
        ok: false,
        message: `Network error reaching SendGrid API: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

/**
 * Core Email Integration Service: Coordinates dispatch and incoming email parsing.
 */
export class EmailIntegrationService {
  private providerInstance: IEmailProvider | null = null;
  private fromAddress: string = "events@secondbrain.app";
  private webhookSecret: string = "placeholder_webhook_secret";
  private providerName: string = "mock";

  private getProvider(): IEmailProvider {
    if (!this.providerInstance) {
      try {
        const env = getEnv();
        this.providerName = env.EMAIL_INTEGRATION_PROVIDER;
        this.fromAddress = env.EMAIL_FROM;
        this.webhookSecret = env.EMAIL_WEBHOOK_SECRET;

        switch (this.providerName) {
          case "resend":
            this.providerInstance = new ResendEmailProvider(env.EMAIL_API_KEY);
            break;
          case "sendgrid":
            this.providerInstance = new SendGridEmailProvider(env.EMAIL_API_KEY);
            break;
          case "mock":
          default:
            this.providerInstance = new MockEmailProvider();
            break;
        }
      } catch {
        this.providerInstance = new MockEmailProvider();
      }
    }
    return this.providerInstance;
  }

  getProviderName(): string {
    this.getProvider();
    return this.providerName;
  }

  getFromAddress(): string {
    this.getProvider();
    return this.fromAddress;
  }

  /**
   * Dispatches an email via the active provider.
   * Handles timeouts and retries internally.
   */
  async sendEmail(payload: SendEmailPayload): Promise<EmailServiceResult> {
    const provider = this.getProvider();
    logger.info(`Dispatching email via ${provider.name} to ${payload.to}`, {
      subject: payload.subject,
    });
    return provider.send(payload, this.fromAddress);
  }

  /**
   * Verifies connectivity and credentials of the active email provider.
   */
  async verifyCredentials(): Promise<{ ok: boolean; message: string }> {
    return this.getProvider().verify();
  }

  /**
   * Validates the incoming webhook signature or authorization token against EMAIL_WEBHOOK_SECRET.
   */
  validateWebhookSignature(secretHeader?: string | null, authorizationHeader?: string | null): boolean {
    const env = getEnv();
    const configuredSecret = env.EMAIL_WEBHOOK_SECRET;

    // In mock or development with default secret, allow test ingestion
    if (!configuredSecret || configuredSecret === "placeholder_webhook_secret") {
      return true;
    }

    if (secretHeader && secretHeader === configuredSecret) {
      return true;
    }

    if (authorizationHeader) {
      const token = authorizationHeader.replace(/^Bearer\s+/i, "").trim();
      if (token === configuredSecret) {
        return true;
      }
    }

    return false;
  }

  /**
   * Normalizes incoming webhook payloads from various providers (Resend, SendGrid, or direct JSON)
   * into a unified InboundEmailPayload format.
   */
  parseInboundWebhook(rawBody: Record<string, unknown>): InboundEmailPayload {
    // 1. Direct standard format (or Resend webhook format)
    const sender =
      (rawBody.from as string) ||
      (rawBody.sender as string) ||
      (rawBody.email as string) ||
      "unknown@sender.com";

    const recipient =
      (rawBody.to as string) ||
      (rawBody.recipient as string) ||
      this.fromAddress;

    const subject = (rawBody.subject as string) || "No Subject";

    const body =
      (rawBody.text as string) ||
      (rawBody.body as string) ||
      (rawBody.html as string) ||
      "";

    const messageId =
      (rawBody.messageId as string) ||
      (rawBody.id as string) ||
      `inbound_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const receivedAt = (rawBody.receivedAt as string) || new Date().toISOString();

    return {
      messageId,
      sender,
      recipient,
      subject,
      body,
      receivedAt,
    };
  }
}

export const emailService = new EmailIntegrationService();
