"use client";

import { useState } from "react";
import {
  Building2,
  DollarSign,
  Award,
  Search,
  ArrowRight,
  Mail,
  Phone,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Card,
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
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import {
  CreateSponsorInput,
  CreateSponsorSchema,
  CreateCommitmentInput,
  CreateCommitmentSchema,
} from "@/types/schemas";

interface SponsorCommitmentItem {
  id: string;
  tier: "TITLE" | "PLATINUM" | "GOLD" | "SILVER" | "BRONZE" | "IN_KIND" | "COMMUNITY";
  amount: string | number;
  currency: string;
  deliverables: string | null;
  status: "PROPOSED" | "AGREED" | "FULFILLED" | "CANCELLED";
  agreementDate: string | null;
  notes: string | null;
}

interface SponsorItem {
  id: string;
  name: string;
  company: string;
  status: "PROSPECT" | "CONTACTED" | "IN_DISCUSSION" | "COMMITTED" | "CONFIRMED" | "DECLINED";
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  createdAt: string;
  event: {
    id: string;
    name: string;
  };
  commitments: SponsorCommitmentItem[];
}

interface SponsorsApiResponse {
  sponsors: SponsorItem[];
  summary: {
    totalSponsors: number;
    totalCommitmentsCount: number;
    totalCommittedAmount: number;
  };
  events?: Array<{ id: string; name: string }>;
}

export default function SponsorsPage() {
  const { data, loading, error, refetch } = useApi<SponsorsApiResponse>("/api/sponsors");

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSponsor, setSelectedSponsor] = useState<SponsorItem | null>(null);

  // Register Sponsor Modal state
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [sponsorForm, setSponsorForm] = useState<Partial<CreateSponsorInput>>({
    name: "",
    company: "",
    contactEmail: "",
    contactPhone: "",
    status: "PROSPECT",
    notes: "",
    eventId: "",
  });
  const [sponsorErrors, setSponsorErrors] = useState<Record<string, string>>({});
  const [isSubmittingSponsor, setIsSubmittingSponsor] = useState(false);

  // Add Commitment Modal state
  const [isCommitmentModalOpen, setIsCommitmentModalOpen] = useState(false);
  const [commitmentTargetSponsor, setCommitmentTargetSponsor] = useState<SponsorItem | null>(null);
  const [commitmentForm, setCommitmentForm] = useState<Partial<CreateCommitmentInput>>({
    tier: "SILVER",
    amount: 5000,
    currency: "USD",
    deliverables: "",
    status: "PROPOSED",
  });
  const [isSubmittingCommitment, setIsSubmittingCommitment] = useState(false);

  const handleOpenAddCommitment = (sponsor: SponsorItem) => {
    setCommitmentTargetSponsor(sponsor);
    setIsCommitmentModalOpen(true);
  };

  const handleCloseAddCommitment = () => {
    setIsCommitmentModalOpen(false);
    setCommitmentTargetSponsor(null);
  };

  const sponsors = data?.sponsors || [];
  const events = data?.events || [];

  const filteredSponsors = sponsors.filter((sp) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      sp.name.toLowerCase().includes(q) ||
      sp.company.toLowerCase().includes(q) ||
      (sp.contactEmail && sp.contactEmail.toLowerCase().includes(q))
    );
  });

  const getTierBadge = (tier: SponsorCommitmentItem["tier"]) => {
    switch (tier) {
      case "TITLE":
      case "PLATINUM":
        return <Badge variant="purple">{tier}</Badge>;
      case "GOLD":
        return <Badge variant="warning">{tier}</Badge>;
      case "SILVER":
        return <Badge variant="default">{tier}</Badge>;
      default:
        return <Badge variant="info">{tier}</Badge>;
    }
  };

  const handleRegisterSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSponsorErrors({});

    const eventId = sponsorForm.eventId || (events.length > 0 ? events[0].id : undefined);
    if (!eventId) {
      setSponsorErrors({ eventId: "Please create or select an event first" });
      return;
    }

    const payload = { ...sponsorForm, eventId };
    const validation = CreateSponsorSchema.safeParse(payload);
    if (!validation.success) {
      const errMap: Record<string, string> = {};
      validation.error.errors.forEach((err) => {
        if (err.path[0]) errMap[err.path[0].toString()] = err.message;
      });
      setSponsorErrors(errMap);
      return;
    }

    setIsSubmittingSponsor(true);
    try {
      const res = await fetch("/api/sponsors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setIsRegisterOpen(false);
        setSponsorForm({
          name: "",
          company: "",
          contactEmail: "",
          contactPhone: "",
          status: "PROSPECT",
          notes: "",
          eventId: "",
        });
        await refetch();
      } else {
        setSponsorErrors({ submit: json.error?.message || "Failed to register sponsor" });
      }
    } catch {
      setSponsorErrors({ submit: "Network error while registering sponsor" });
    } finally {
      setIsSubmittingSponsor(false);
    }
  };

  const handleAddCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSponsor = commitmentTargetSponsor || selectedSponsor;
    if (!targetSponsor) return;

    const payload = {
      ...commitmentForm,
      sponsorId: targetSponsor.id,
      eventId: targetSponsor.event.id,
    };

    const validation = CreateCommitmentSchema.safeParse(payload);
    if (!validation.success) {
      alert("Invalid commitment data: " + validation.error.errors[0].message);
      return;
    }

    setIsSubmittingCommitment(true);
    try {
      const res = await fetch("/api/sponsors/commitments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        handleCloseAddCommitment();
        setCommitmentForm({
          tier: "SILVER",
          amount: 5000,
          currency: "USD",
          deliverables: "",
          status: "PROPOSED",
        });
        await refetch();
        // Update selected sponsor view
        const sponsorRes = await fetch(`/api/sponsors/${targetSponsor.id}`);
        const sponsorJson = await sponsorRes.json();
        if (sponsorJson.success) {
          setSelectedSponsor(sponsorJson.data.sponsor);
        }
      } else {
        alert(json.error?.message || "Failed to create commitment");
      }
    } catch {
      alert("Network error while creating commitment");
    } finally {
      setIsSubmittingCommitment(false);
    }
  };

  const handleUpdateCommitmentStatus = async (commitmentId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/sponsors/commitments/${commitmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        await refetch();
        if (selectedSponsor) {
          const sponsorRes = await fetch(`/api/sponsors/${selectedSponsor.id}`);
          const sponsorJson = await sponsorRes.json();
          if (sponsorJson.success) {
            setSelectedSponsor(sponsorJson.data.sponsor);
          }
        }
      }
    } catch {
      alert("Failed to update commitment status");
    }
  };

  const handleDeleteSponsor = async (id: string) => {
    if (!confirm("Are you sure you want to delete this sponsor and all associated commitments?")) return;
    try {
      const res = await fetch(`/api/sponsors/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setSelectedSponsor(null);
        await refetch();
      } else {
        alert(json.error?.message || "Failed to delete sponsor");
      }
    } catch {
      alert("Network error while deleting sponsor");
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Sponsors & Commitment Management
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Track partner commitments, funding deliverables, and agreement fulfillment in one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsRegisterOpen(true)}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            Register Sponsor
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
          <CardSkeleton />
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <ErrorState
          title="Could not load sponsors"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">
                  Total Sponsors
                </p>
                <p className="text-2xl font-bold text-surface-900">{data.summary.totalSponsors}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Tracked across events</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">
                  Committed Funding
                </p>
                <p className="text-2xl font-bold text-surface-900">
                  ${Number(data.summary.totalCommittedAmount || 0).toLocaleString()}
                </p>
                <p className="text-[10px] text-surface-400 mt-0.5">Sum of agreed tiers</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">
                  Active Commitments
                </p>
                <p className="text-2xl font-bold text-surface-900">
                  {data.summary.totalCommitmentsCount}
                </p>
                <p className="text-[10px] text-surface-400 mt-0.5">Deliverable contracts</p>
              </div>
            </Card>
          </div>

          {/* Sponsors List */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 pb-3 border-b border-surface-100">
              <div>
                <h3 className="text-base font-semibold text-surface-900">Partner Roster</h3>
                <p className="text-xs text-surface-500 mt-0.5">
                  Click on any sponsor to inspect commitments, contact representatives, and deliverable fulfillment.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-surface-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search sponsors..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>

            {filteredSponsors.length > 0 ? (
              <div className="divide-y divide-surface-100">
                {filteredSponsors.map((sp) => {
                  const totalCommitted = sp.commitments.reduce(
                    (sum, c) => sum + Number(c.amount || 0),
                    0
                  );
                  return (
                    <div
                      key={sp.id}
                      onClick={() => setSelectedSponsor(sp)}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-surface-900">{sp.company}</h4>
                          <span className="text-xs text-surface-500">({sp.name})</span>
                          <Badge variant="info" size="sm" dot>
                            {sp.status}
                          </Badge>
                          {sp.commitments.map((c) => (
                            <span key={c.id}>{getTierBadge(c.tier)}</span>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-surface-500">
                          <span>Event: {sp.event.name}</span>
                          {sp.contactEmail && (
                            <span className="flex items-center gap-1">
                              <Mail className="w-3 h-3 text-surface-400" />
                              {sp.contactEmail}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0 self-end sm:self-auto">
                        <div className="text-right">
                          <span className="block text-sm font-bold text-emerald-600">
                            ${totalCommitted.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-surface-400">
                            {sp.commitments.length} Commitment(s)
                          </span>
                        </div>
                        <span className="text-xs text-brand-600 font-medium hidden sm:flex items-center gap-1">
                          Details <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={Building2}
                title="No Sponsors Registered"
                description={
                  searchQuery
                    ? `No sponsors matched search query "${searchQuery}".`
                    : "Sponsor directory is currently empty. Register your first partner manually or let the Communication Agent ingest agreements automatically."
                }
                actionText="Register First Sponsor"
                onAction={() => setIsRegisterOpen(true)}
                endpoint="/api/sponsors"
              />
            )}
          </Card>
        </>
      )}

      {/* Register Sponsor Modal */}
      <Modal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        title="Register Sponsor Organization"
        description="Add a sponsoring partner company and assign them to an event."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsRegisterOpen(false)} disabled={isSubmittingSponsor}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleRegisterSponsor} isLoading={isSubmittingSponsor}>
              Register Sponsor
            </Button>
          </>
        }
      >
        <form onSubmit={handleRegisterSponsor} className="space-y-4">
          {sponsorErrors.submit && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
              {sponsorErrors.submit}
            </div>
          )}

          {events.length > 0 && (
            <FormField label="Associated Event" required error={sponsorErrors.eventId}>
              <Select
                value={sponsorForm.eventId || (events[0]?.id ?? "")}
                onChange={(e) => setSponsorForm((prev) => ({ ...prev, eventId: e.target.value }))}
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Company Name" required error={sponsorErrors.company}>
              <Input
                placeholder="e.g. Stripe, Google Cloud"
                value={sponsorForm.company || ""}
                onChange={(e) => setSponsorForm((prev) => ({ ...prev, company: e.target.value }))}
              />
            </FormField>

            <FormField label="Contact Person" required error={sponsorErrors.name}>
              <Input
                placeholder="e.g. Alex Rivera"
                value={sponsorForm.name || ""}
                onChange={(e) => setSponsorForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Contact Email" error={sponsorErrors.contactEmail}>
              <Input
                type="email"
                placeholder="sponsor@company.com"
                value={sponsorForm.contactEmail || ""}
                onChange={(e) => setSponsorForm((prev) => ({ ...prev, contactEmail: e.target.value }))}
              />
            </FormField>

            <FormField label="Status">
              <Select
                value={sponsorForm.status}
                onChange={(e) => setSponsorForm((prev) => ({ ...prev, status: e.target.value as CreateSponsorInput["status"] }))}
              >
                <option value="PROSPECT">Prospect</option>
                <option value="CONTACTED">Contacted</option>
                <option value="IN_DISCUSSION">In Discussion</option>
                <option value="COMMITTED">Committed</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="DECLINED">Declined</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Notes">
            <Textarea
              rows={2}
              placeholder="Interest tier, booth size requests, keynote aspirations..."
              value={sponsorForm.notes || ""}
              onChange={(e) => setSponsorForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Add Commitment Modal */}
      <Modal
        isOpen={isCommitmentModalOpen}
        onClose={handleCloseAddCommitment}
        title={`Add Commitment Contract for ${commitmentTargetSponsor?.company || selectedSponsor?.company || "Sponsor"}`}
        description="File an agreed or proposed tier sponsorship agreement."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={handleCloseAddCommitment} disabled={isSubmittingCommitment}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAddCommitment} isLoading={isSubmittingCommitment}>
              Save Commitment
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddCommitment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Sponsorship Tier" required>
              <Select
                value={commitmentForm.tier}
                onChange={(e) => setCommitmentForm((prev) => ({ ...prev, tier: e.target.value as CreateCommitmentInput["tier"] }))}
              >
                <option value="TITLE">Title Tier</option>
                <option value="PLATINUM">Platinum Tier</option>
                <option value="GOLD">Gold Tier</option>
                <option value="SILVER">Silver Tier</option>
                <option value="BRONZE">Bronze Tier</option>
                <option value="IN_KIND">In-Kind Tier</option>
                <option value="COMMUNITY">Community Partner</option>
              </Select>
            </FormField>

            <FormField label="Committed Amount ($)" required>
              <Input
                type="number"
                placeholder="10000"
                value={commitmentForm.amount || ""}
                onChange={(e) => setCommitmentForm((prev) => ({ ...prev, amount: Number(e.target.value) }))}
              />
            </FormField>
          </div>

          <FormField label="Contract Deliverables">
            <Textarea
              rows={3}
              placeholder="e.g. 10x10 Booth Space, 2 Keynote Passes, Logo on main stage lanyard..."
              value={commitmentForm.deliverables || ""}
              onChange={(e) => setCommitmentForm((prev) => ({ ...prev, deliverables: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Sponsor Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedSponsor)}
        onClose={() => setSelectedSponsor(null)}
        title={selectedSponsor?.company}
        subtitle={`Primary Contact: ${selectedSponsor?.name}`}
        width="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              size="sm"
              variant="destructive"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => selectedSponsor && handleDeleteSponsor(selectedSponsor.id)}
            >
              Delete Sponsor
            </Button>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => selectedSponsor && handleOpenAddCommitment(selectedSponsor)}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                Add Commitment
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSelectedSponsor(null)}>
                Close
              </Button>
            </div>
          </div>
        }
      >
        {selectedSponsor && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <Badge variant="info" size="md" dot>
                Status: {selectedSponsor.status}
              </Badge>
              <span className="text-xs text-surface-500">
                Event: {selectedSponsor.event.name}
              </span>
            </div>

            {/* Contact Information */}
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Point of Contact
              </span>
              <div className="p-3 bg-surface-50 rounded-xl border border-surface-200 space-y-1.5 text-xs text-surface-700">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-surface-900">{selectedSponsor.contactName || selectedSponsor.name}</span>
                </div>
                {selectedSponsor.contactEmail && (
                  <div className="flex items-center gap-2 text-surface-600">
                    <Mail className="w-3.5 h-3.5 text-surface-400" />
                    <span>{selectedSponsor.contactEmail}</span>
                  </div>
                )}
                {selectedSponsor.contactPhone && (
                  <div className="flex items-center gap-2 text-surface-600">
                    <Phone className="w-3.5 h-3.5 text-surface-400" />
                    <span>{selectedSponsor.contactPhone}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Commitment History */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider">
                  Commitment Contracts & Deliverables
                </span>
                <span className="text-xs text-emerald-600 font-bold">
                  Total: $
                  {selectedSponsor.commitments
                    .reduce((sum, c) => sum + Number(c.amount || 0), 0)
                    .toLocaleString()}
                </span>
              </div>

              {selectedSponsor.commitments.length > 0 ? (
                <div className="space-y-3">
                  {selectedSponsor.commitments.map((c) => (
                    <div key={c.id} className="p-4 bg-white rounded-xl border border-surface-200 shadow-xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {getTierBadge(c.tier)}
                          <span className="text-xs font-bold text-surface-900">
                            ${Number(c.amount).toLocaleString()} {c.currency}
                          </span>
                        </div>
                        <Badge variant={c.status === "FULFILLED" ? "success" : "info"} size="sm">
                          {c.status}
                        </Badge>
                      </div>

                      {c.deliverables && (
                        <div>
                          <span className="text-[10px] font-semibold text-surface-400 uppercase block mb-0.5">
                            Deliverables:
                          </span>
                          <p className="text-xs text-surface-600">{c.deliverables}</p>
                        </div>
                      )}

                      {/* Status changer buttons */}
                      <div className="flex items-center gap-1.5 pt-2 border-t border-surface-100 text-[11px]">
                        <span className="text-surface-400 mr-1">Status:</span>
                        {(["PROPOSED", "AGREED", "FULFILLED", "CANCELLED"] as const).map((st) => (
                          <button
                            key={st}
                            disabled={c.status === st}
                            onClick={() => handleUpdateCommitmentStatus(c.id, st)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border transition ${
                              c.status === st
                                ? "bg-brand-600 text-white border-brand-600"
                                : "bg-surface-50 text-surface-600 border-surface-200 hover:bg-surface-100"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 bg-surface-50 rounded-xl border border-dashed border-surface-200 text-center text-xs text-surface-500">
                  <p className="mb-3">No commitments filed yet.</p>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() => selectedSponsor && handleOpenAddCommitment(selectedSponsor)}
                  >
                    Add First Commitment
                  </Button>
                </div>
              )}
            </div>

            {selectedSponsor.notes && (
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Internal Notes
                </span>
                <p className="text-xs text-surface-700 bg-surface-50 p-3 rounded-lg border border-surface-200 leading-relaxed">
                  {selectedSponsor.notes}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
