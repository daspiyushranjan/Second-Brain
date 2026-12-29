"use client";

import { useState, useEffect } from "react";
import {
  Settings2,
  Cable,
  Check,
  Cpu,
  Database,
  Mail,
  Calendar,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  RefreshCw,
  Unlink,
  Send,
} from "lucide-react";
import {
  Card,
  CardHeader,
  Button,
  Badge,
  FormField,
  Input,
  Select,
  Textarea,
  CardSkeleton,
  ErrorState,
  Tabs,
  TabList,
  TabTrigger,
  TabContent,
  Modal,
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";

interface ConfiguredService {
  id: string;
  name: string;
  category: string;
  provider: string;
  model: string;
  status: string;
  details: string;
  webhookUrl?: string;
  isConnected?: boolean;
}

interface DatabaseIntegration {
  id: string;
  provider: string;
  isConnected: boolean;
  lastSyncAt: string | null;
  config?: Record<string, unknown> | null;
}

interface IntegrationsApiResponse {
  databaseIntegrations: DatabaseIntegration[];
  configuredServices: ConfiguredService[];
}

interface SettingItem {
  id: string;
  key: string;
  value: unknown;
  description: string | null;
}

interface SettingsApiResponse {
  settings: SettingItem[];
}

export default function IntegrationsPage() {
  const {
    data: intData,
    loading: intLoading,
    error: intError,
    refetch: refetchInt,
  } = useApi<IntegrationsApiResponse>("/api/integrations");

  const { refetch: refetchSet } = useApi<SettingsApiResponse>("/api/settings", { autoFetch: false });

  const [activeTab, setActiveTab] = useState<string>("integrations");

  // Query param status banner
  const [oauthBanner, setOauthBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("calendar_connected") === "true") {
        setOauthBanner({
          type: "success",
          message: "Google Calendar successfully connected! OAuth tokens were verified and stored.",
        });
        // Clean URL without refresh
        window.history.replaceState({}, "", window.location.pathname);
      } else if (params.get("calendar_error")) {
        setOauthBanner({
          type: "error",
          message: `Calendar connection failed: ${params.get("calendar_error")}`,
        });
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, []);

  // Webhook copy state
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Email test modal state
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [testEmailRecipient, setTestEmailRecipient] = useState("organizer@example.com");
  const [testEmailSubject, setTestEmailSubject] = useState("Second Brain Test Notification");
  const [testEmailBody, setTestEmailBody] = useState("This is an operational test verifying email provider connectivity.");
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailResult, setEmailResult] = useState<string | null>(null);

  // Calendar sync & disconnect state
  const [isCalendarLoading, setIsCalendarLoading] = useState(false);
  const [calendarActionMsg, setCalendarActionMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Settings form state
  const [formSettings, setFormSettings] = useState({
    autoTriageInbound: "true",
    humanApprovalPolicy: "strict",
    digestFrequency: "daily",
    embeddingChunkSize: "512",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const getServiceIcon = (id: string) => {
    switch (id) {
      case "llm":
        return <Cpu className="w-5 h-5 text-blue-600" />;
      case "embedding":
        return <Database className="w-5 h-5 text-indigo-600" />;
      case "email":
        return <Mail className="w-5 h-5 text-purple-600" />;
      case "calendar":
        return <Calendar className="w-5 h-5 text-amber-600" />;
      default:
        return <Cable className="w-5 h-5 text-surface-600" />;
    }
  };

  const copyToClipboard = (text: string) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2500);
    }
  };

  const handleTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingEmail(true);
    setEmailResult(null);

    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_email",
          to: testEmailRecipient,
          subject: testEmailSubject,
          body: testEmailBody,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setEmailResult(`Email dispatched successfully! Message ID: ${data.data?.result?.messageId || "sent"}`);
      } else {
        setEmailResult(`Dispatch error: ${data.error?.message || "Failed to send email"}`);
      }
    } catch (err) {
      setEmailResult(`Failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleConnectGoogleCalendar = () => {
    window.location.href = "/api/integrations/calendar/auth";
  };

  const handleDisconnectCalendar = async () => {
    setIsCalendarLoading(true);
    setCalendarActionMsg(null);
    try {
      const res = await fetch("/api/integrations/calendar/disconnect", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setCalendarActionMsg({ type: "success", text: "Google Calendar disconnected." });
        await refetchInt();
      } else {
        setCalendarActionMsg({ type: "error", text: data.error?.message || "Failed to disconnect" });
      }
    } catch (err) {
      setCalendarActionMsg({ type: "error", text: String(err) });
    } finally {
      setIsCalendarLoading(false);
    }
  };

  const handleSyncCalendar = async () => {
    setIsCalendarLoading(true);
    setCalendarActionMsg(null);
    try {
      const res = await fetch("/api/integrations/calendar/sync", { method: "POST" });
      const data = await res.json();
      if (data.success && data.data?.syncSuccess) {
        setCalendarActionMsg({
          type: "success",
          text: `Calendar synced! ${data.data.message}${data.data.connectedEmail ? ` (${data.data.connectedEmail})` : ""}`,
        });
        await refetchInt();
      } else {
        setCalendarActionMsg({
          type: "error",
          text: data.data?.message || data.error?.message || "Sync failed",
        });
      }
    } catch (err) {
      setCalendarActionMsg({ type: "error", text: String(err) });
    } finally {
      setIsCalendarLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      for (const [key, val] of Object.entries(formSettings)) {
        await fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key,
            value: val,
            description: `Configured parameter for ${key}`,
          }),
        });
      }

      setSaveSuccess(true);
      await refetchSet();
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch {
      setSaveError("Failed to persist settings to database.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Integrations & Platform Settings
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Real configuration telemetry for LLM providers, Supabase pgvector, external tool connectors, and operational thresholds.
          </p>
        </div>
      </div>

      {/* OAuth Banner Notification */}
      {oauthBanner && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
            oauthBanner.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {oauthBanner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span className="font-medium">{oauthBanner.message}</span>
          </div>
          <button
            onClick={() => setOauthBanner(null)}
            className="text-surface-400 hover:text-surface-700 text-xs font-semibold px-2 py-0.5"
          >
            Dismiss
          </button>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabList>
          <TabTrigger value="integrations" icon={<Cable className="w-3.5 h-3.5" />}>
            Active Connectors & APIs
          </TabTrigger>
          <TabTrigger value="settings" icon={<Settings2 className="w-3.5 h-3.5" />}>
            Operational Policies & Parameters
          </TabTrigger>
        </TabList>

        {/* TAB 1: External Integrations */}
        <TabContent value="integrations">
          {intLoading && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          )}

          {intError && !intLoading && (
            <ErrorState
              title="Could not load integration status"
              message={intError}
              onRetry={refetchInt}
            />
          )}

          {!intLoading && !intError && intData && (
            <div className="space-y-6">
              {/* Primary Connected Services */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {intData.configuredServices.map((svc) => (
                  <Card key={svc.id} className="relative overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between mb-3">
                        <div className="w-10 h-10 rounded-xl bg-surface-50 flex items-center justify-center border border-surface-200">
                          {getServiceIcon(svc.id)}
                        </div>
                        <Badge
                          variant={
                            svc.status === "connected"
                              ? "success"
                              : svc.status === "configured"
                              ? "info"
                              : svc.status === "simulation_mode"
                              ? "warning"
                              : "error"
                          }
                          dot
                        >
                          {svc.status === "connected"
                            ? "Connected & Live"
                            : svc.status === "configured"
                            ? "Configured in .env"
                            : svc.status === "simulation_mode"
                            ? "Simulation Mode"
                            : "Not Connected"}
                        </Badge>
                      </div>

                      <h3 className="text-sm font-bold text-surface-900">{svc.name}</h3>
                      <p className="text-[11px] font-semibold text-brand-600 mb-2">{svc.category}</p>

                      <div className="p-3 bg-surface-50 rounded-lg border border-surface-200 text-xs space-y-1 mb-3">
                        <div className="flex items-center justify-between text-surface-600">
                          <span>Configured Provider:</span>
                          <span className="font-semibold text-surface-900 capitalize">{svc.provider}</span>
                        </div>
                        <div className="flex items-center justify-between text-surface-600">
                          <span>Details:</span>
                          <span className="font-mono text-surface-800 text-[11px] truncate max-w-[200px]" title={svc.details}>
                            {svc.details}
                          </span>
                        </div>
                      </div>

                      {/* Email Specific Controls */}
                      {svc.id === "email" && (
                        <div className="space-y-2 mt-2 pt-2 border-t border-surface-100">
                          <div className="flex items-center justify-between text-[11px] text-surface-500">
                            <span className="font-semibold text-surface-700">Inbound Webhook URL:</span>
                            <button
                              onClick={() => copyToClipboard(svc.webhookUrl || `${window.location.origin}/api/webhooks/email`)}
                              className="text-brand-600 hover:text-brand-700 flex items-center gap-1 font-medium"
                            >
                              {copiedWebhook ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              {copiedWebhook ? "Copied" : "Copy URL"}
                            </button>
                          </div>
                          <div className="p-2 bg-surface-100/70 rounded font-mono text-[11px] text-surface-700 truncate select-all">
                            {svc.webhookUrl || "/api/webhooks/email"}
                          </div>
                          <p className="text-[10px] text-surface-400">
                            Configure this webhook in Resend/SendGrid. Secret validated via <code className="text-surface-600">x-webhook-secret</code>.
                          </p>
                        </div>
                      )}

                      {/* Calendar Specific Controls */}
                      {svc.id === "calendar" && (
                        <div className="space-y-2 mt-2 pt-2 border-t border-surface-100">
                          {calendarActionMsg && (
                            <div
                              className={`p-2 rounded text-[11px] flex items-center gap-1.5 ${
                                calendarActionMsg.type === "success"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {calendarActionMsg.type === "success" ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{calendarActionMsg.text}</span>
                            </div>
                          )}
                          <p className="text-[10px] text-surface-500">
                            Automatically schedules deadlines & milestone meetings to organizer calendar after human approval.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Card Actions */}
                    <div className="mt-4 pt-3 border-t border-surface-100 flex items-center justify-end gap-2">
                      {svc.id === "email" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEmailResult(null);
                            setIsEmailModalOpen(true);
                          }}
                          icon={<Send className="w-3.5 h-3.5" />}
                        >
                          Test Email Dispatch
                        </Button>
                      )}

                      {svc.id === "calendar" && (
                        <>
                          {svc.status === "connected" ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={handleSyncCalendar}
                                isLoading={isCalendarLoading}
                                icon={<RefreshCw className="w-3.5 h-3.5" />}
                              >
                                Sync
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={handleDisconnectCalendar}
                                isLoading={isCalendarLoading}
                                icon={<Unlink className="w-3.5 h-3.5" />}
                              >
                                Disconnect
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={handleConnectGoogleCalendar}
                              icon={<ExternalLink className="w-3.5 h-3.5" />}
                            >
                              Connect Google Calendar
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </Card>
                ))}
              </div>

              {/* Database Layer Telemetry */}
              <Card className="bg-surface-50/70">
                <CardHeader
                  title="Database & Vector Layer: Supabase PostgreSQL"
                  description="All event data and 1536-dimensional embeddings are persisted on hosted Supabase with pgvector enabled."
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-white rounded-lg border border-surface-200">
                    <span className="text-[11px] text-surface-400 block mb-0.5">Database Engine</span>
                    <span className="font-semibold text-surface-900">PostgreSQL (Supabase)</span>
                  </div>
                  <div className="p-3 bg-white rounded-lg border border-surface-200">
                    <span className="text-[11px] text-surface-400 block mb-0.5">Vector Extension</span>
                    <span className="font-semibold text-emerald-600 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> pgvector Active
                    </span>
                  </div>
                  <div className="p-3 bg-white rounded-lg border border-surface-200">
                    <span className="text-[11px] text-surface-400 block mb-0.5">ORM & Schema Sync</span>
                    <span className="font-semibold text-surface-900">Prisma Client v6</span>
                  </div>
                </div>
              </Card>
            </div>
          )}
        </TabContent>

        {/* TAB 2: Settings Form */}
        <TabContent value="settings">
          <Card>
            <CardHeader
              title="Platform Policies & Operational Parameters"
              description="Customize agent autonomy boundaries, email reply approval policies, and notification thresholds."
            />

            {saveSuccess && (
              <div className="mb-4 p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Settings saved successfully to Supabase database.
              </div>
            )}

            {saveError && (
              <div className="mb-4 p-3 bg-rose-50 text-rose-800 rounded-lg border border-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                {saveError}
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="space-y-5 max-w-xl">
              <FormField
                label="Autonomous Inbound Email Triage"
                helperText="Automatically extract commitments and draft proposed replies when an email is received."
              >
                <Select
                  value={formSettings.autoTriageInbound}
                  onChange={(e) =>
                    setFormSettings((prev) => ({ ...prev, autoTriageInbound: e.target.value }))
                  }
                >
                  <option value="true">Enabled - Autonomous Inbound Triage</option>
                  <option value="false">Disabled - Manual Trigger Only</option>
                </Select>
              </FormField>

              <FormField
                label="Human-in-the-Loop Approval Policy"
                helperText="Controls whether high-impact actions (sending emails, modifying agreements) must be confirmed by an organizer."
              >
                <Select
                  value={formSettings.humanApprovalPolicy}
                  onChange={(e) =>
                    setFormSettings((prev) => ({ ...prev, humanApprovalPolicy: e.target.value }))
                  }
                >
                  <option value="strict">Strict - All external actions require human sign-off</option>
                  <option value="routine_delegation">Moderate - Flag high-value sponsor changes only</option>
                </Select>
              </FormField>

              <FormField
                label="Knowledge Base Chunk Size"
                helperText="Character chunking window for text documents before pgvector embedding generation."
              >
                <Select
                  value={formSettings.embeddingChunkSize}
                  onChange={(e) =>
                    setFormSettings((prev) => ({ ...prev, embeddingChunkSize: e.target.value }))
                  }
                >
                  <option value="512">512 Characters (Precise Retrieval)</option>
                  <option value="1024">1024 Characters (Standard Context)</option>
                  <option value="2048">2048 Characters (Broad Context)</option>
                </Select>
              </FormField>

              <FormField
                label="Daily Summary Digest"
                helperText="Frequency of operational briefing delivered to organizer inbox."
              >
                <Select
                  value={formSettings.digestFrequency}
                  onChange={(e) =>
                    setFormSettings((prev) => ({ ...prev, digestFrequency: e.target.value }))
                  }
                >
                  <option value="daily">Daily Morning Digest (08:00 AM)</option>
                  <option value="hourly">Real-Time per Agent Event</option>
                  <option value="weekly">Weekly Rollup Only</option>
                </Select>
              </FormField>

              <div className="pt-4 border-t border-surface-100 flex items-center justify-end">
                <Button
                  type="submit"
                  size="sm"
                  isLoading={isSaving}
                  icon={<Save className="w-3.5 h-3.5" />}
                >
                  Save Settings
                </Button>
              </div>
            </form>
          </Card>
        </TabContent>
      </Tabs>

      {/* Test Email Modal */}
      <Modal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        title="Test Email Dispatch"
        description="Dispatch a live or simulated test email to verify your email provider credentials."
      >
        <form onSubmit={handleTestEmail} className="space-y-4">
          <FormField label="Recipient Email">
            <Input
              type="email"
              value={testEmailRecipient}
              onChange={(e) => setTestEmailRecipient(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Subject">
            <Input
              type="text"
              value={testEmailSubject}
              onChange={(e) => setTestEmailSubject(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Message Body">
            <Textarea
              rows={3}
              value={testEmailBody}
              onChange={(e) => setTestEmailBody(e.target.value)}
              required
            />
          </FormField>

          {emailResult && (
            <div
              className={`p-3 rounded text-xs ${
                emailResult.startsWith("Email dispatched")
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
              }`}
            >
              {emailResult}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEmailModalOpen(false)}
            >
              Close
            </Button>
            <Button
              type="submit"
              size="sm"
              isLoading={isSendingEmail}
              icon={<Send className="w-3.5 h-3.5" />}
            >
              Send Test Email
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
