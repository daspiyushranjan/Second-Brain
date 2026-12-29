"use client";

import { useState } from "react";
import {
  Bot,
  ShieldAlert,
  Cpu,
  Mail,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  Sliders,
  AlertTriangle,
  Check,
  X,
} from "lucide-react";
import {
  Card,
  CardHeader,
  Button,
  Badge,
  EmptyState,
  Drawer,
  CardSkeleton,
  ErrorState,
  Tabs,
  TabList,
  TabTrigger,
  TabContent,
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";

interface AgentItem {
  id: string;
  name: string;
  role: string;
  description: string;
  status: string;
}

interface AgentRunItem {
  id: string;
  agentName: string;
  status: string;
  triggerType: string;
  createdAt: string;
  executionDurationMs?: number | null;
}

interface ApprovalItem {
  id: string;
  requestedByAgent: string;
  actionType: string;
  description: string;
  status: string;
  createdAt: string;
}

interface AgentsApiResponse {
  agents: AgentItem[];
  recentRuns: AgentRunItem[];
  pendingApprovals: ApprovalItem[];
}

const AGENT_SPECIFICATIONS: Record<
  string,
  {
    icon: typeof Cpu;
    color: string;
    bgColor: string;
    capabilities: string[];
    safetyConstraint: string;
    inputSpec: string;
    outputSpec: string;
  }
> = {
  coordinator: {
    icon: Cpu,
    color: "text-blue-600",
    bgColor: "bg-blue-50",
    capabilities: [
      "Central triage of incoming triggers and user intents",
      "Dynamic task delegation to specialized worker agents",
      "Workflow state machine management",
      "Result synthesis and final operational reporting",
    ],
    safetyConstraint: "Maintains orchestration integrity; tracks human approval gates before delegation.",
    inputSpec: "CoordinatorInput: { instruction, sourceEvent: { type, payload } }",
    outputSpec: "CoordinatorOutput: { workflowId, orchestrationSummary, delegatedSteps, overallStatus }",
  },
  communication: {
    icon: Mail,
    color: "text-purple-600",
    bgColor: "bg-purple-50",
    capabilities: [
      "Inbound email and message entity extraction",
      "Sponsor commitments and deadline identification",
      "Contextual reply draft generation",
      "Sentiment and urgency categorization",
    ],
    safetyConstraint: "STRICT: Must NEVER send external communications without human organizer approval.",
    inputSpec: "CommunicationInput: { rawMessage: { sender, subject, body, receivedAt } }",
    outputSpec: "CommunicationOutput: { extractedEntities, suggestedReply (requiresHumanApproval: true) }",
  },
  knowledge: {
    icon: BookOpen,
    color: "text-indigo-600",
    bgColor: "bg-indigo-50",
    capabilities: [
      "Document parsing and semantic chunking",
      "Supabase pgvector embedding indexing (1536d)",
      "Hybrid RAG retrieval and relevance scoring",
      "Contextual document synthesis for agent questions",
    ],
    safetyConstraint: "Answers must originate strictly from stored documents; no hallucinated policies.",
    inputSpec: "KnowledgeInput: { query, filterByEventId, similarityThreshold, topK }",
    outputSpec: "KnowledgeOutput: { relevantChunks: [{ title, content, score }], synthesizedAnswer }",
  },
  planning: {
    icon: CalendarCheck,
    color: "text-amber-600",
    bgColor: "bg-amber-50",
    capabilities: [
      "High-level event goal decomposition into tasks",
      "Priority assignment and critical path calculation",
      "Prerequisite and blocking dependency graphing",
      "Operational conflict and missing information detection",
    ],
    safetyConstraint: "Identifies conflicts and missing prerequisites before execution scheduling.",
    inputSpec: "PlanningInput: { goal, contextData: { communications, knowledgeContext, existingTasks } }",
    outputSpec: "PlanningOutput: { proposedTasks: [{ title, priority, deadline, dependencies }], conflicts }",
  },
  execution: {
    icon: Sliders,
    color: "text-emerald-600",
    bgColor: "bg-emerald-50",
    capabilities: [
      "Authorized database entity mutations",
      "External tool and API dispatch (email sending, calendar sync)",
      "Execution transaction logging",
      "Handoff to Verification Agent for independent audit",
    ],
    safetyConstraint: "STRICT: Carries out ONLY human-approved tasks. Must never merely claim an action succeeded.",
    inputSpec: "ExecutionInput: { taskId, actionType, actionPayload, humanApprovalToken }",
    outputSpec: "ExecutionOutput: { actionExecuted, targetService, recordId, verificationPending: true }",
  },
  verification: {
    icon: ShieldCheck,
    color: "text-teal-600",
    bgColor: "bg-teal-50",
    capabilities: [
      "Direct database state inspection",
      "Independent API response and side-effect verification",
      "Evidence collection and discrepancy recording",
      "Autonomous recovery action suggestions upon mismatch",
    ],
    safetyConstraint: "Independent auditor; compares expected state against ground truth database records.",
    inputSpec: "VerificationInput: { executionResult, expectedState: { tableOrService, recordId, expectedFields } }",
    outputSpec: "VerificationOutput: { verified: boolean, targetService, evidence: { matchesExpected, discrepancies } }",
  },
};

export default function AgentsPage() {
  const { data, loading, error, refetch } = useApi<AgentsApiResponse>("/api/agents");

  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [selectedApproval, setSelectedApproval] = useState<ApprovalItem | null>(null);
  const [isDecidingApproval, setIsDecidingApproval] = useState(false);

  const handleDecideApproval = async (decision: "APPROVED" | "REJECTED") => {
    if (!selectedApproval) return;
    setIsDecidingApproval(true);
    try {
      const res = await fetch(`/api/approvals/${selectedApproval.id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (json.success) {
        setSelectedApproval(null);
        await refetch();
      } else {
        alert(json.error?.message || "Failed to submit approval decision");
      }
    } catch {
      alert("Network error while submitting approval decision");
    } finally {
      setIsDecidingApproval(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Agents Workspace
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Collaborative digital operations team: six specialized agents operating under strict safety bounds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success" dot size="md">
            All 6 Agents Online
          </Badge>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <ErrorState
          title="Could not load agents directory"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabList>
            <TabTrigger value="overview" icon={<Bot className="w-3.5 h-3.5" />}>
              Agent Team ({data.agents.length})
            </TabTrigger>
            <TabTrigger value="approvals" icon={<ShieldAlert className="w-3.5 h-3.5" />}>
              Human Approvals ({data.pendingApprovals.length})
            </TabTrigger>
            <TabTrigger value="runs" icon={<Clock className="w-3.5 h-3.5" />}>
              Run History ({data.recentRuns.length})
            </TabTrigger>
          </TabList>

          {/* TAB 1: Agent Directory Overview */}
          <TabContent value="overview">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.agents.map((agent) => {
                const spec = AGENT_SPECIFICATIONS[agent.id] || {
                  icon: Cpu,
                  color: "text-brand-600",
                  bgColor: "bg-brand-50",
                  capabilities: [],
                  safetyConstraint: "Standard agent bounds",
                };
                const Icon = spec.icon;

                return (
                  <Card
                    key={agent.id}
                    hoverable
                    onClick={() => setSelectedAgent(agent)}
                    className="flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between mb-3">
                        <div className={`w-10 h-10 rounded-xl ${spec.bgColor} ${spec.color} flex items-center justify-center`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <Badge variant="success" size="sm" dot>
                          {agent.status}
                        </Badge>
                      </div>

                      <h3 className="text-sm font-bold text-surface-900 group-hover:text-brand-600 transition">
                        {agent.name}
                      </h3>
                      <p className={`text-[11px] font-semibold ${spec.color} mb-2`}>{agent.role}</p>
                      <p className="text-xs text-surface-500 leading-relaxed mb-4 line-clamp-3">
                        {agent.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-surface-100 flex items-center justify-between text-xs">
                      <span className="text-[11px] text-surface-400 font-medium">Click to inspect spec</span>
                      <span className="text-brand-600 font-medium flex items-center gap-1">
                        Details <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </TabContent>

          {/* TAB 2: Pending Human Approvals */}
          <TabContent value="approvals">
            <Card>
              <CardHeader
                title="Human-in-the-Loop Approval Queue"
                description="High-impact actions staged by Communication and Execution agents requiring explicit sign-off."
              />
              {data.pendingApprovals.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {data.pendingApprovals.map((appr) => (
                    <div
                      key={appr.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-surface-900">{appr.actionType}</span>
                          <Badge variant="warning" size="sm">
                            Requested by {appr.requestedByAgent}
                          </Badge>
                        </div>
                        <p className="text-xs text-surface-600">{appr.description}</p>
                        <span className="text-[10px] text-surface-400">
                          Staged at: {new Date(appr.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-rose-700 border-rose-300 hover:bg-rose-50"
                          icon={<X className="w-3.5 h-3.5" />}
                          onClick={() => setSelectedApproval(appr)}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white"
                          icon={<Check className="w-3.5 h-3.5" />}
                          onClick={() => setSelectedApproval(appr)}
                        >
                          Approve
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={ShieldAlert}
                  title="Approval Queue Clean"
                  description="No high-impact actions are currently pending organizer sign-off. As agents propose external emails or database commits, authorization cards will appear here."
                  endpoint="/api/agents"
                />
              )}
            </Card>
          </TabContent>

          {/* TAB 3: Recent Runs */}
          <TabContent value="runs">
            <Card>
              <CardHeader
                title="Agent Execution History"
                description="Chronological telemetry of agent runs, trigger origins, and durations."
              />
              {data.recentRuns.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {data.recentRuns.map((run) => (
                    <div key={run.id} className="py-3 flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-surface-900">{run.agentName}</span>
                          <Badge variant="default" size="sm">
                            {run.triggerType}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-surface-400">
                          {new Date(run.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {run.executionDurationMs && (
                          <span className="text-[11px] text-surface-500 font-mono">
                            {run.executionDurationMs}ms
                          </span>
                        )}
                        <Badge
                          variant={run.status === "COMPLETED" ? "success" : "default"}
                          size="sm"
                        >
                          {run.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={Clock}
                  title="No Agent Runs Recorded Yet"
                  description="When triggers (emails, schedule checks, user goals) occur, autonomous agent execution traces will be recorded here."
                  endpoint="/api/agents"
                />
              )}
            </Card>
          </TabContent>
        </Tabs>
      )}

      {/* Agent Detail Inspection Drawer */}
      <Drawer
        isOpen={Boolean(selectedAgent)}
        onClose={() => setSelectedAgent(null)}
        title={selectedAgent?.name}
        subtitle={selectedAgent?.role}
        footer={
          <Button size="sm" variant="secondary" onClick={() => setSelectedAgent(null)}>
            Close Inspector
          </Button>
        }
      >
        {selectedAgent && (() => {
          const spec = AGENT_SPECIFICATIONS[selectedAgent.id];
          return (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Agent Purpose & Role
                </span>
                <p className="text-xs text-surface-700 leading-relaxed bg-surface-50 p-3 rounded-lg border border-surface-200">
                  {selectedAgent.description}
                </p>
              </div>

              {spec && (
                <>
                  <div>
                    <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                      Core Autonomous Capabilities
                    </span>
                    <ul className="space-y-1.5">
                      {spec.capabilities.map((cap, i) => (
                        <li key={i} className="text-xs text-surface-700 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-brand-600 shrink-0 mt-0.5" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                      Safety & Human-in-the-Loop Constraint
                    </span>
                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <p className="text-xs text-amber-900 leading-relaxed">{spec.safetyConstraint}</p>
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                      TypeScript Interface Contract
                    </span>
                    <div className="bg-surface-900 text-surface-100 p-3 rounded-lg text-[11px] font-mono space-y-2 overflow-x-auto">
                      <div>
                        <span className="text-brand-300">{"// Input Contract"}</span>
                        <p>{spec.inputSpec}</p>
                      </div>
                      <div>
                        <span className="text-emerald-300">{"// Output Contract"}</span>
                        <p>{spec.outputSpec}</p>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </Drawer>

      {/* Approval Action Modal Placeholder for Loops 4-5 */}
      <Drawer
        isOpen={Boolean(selectedApproval)}
        onClose={() => setSelectedApproval(null)}
        title={selectedApproval?.actionType}
        subtitle={`Requested by Agent: ${selectedApproval?.requestedByAgent}`}
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button
              size="sm"
              variant="outline"
              className="text-rose-700 border-rose-300 hover:bg-rose-50"
              disabled={isDecidingApproval}
              onClick={() => handleDecideApproval("REJECTED")}
            >
              Confirm Rejection
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              isLoading={isDecidingApproval}
              onClick={() => handleDecideApproval("APPROVED")}
            >
              Sign & Authorize Execution
            </Button>
          </div>
        }
      >
        {selectedApproval && (
          <div className="space-y-4">
            <div className="p-3 bg-surface-50 rounded-lg border border-surface-200 text-xs text-surface-700">
              <span className="font-semibold block text-surface-900 mb-1">Staged Action Description:</span>
              <p>{selectedApproval.description}</p>
            </div>
            <div className="p-3 bg-brand-50 rounded-lg border border-brand-200 text-xs text-brand-800">
              <span className="font-semibold block mb-1">Human-in-the-Loop Protocol:</span>
              Once authorized, the Execution Agent will carry out the task and pass results to the Verification Agent for independent verification.
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
