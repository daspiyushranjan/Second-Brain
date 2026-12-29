import { getEnv } from "@/config/env";
import { prisma } from "@/db/prisma";
import { logger } from "@/utils/logger";

export interface CalendarEventPayload {
  title: string;
  description?: string;
  startTime: string; // ISO 8601 string or date string
  endTime: string;   // ISO 8601 string or date string
  attendees?: string[];
  location?: string;
}

export interface CalendarEventResult {
  eventId: string;
  provider: string;
  status: "confirmed" | "tentative" | "cancelled";
  htmlLink?: string;
  title: string;
  startTime: string;
  endTime: string;
  attendees?: string[];
  location?: string;
}

export interface ICalendarProvider {
  readonly name: string;
  createEvent(payload: CalendarEventPayload): Promise<CalendarEventResult>;
  getEvent(eventId: string): Promise<CalendarEventResult | null>;
  deleteEvent(eventId: string): Promise<boolean>;
  verify(): Promise<{ ok: boolean; message: string; connectedEmail?: string }>;
}

/**
 * Mock Calendar Provider: In-memory calendar simulation for tests and local development.
 * Allows independent verification reads by the Verification Agent.
 */
export class MockCalendarProvider implements ICalendarProvider {
  readonly name = "mock";
  private events: Map<string, CalendarEventResult> = new Map();

  async createEvent(payload: CalendarEventPayload): Promise<CalendarEventResult> {
    const eventId = `mock_cal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const event: CalendarEventResult = {
      eventId,
      provider: "mock",
      status: "confirmed",
      title: payload.title,
      startTime: new Date(payload.startTime).toISOString(),
      endTime: new Date(payload.endTime).toISOString(),
      attendees: payload.attendees || [],
      location: payload.location,
      htmlLink: `https://calendar.google.com/calendar/event?eid=${eventId}`,
    };

    this.events.set(eventId, event);
    logger.info(`[MockCalendarProvider] Created mock calendar event "${payload.title}" (ID: ${eventId})`);
    return event;
  }

  async getEvent(eventId: string): Promise<CalendarEventResult | null> {
    const event = this.events.get(eventId) || null;
    logger.info(`[MockCalendarProvider] Retrieved event ${eventId}: ${event ? "found" : "not found"}`);
    return event;
  }

  async deleteEvent(eventId: string): Promise<boolean> {
    return this.events.delete(eventId);
  }

  async verify(): Promise<{ ok: boolean; message: string; connectedEmail?: string }> {
    return {
      ok: true,
      message: "Mock Calendar Provider is ready (Simulation Mode)",
      connectedEmail: "simulation@secondbrain.app",
    };
  }

  clearEvents(): void {
    this.events.clear();
  }
}

/**
 * Google Calendar Provider: Connects to Google Calendar REST API v3 using OAuth 2.0 tokens.
 * Handles token refresh automatically when stored tokens expire.
 */
export class GoogleCalendarProvider implements ICalendarProvider {
  readonly name = "google";
  private clientId: string;
  private clientSecret: string;
  private redirectUri: string;

  constructor(clientId: string, clientSecret: string, redirectUri: string) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  /**
   * Generates the Google OAuth 2.0 authorization URL.
   */
  getAuthUrl(state?: string): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email",
      access_type: "offline",
      prompt: "consent",
    });

    if (state) {
      params.append("state", state);
    }

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  /**
   * Exchanges authorization code for access and refresh tokens.
   */
  async exchangeCodeForTokens(code: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresIn: number;
    email?: string;
  }> {
    const tokenUrl = "https://oauth2.googleapis.com/token";
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: this.redirectUri,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Google token exchange failed (${response.status}): ${JSON.stringify(errorData)}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };

    // Attempt to fetch user's email to associate with the integration record
    let userEmail: string | undefined;
    try {
      const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${data.access_token}` },
      });
      if (userRes.ok) {
        const userInfo = (await userRes.json()) as { email?: string };
        userEmail = userInfo.email;
      }
    } catch {
      // User email lookup is optional
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
      email: userEmail,
    };
  }

  /**
   * Refreshes an expired access token using the stored refresh token.
   */
  async refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    expiresIn: number;
  }> {
    const tokenUrl = "https://oauth2.googleapis.com/token";
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Google token refresh failed (${response.status}): ${JSON.stringify(errorData)}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };

    return {
      accessToken: data.access_token,
      expiresIn: data.expires_in,
    };
  }

  /**
   * Retrieves a valid access token from the database, automatically refreshing if expired.
   */
  async getValidAccessToken(): Promise<string> {
    const integration = await prisma.integration.findUnique({
      where: { provider: "google_calendar" },
    });

    if (!integration || !integration.isConnected || !integration.config) {
      throw new Error("Google Calendar is not connected. Please connect your calendar in Integrations & Settings.");
    }

    const config = integration.config as {
      accessToken?: string;
      refreshToken?: string;
      expiresAt?: string;
    };

    const isExpired = config.expiresAt ? new Date(config.expiresAt) <= new Date() : true;

    if (!isExpired && config.accessToken) {
      return config.accessToken;
    }

    if (!config.refreshToken) {
      throw new Error("Google Calendar access token expired and no refresh token is stored. Please reconnect.");
    }

    logger.info("[GoogleCalendarProvider] Access token expired, refreshing via Google OAuth...");
    const refreshed = await this.refreshAccessToken(config.refreshToken);
    const expiresAt = new Date(Date.now() + refreshed.expiresIn * 1000).toISOString();

    await prisma.integration.update({
      where: { provider: "google_calendar" },
      data: {
        config: {
          ...config,
          accessToken: refreshed.accessToken,
          expiresAt,
        },
        lastSyncAt: new Date(),
      },
    });

    return refreshed.accessToken;
  }

  /**
   * Creates an event on the user's primary Google Calendar.
   * Retries once on 5xx or network failure.
   */
  async createEvent(payload: CalendarEventPayload): Promise<CalendarEventResult> {
    const accessToken = await this.getValidAccessToken();
    const endpoint = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

    const body = {
      summary: payload.title,
      description: payload.description,
      location: payload.location,
      start: {
        dateTime: new Date(payload.startTime).toISOString(),
      },
      end: {
        dateTime: new Date(payload.endTime).toISOString(),
      },
      attendees: payload.attendees?.map((email) => ({ email })),
    };

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          const errMsg = JSON.stringify(errData);

          if (response.status >= 400 && response.status < 500) {
            throw new Error(`Google Calendar API client error (${response.status}): ${errMsg}`);
          }
          throw new Error(`Google Calendar API error (${response.status}): ${errMsg}`);
        }

        const data = (await response.json()) as {
          id: string;
          status: string;
          htmlLink?: string;
          summary: string;
          start?: { dateTime?: string };
          end?: { dateTime?: string };
        };

        logger.info(`[GoogleCalendarProvider] Event created successfully on Google Calendar (ID: ${data.id})`);

        return {
          eventId: data.id,
          provider: "google",
          status: (data.status as "confirmed" | "tentative" | "cancelled") || "confirmed",
          htmlLink: data.htmlLink,
          title: data.summary || payload.title,
          startTime: data.start?.dateTime || payload.startTime,
          endTime: data.end?.dateTime || payload.endTime,
          attendees: payload.attendees,
          location: payload.location,
        };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === 1) {
          logger.warn(`[GoogleCalendarProvider] Create event attempt 1 failed, retrying...`, {
            error: lastError.message,
          });
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    throw lastError || new Error("Failed to create Google Calendar event after retry.");
  }

  /**
   * Retrieves an event by ID from Google Calendar.
   * Used by Verification Agent for independent verification.
   */
  async getEvent(eventId: string): Promise<CalendarEventResult | null> {
    try {
      const accessToken = await this.getValidAccessToken();
      const endpoint = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;

      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`Failed to fetch Google Calendar event ${eventId} (${response.status})`);
      }

      const data = (await response.json()) as {
        id: string;
        status: string;
        summary: string;
        htmlLink?: string;
        location?: string;
        start?: { dateTime?: string };
        end?: { dateTime?: string };
        attendees?: Array<{ email: string }>;
      };

      return {
        eventId: data.id,
        provider: "google",
        status: (data.status as "confirmed" | "tentative" | "cancelled") || "confirmed",
        htmlLink: data.htmlLink,
        title: data.summary,
        startTime: data.start?.dateTime || "",
        endTime: data.end?.dateTime || "",
        attendees: data.attendees?.map((a) => a.email),
        location: data.location,
      };
    } catch (err) {
      logger.error(`[GoogleCalendarProvider] Failed to fetch event ${eventId}`, err);
      return null;
    }
  }

  async deleteEvent(eventId: string): Promise<boolean> {
    try {
      const accessToken = await this.getValidAccessToken();
      const endpoint = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;

      const response = await fetch(endpoint, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      return response.ok || response.status === 204;
    } catch {
      return false;
    }
  }

  async verify(): Promise<{ ok: boolean; message: string; connectedEmail?: string }> {
    try {
      const integration = await prisma.integration.findUnique({
        where: { provider: "google_calendar" },
      });

      if (!integration || !integration.isConnected) {
        return { ok: false, message: "Google Calendar is not connected" };
      }

      const config = integration.config as { email?: string } | null;
      const accessToken = await this.getValidAccessToken();

      const response = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (response.ok) {
        return {
          ok: true,
          message: "Google Calendar connection is active and authenticated",
          connectedEmail: config?.email,
        };
      }

      return {
        ok: false,
        message: `Google Calendar authentication returned status ${response.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        message: `Google Calendar connectivity check failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

/**
 * Calendar Integration Service: Coordinates calendar operations and provider switching.
 */
export class CalendarIntegrationService {
  private providerInstance: ICalendarProvider | null = null;
  private providerName: string = "mock";

  private getProvider(): ICalendarProvider {
    if (!this.providerInstance) {
      try {
        const env = getEnv();
        this.providerName = env.CALENDAR_INTEGRATION_PROVIDER;

        if (this.providerName === "google") {
          this.providerInstance = new GoogleCalendarProvider(
            env.CALENDAR_CLIENT_ID,
            env.CALENDAR_CLIENT_SECRET,
            env.CALENDAR_REDIRECT_URI
          );
        } else {
          this.providerInstance = new MockCalendarProvider();
        }
      } catch {
        this.providerInstance = new MockCalendarProvider();
      }
    }
    return this.providerInstance;
  }

  getProviderName(): string {
    this.getProvider();
    return this.providerName;
  }

  getGoogleProvider(): GoogleCalendarProvider | null {
    const provider = this.getProvider();
    if (provider instanceof GoogleCalendarProvider) {
      return provider;
    }
    try {
      const env = getEnv();
      return new GoogleCalendarProvider(
        env.CALENDAR_CLIENT_ID,
        env.CALENDAR_CLIENT_SECRET,
        env.CALENDAR_REDIRECT_URI
      );
    } catch {
      return null;
    }
  }

  async createEvent(payload: CalendarEventPayload): Promise<CalendarEventResult> {
    const provider = this.getProvider();
    logger.info(`Creating calendar event: "${payload.title}" via ${provider.name}`);
    return provider.createEvent(payload);
  }

  async getEvent(eventId: string): Promise<CalendarEventResult | null> {
    return this.getProvider().getEvent(eventId);
  }

  async deleteEvent(eventId: string): Promise<boolean> {
    return this.getProvider().deleteEvent(eventId);
  }

  async verifyConnection(): Promise<{ ok: boolean; message: string; connectedEmail?: string }> {
    return this.getProvider().verify();
  }
}

export const calendarService = new CalendarIntegrationService();
