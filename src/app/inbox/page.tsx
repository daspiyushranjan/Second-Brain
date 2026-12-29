"use client";

import { useState } from "react";
import {
  Mail,
  Clock,
  ArrowRight,
  ShieldCheck,
  Check,
  X,
  FileCheck2,
  Calendar,
  DollarSign,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Card,
  CardHeader,
  Button,
  Badge,
  EmptyState,
  Drawer,
  Modal,
  FormField,
  Input,
  Textarea,
  Select,
  CardSkeleton,
  ErrorState,
  Tabs,
  TabList,
  TabTrigger,
  TabContent,
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { CreateCommunicationInput, CreateCommunicationSchema } from "@/types/schemas";

interface ExtractedData {
  senderName?: string;
  sponsorsMentioned?: string[];
  deadlines?: string[];
  requests?: string[];
  actionItems?: string[];
  commitments?: Array<{
    sponsorName?: string;
    tier?: string;
    amount?: number;
    deadline?: string;
  }>;
}

interface CommunicationItem {
  id: string;
  sender: string;
  recipient: string;
  subject: string | null;
  body: string;
  channel: string;
  status: string;
  direction: "INBOUND" | "OUTBOUND";
  receivedAt: string;
  extractedData?: ExtractedData | null;
  sponsor?: {
    id: string;
    name: string;
    company: string;
  } | null;
  event?: {
    id: string;
    name: string;
  } | null;
}

interface InboxApiResponse {
  total: number;
  communications: CommunicationItem[];
}

export default function InboxPage() {
  const { data, loading, error, refetch } = useApi<InboxApiResponse>("/api/inbox");

  const [selectedMessage, setSelectedMessage] = useState<CommunicationItem | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [approvalFeedback, setApprovalFeedback] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Compose Modal state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeData, setComposeData] = useState<CreateCommunicationInput>({
    sender: "",
    recipient: "events@secondbrain.app",
    subject: "",
    body: "",
    channel: "EMAIL",
    direction: "INBOUND",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const communications = data?.communications || [];
  const filteredCommunications = communications.filter((msg) => {
    if (activeTab === "inbound") return msg.direction === "INBOUND";
    if (activeTab === "outbound") return msg.direction === "OUTBOUND";
    if (activeTab === "pending") return msg.status === "RECEIVED";
    return true;
  });

  const handleComposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const validation = CreateCommunicationSchema.safeParse(composeData);
    if (!validation.success) {
      const errMap: Record<string, string> = {};
      validation.error.errors.forEach((err) => {
        if (err.path[0]) errMap[err.path[0].toString()] = err.message;
      });
      setFormErrors(errMap);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(composeData),
      });
      const json = await res.json();
      if (json.success) {
        setIsComposeOpen(false);
        setComposeData({
          sender: "",
          recipient: "events@secondbrain.app",
          subject: "",
          body: "",
          channel: "EMAIL",
          direction: "INBOUND",
        });
        await refetch();
      } else {
        setFormErrors({ submit: json.error?.message || "Failed to create message" });
      }
    } catch {
      setFormErrors({ submit: "Network error while composing message" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveDraft = async () => {
    if (!selectedMessage) return;
    setIsActionLoading(true);
    try {
      const res = await fetch(`/api/inbox/${selectedMessage.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "REPLIED",
          approvalDecision: "APPROVED",
          decisionReason: "Organizer approved draft response",
        }),
      });
      const json = await res.json();
      if (json.success) {
        setApprovalFeedback("Draft approved! Decision recorded in human approval log.");
        await refetch();
        setTimeout(() => {
          setApprovalFeedback(null);
          setSelectedMessage(null);
        }, 1500);
      }
    } catch {
      alert("Failed to record approval decision");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRejectDraft = async () => {
    if (!selectedMessage) return;
    setIsActionLoading(true);
    try {
      const res = await fetch(`/api/inbox/${selectedMessage.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "PROCESSED",
          approvalDecision: "REJECTED",
          decisionReason: "Organizer rejected draft response",
        }),
      });
      const json = await res.json();
      if (json.success) {
        setApprovalFeedback("Draft rejected. Decision recorded in approval audit log.");
        await refetch();
        setTimeout(() => {
          setApprovalFeedback(null);
          setSelectedMessage(null);
        }, 1500);
      }
    } catch {
      alert("Failed to record rejection decision");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDeleteMessage = async (id: string) => {
    if (!confirm("Are you sure you want to delete this communication record?")) return;
    try {
      const res = await fetch(`/api/inbox/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setSelectedMessage(null);
        await refetch();
      } else {
        alert(json.error?.message || "Failed to delete message");
      }
    } catch {
      alert("Network error while deleting communication");
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Communication Inbox
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Incoming sponsor and attendee correspondence processed by the Communication Agent.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsComposeOpen(true)}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            Log / Compose Message
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <ErrorState
          title="Could not load communications"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabList>
            <TabTrigger value="all" icon={<Mail className="w-3.5 h-3.5" />}>
              All Messages ({communications.length})
            </TabTrigger>
            <TabTrigger value="inbound">
              Inbound ({communications.filter((m) => m.direction === "INBOUND").length})
            </TabTrigger>
            <TabTrigger value="pending">
              Awaiting Triage ({communications.filter((m) => m.status === "RECEIVED").length})
            </TabTrigger>
            <TabTrigger value="outbound">
              Outbound ({communications.filter((m) => m.direction === "OUTBOUND").length})
            </TabTrigger>
          </TabList>

          <TabContent value={activeTab}>
            <Card>
              <CardHeader
                title="Message Log"
                description="Click on any message to inspect agent-extracted commitments, deadlines, and proposed replies."
              />
              {filteredCommunications.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {filteredCommunications.map((msg) => (
                    <div
                      key={msg.id}
                      onClick={() => setSelectedMessage(msg)}
                      className="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-surface-900">{msg.sender}</span>
                          <Badge variant="default" size="sm">
                            {msg.channel}
                          </Badge>
                          <Badge
                            variant={msg.direction === "INBOUND" ? "info" : "purple"}
                            size="sm"
                          >
                            {msg.direction}
                          </Badge>
                          {msg.sponsor && (
                            <Badge variant="success" size="sm">
                              {msg.sponsor.company}
                            </Badge>
                          )}
                        </div>

                        <h4 className="text-sm font-semibold text-surface-800 truncate">
                          {msg.subject || "(No Subject)"}
                        </h4>
                        <p className="text-xs text-surface-500 line-clamp-2 leading-relaxed">
                          {msg.body}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1 shrink-0 self-stretch sm:self-auto">
                        <span className="text-[11px] text-surface-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(msg.receivedAt).toLocaleDateString()}
                        </span>
                        <Badge
                          variant={msg.status === "RECEIVED" ? "warning" : "default"}
                          size="sm"
                        >
                          {msg.status}
                        </Badge>
                        <span className="text-xs text-brand-600 font-medium hidden sm:flex items-center gap-1 mt-1">
                          Review <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={Mail}
                  title="No Communications Found"
                  description="Your inbox is currently empty. You can log a message manually to simulate an inbound partner email or wait for webhook ingest."
                  actionText="Log / Compose Message"
                  onAction={() => setIsComposeOpen(true)}
                  endpoint="/api/inbox"
                />
              )}
            </Card>
          </TabContent>
        </Tabs>
      )}

      {/* Compose / Ingest Message Modal */}
      <Modal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        title="Log or Simulate Incoming Message"
        description="Enter message details to simulate sponsor correspondence for triage."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsComposeOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleComposeSubmit} isLoading={isSubmitting}>
              Ingest Message
            </Button>
          </>
        }
      >
        <form onSubmit={handleComposeSubmit} className="space-y-4">
          {formErrors.submit && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
              {formErrors.submit}
            </div>
          )}

          <FormField label="Sender (Email or Name)" required error={formErrors.sender}>
            <Input
              placeholder="e.g. partner@cloudcorp.io"
              value={composeData.sender}
              onChange={(e) => setComposeData((prev) => ({ ...prev, sender: e.target.value }))}
            />
          </FormField>

          <FormField label="Subject" error={formErrors.subject}>
            <Input
              placeholder="e.g. Partnership inquiry for Gold Tier"
              value={composeData.subject || ""}
              onChange={(e) => setComposeData((prev) => ({ ...prev, subject: e.target.value }))}
            />
          </FormField>

          <FormField label="Channel" required error={formErrors.channel}>
            <Select
              value={composeData.channel}
              onChange={(e) => setComposeData((prev) => ({ ...prev, channel: e.target.value as CreateCommunicationInput["channel"] }))}
            >
              <option value="EMAIL">Email</option>
              <option value="MESSAGE">Direct Message</option>
              <option value="SLACK">Slack</option>
              <option value="WEBHOOK">Webhook</option>
            </Select>
          </FormField>

          <FormField label="Message Content" required error={formErrors.body}>
            <Textarea
              rows={4}
              placeholder="e.g. Hello, we would like to confirm our Gold Tier commitment of $10,000 for the upcoming event..."
              value={composeData.body}
              onChange={(e) => setComposeData((prev) => ({ ...prev, body: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Communication Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedMessage)}
        onClose={() => {
          setSelectedMessage(null);
          setApprovalFeedback(null);
        }}
        title={selectedMessage?.subject || "Message Inspection"}
        subtitle={`From: ${selectedMessage?.sender} • Channel: ${selectedMessage?.channel}`}
        width="xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              size="sm"
              variant="destructive"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => selectedMessage && handleDeleteMessage(selectedMessage.id)}
            >
              Delete
            </Button>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="text-rose-700 border-rose-300 hover:bg-rose-50"
                icon={<X className="w-3.5 h-3.5" />}
                isLoading={isActionLoading}
                onClick={handleRejectDraft}
              >
                Reject Reply
              </Button>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                icon={<Check className="w-3.5 h-3.5" />}
                isLoading={isActionLoading}
                onClick={handleApproveDraft}
              >
                Approve & Send
              </Button>
            </div>
          </div>
        }
      >
        {selectedMessage && (
          <div className="space-y-6">
            {approvalFeedback && (
              <div className="p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200 text-xs font-medium animate-in fade-in">
                {approvalFeedback}
              </div>
            )}

            {/* Status indicator */}
            <div className="flex items-center gap-3">
              <Badge variant={selectedMessage.status === "REPLIED" ? "success" : "warning"} dot size="md">
                Status: {selectedMessage.status}
              </Badge>
              <span className="text-xs text-surface-500">
                Received: {new Date(selectedMessage.receivedAt).toLocaleString()}
              </span>
            </div>

            {/* Original Raw Message */}
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Original Message Body
              </span>
              <div className="p-4 bg-surface-50 rounded-xl border border-surface-200 text-xs text-surface-800 leading-relaxed font-sans whitespace-pre-wrap">
                {selectedMessage.body}
              </div>
            </div>

            {/* Agent Extracted Entities */}
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Communication Agent Extractions
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-white rounded-lg border border-surface-200 shadow-xs">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-surface-800 mb-1">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                    Commitments Identified
                  </div>
                  {selectedMessage.extractedData?.commitments && selectedMessage.extractedData.commitments.length > 0 ? (
                    <ul className="text-xs text-surface-600 space-y-1">
                      {selectedMessage.extractedData.commitments.map((c, i) => (
                        <li key={i}>
                          {c.tier} Tier • ${c.amount?.toLocaleString()}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-surface-400">Extracted in Loop 4</p>
                  )}
                </div>

                <div className="p-3 bg-white rounded-lg border border-surface-200 shadow-xs">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-surface-800 mb-1">
                    <Calendar className="w-3.5 h-3.5 text-brand-600" />
                    Deadlines Mentioned
                  </div>
                  {selectedMessage.extractedData?.deadlines && selectedMessage.extractedData.deadlines.length > 0 ? (
                    <ul className="text-xs text-surface-600 space-y-1">
                      {selectedMessage.extractedData.deadlines.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-surface-400">Extracted in Loop 4</p>
                  )}
                </div>
              </div>
            </div>

            {/* Suggested Reply Draft */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-brand-600" />
                  Proposed Response Draft (Awaiting Sign-off)
                </span>
                <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Human Gate Active
                </span>
              </div>

              <div className="p-4 bg-brand-50/50 rounded-xl border border-brand-200 space-y-2">
                <p className="text-xs font-semibold text-brand-950">
                  Subject: Re: {selectedMessage.subject || "Event Operations Update"}
                </p>
                <p className="text-xs text-brand-900 leading-relaxed">
                  Hi {selectedMessage.sender},
                  <br /><br />
                  Thank you for reaching out regarding our event operations. We have logged your message into our coordination system and our team is reviewing the details.
                  <br /><br />
                  Best regards,<br />
                  Event Operations Team
                </p>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
