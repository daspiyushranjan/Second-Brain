"use client";

import { useState } from "react";
import {
  Calendar,
  CheckSquare,
  Users,
  MessageSquare,
  Plus,
  ArrowRight,
  MapPin,
  Clock,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import {
  Card,
  CardHeader,
  Button,
  Badge,
  EmptyState,
  Modal,
  Drawer,
  FormField,
  Input,
  Textarea,
  CardSkeleton,
  ErrorState,
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { CreateEventInput, CreateEventSchema } from "@/types/schemas";

interface DashboardMetrics {
  totalEvents: number;
  totalTasks: number;
  pendingTasks: number;
  totalSponsors: number;
  unreadCommunications: number;
  activeWorkflows: number;
}

interface EventItem {
  id: string;
  name: string;
  slug: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  description: string | null;
}

interface DashboardApiResponse {
  metrics: DashboardMetrics;
  recentEvents: EventItem[];
}

export default function DashboardPage() {
  const { data, loading, error, refetch } = useApi<DashboardApiResponse>("/api/dashboard");

  // Create Event Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formData, setFormData] = useState<CreateEventInput>({
    name: "",
    slug: "",
    status: "PLANNING",
    description: "",
    location: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Event Detail Drawer state
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteEvent = async (id: string) => {
    if (!confirm("Are you sure you want to delete this event and all associated tasks and records?")) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/dashboard/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setSelectedEvent(null);
        await refetch();
      } else {
        alert(json.error?.message || "Failed to delete event");
      }
    } catch {
      alert("Network error while deleting event");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleNameChange = (val: string) => {
    const generatedSlug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    setFormData((prev) => ({ ...prev, name: val, slug: generatedSlug }));
    if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: "" }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const validation = CreateEventSchema.safeParse(formData);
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
      const res = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const json = await res.json();
      if (json.success) {
        setIsCreateOpen(false);
        setFormData({ name: "", slug: "", status: "PLANNING", description: "", location: "" });
        await refetch();
      } else {
        setFormErrors({ submit: json.error?.message || "Failed to create event" });
      }
    } catch {
      setFormErrors({ submit: "Network error occurred while creating event" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Event Operations Overview
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Real-time telemetry and operational coordination across your events.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            Create Event
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
          <CardSkeleton />
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <ErrorState
          title="Could not load dashboard data"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Populated / Content View */}
      {!loading && !error && data && (
        <>
          {/* Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">Total Events</p>
                <p className="text-2xl font-bold text-surface-900">{data.metrics.totalEvents}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Organized in platform</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckSquare className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">Pending Tasks</p>
                <p className="text-2xl font-bold text-surface-900">{data.metrics.pendingTasks}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Of {data.metrics.totalTasks} total tasks</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">Sponsors</p>
                <p className="text-2xl font-bold text-surface-900">{data.metrics.totalSponsors}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Active partner records</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">Unread Inquiries</p>
                <p className="text-2xl font-bold text-surface-900">{data.metrics.unreadCommunications}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Awaiting agent triage</p>
              </div>
            </Card>
          </div>

          {/* Events Overview List */}
          <Card>
            <CardHeader
              title="Managed Events"
              description="Events currently active, in planning, or scheduled for operations."
              action={
                data.recentEvents.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => setIsCreateOpen(true)} icon={<Plus className="w-3.5 h-3.5" />}>
                    New Event
                  </Button>
                )
              }
            />
            {data.recentEvents.length > 0 ? (
              <div className="divide-y divide-surface-100">
                {data.recentEvents.map((evt) => (
                  <div
                    key={evt.id}
                    onClick={() => setSelectedEvent(evt)}
                    className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <h4 className="text-sm font-semibold text-surface-900 hover:text-brand-600 transition">
                          {evt.name}
                        </h4>
                        <Badge variant={evt.status === "ACTIVE" ? "success" : "info"} size="sm" dot>
                          {evt.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-surface-500">
                        {evt.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-surface-400" />
                            {evt.location}
                          </span>
                        )}
                        {evt.startDate && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-surface-400" />
                            {new Date(evt.startDate).toLocaleDateString()}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-surface-400">/{evt.slug}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <span className="text-xs text-brand-600 font-medium flex items-center gap-1">
                        Inspect <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Calendar}
                title="No Events Found in Database"
                description="Your operations environment is ready. Create your first event to begin orchestrating communications, sponsors, plans, and autonomous agents."
                actionText="Create First Event"
                onAction={() => setIsCreateOpen(true)}
                endpoint="/api/dashboard"
              />
            )}
          </Card>

          {/* Quick Guidance Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-gradient-to-br from-brand-900 to-indigo-950 text-white border-0">
              <div className="flex items-center gap-3 mb-2 text-brand-300">
                <Sparkles className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">Multi-Agent Workflow</span>
              </div>
              <h3 className="text-base font-bold text-white mb-1">Autonomous Operations Team</h3>
              <p className="text-xs text-brand-100/80 leading-relaxed mb-4">
                Six specialized agents collaborate across incoming messages, RAG memory retrieval, task decomposition, human-approved execution, and independent verification.
              </p>
              <div className="flex items-center gap-2 text-xs text-brand-200">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Coordinator, Communication, Knowledge, Planning, Execution & Verification ready</span>
              </div>
            </Card>

            <Card className="bg-surface-50 border border-surface-200">
              <div className="flex items-center gap-3 mb-2 text-surface-700">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold uppercase tracking-wider text-surface-600">Human-in-the-Loop Protocol</span>
              </div>
              <h3 className="text-base font-bold text-surface-900 mb-1">Absolute Operational Safety</h3>
              <p className="text-xs text-surface-600 leading-relaxed mb-4">
                No external emails or database modifications can be executed without explicit human authorization. The Verification Agent independently audits every action against ground truth data.
              </p>
              <span className="inline-flex items-center text-[11px] font-medium text-emerald-700 bg-emerald-100/60 px-2.5 py-1 rounded-md">
                Active Policy: Verification & Human Approval Gates Enforced
              </span>
            </Card>
          </div>
        </>
      )}

      {/* Create Event Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create New Event"
        description="Add a new event to begin tracking sponsors, communications, and autonomous tasks."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateSubmit} isLoading={isSubmitting}>
              Create Event
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formErrors.submit && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
              {formErrors.submit}
            </div>
          )}
          <FormField label="Event Name" required error={formErrors.name}>
            <Input
              placeholder="e.g. AI Hackathon Global 2026"
              value={formData.name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </FormField>

          <FormField label="URL Slug" required error={formErrors.slug} helperText="Unique identifier used in URLs and agent contexts.">
            <Input
              placeholder="e.g. ai-hackathon-2026"
              value={formData.slug}
              onChange={(e) => setFormData((prev) => ({ ...prev, slug: e.target.value }))}
            />
          </FormField>

          <FormField label="Location" error={formErrors.location}>
            <Input
              placeholder="e.g. Moscone Center, SF & Virtual"
              value={formData.location || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, location: e.target.value }))}
            />
          </FormField>

          <FormField label="Description" error={formErrors.description}>
            <Textarea
              placeholder="Brief overview of the event, dates, target attendees, and objectives."
              value={formData.description || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Event Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.name}
        subtitle={`Event Slug: /${selectedEvent?.slug}`}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              variant="destructive"
              size="sm"
              isLoading={isDeleting}
              onClick={() => selectedEvent && handleDeleteEvent(selectedEvent.id)}
            >
              Delete Event
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSelectedEvent(null)}>
              Close
            </Button>
          </div>
        }
      >
        {selectedEvent && (
          <div className="space-y-5">
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Operational Status
              </span>
              <Badge variant="info" dot>
                {selectedEvent.status}
              </Badge>
            </div>

            {selectedEvent.location && (
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Location
                </span>
                <p className="text-xs text-surface-800 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-surface-500" />
                  {selectedEvent.location}
                </p>
              </div>
            )}

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Description
              </span>
              <p className="text-xs text-surface-700 leading-relaxed bg-surface-50 p-3 rounded-lg border border-surface-200">
                {selectedEvent.description || "No description provided."}
              </p>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Operational Modules
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-surface-200 bg-surface-50">
                  <span className="font-semibold text-surface-900 block">Sponsors</span>
                  <span className="text-[11px] text-surface-500">Tier commitments</span>
                </div>
                <div className="p-2.5 rounded-lg border border-surface-200 bg-surface-50">
                  <span className="font-semibold text-surface-900 block">Planning</span>
                  <span className="text-[11px] text-surface-500">Task dependencies</span>
                </div>
                <div className="p-2.5 rounded-lg border border-surface-200 bg-surface-50">
                  <span className="font-semibold text-surface-900 block">Inbox</span>
                  <span className="text-[11px] text-surface-500">Email triage</span>
                </div>
                <div className="p-2.5 rounded-lg border border-surface-200 bg-surface-50">
                  <span className="font-semibold text-surface-900 block">Knowledge</span>
                  <span className="text-[11px] text-surface-500">pgvector RAG</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
