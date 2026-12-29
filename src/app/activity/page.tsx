"use client";

import { useState } from "react";
import {
  History,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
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

interface ActivityLogItem {
  id: string;
  agentName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  severity: "INFO" | "WARNING" | "ERROR" | "SUCCESS";
  details: Record<string, unknown> | null;
  createdAt: string;
}

interface VerificationRecordItem {
  id: string;
  actionType: string;
  targetService: string;
  recordId: string;
  agentRunId: string | null;
  status: "VERIFIED" | "FAILED" | "PENDING";
  evidence: Record<string, unknown>;
  discrepancy: Record<string, unknown> | null;
  recoverySuggestion: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

interface ActivityApiResponse {
  activityLogs: ActivityLogItem[];
  verificationRecords: VerificationRecordItem[];
}

export default function ActivityPage() {
  const { data, loading, error, refetch } = useApi<ActivityApiResponse>("/api/activity");

  const [activeTab, setActiveTab] = useState<string>("verifications");
  const [selectedVerification, setSelectedVerification] = useState<VerificationRecordItem | null>(null);
  const [selectedLog, setSelectedLog] = useState<ActivityLogItem | null>(null);

  const verificationRecords = data?.verificationRecords || [];
  const activityLogs = data?.activityLogs || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Activity & Verification History
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Complete audit trail of system operations and independent truth verification records from the Verification Agent.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            icon={<Clock className="w-3.5 h-3.5" />}
          >
            Refresh Logs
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
          title="Could not load activity records"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabList>
            <TabTrigger value="verifications" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
              Verification Proof ({verificationRecords.length})
            </TabTrigger>
            <TabTrigger value="logs" icon={<History className="w-3.5 h-3.5" />}>
              System Activity Audit ({activityLogs.length})
            </TabTrigger>
          </TabList>

          {/* TAB 1: Independent Verifications */}
          <TabContent value="verifications">
            <Card>
              <CardHeader
                title="Independent Verification Records"
                description="The Verification Agent independently audits external tool APIs and Supabase database rows to confirm executed actions succeeded."
              />
              {verificationRecords.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {verificationRecords.map((vr) => (
                    <div
                      key={vr.id}
                      onClick={() => setSelectedVerification(vr)}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                          {vr.status === "VERIFIED" ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                          ) : vr.status === "FAILED" ? (
                            <XCircle className="w-5 h-5 text-rose-600" />
                          ) : (
                            <Clock className="w-5 h-5 text-amber-600" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-semibold text-surface-900">{vr.actionType}</h4>
                            <Badge
                              variant={
                                vr.status === "VERIFIED"
                                  ? "success"
                                  : vr.status === "FAILED"
                                  ? "error"
                                  : "warning"
                              }
                              size="sm"
                            >
                              {vr.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-surface-500 mt-0.5">
                            Target Service: <span className="font-mono text-surface-700">{vr.targetService}</span> • Record: <span className="font-mono text-surface-700">{vr.recordId}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-auto text-xs">
                        <span className="text-[11px] text-surface-400">
                          {new Date(vr.createdAt).toLocaleString()}
                        </span>
                        <span className="text-brand-600 font-medium flex items-center gap-1">
                          Evidence <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={ShieldCheck}
                  title="No Verification Records Yet"
                  description="When the Execution Agent performs an organizer-approved action, the Verification Agent will independently query the target service, verify state, and log evidentiary proof here."
                  endpoint="/api/activity"
                />
              )}
            </Card>
          </TabContent>

          {/* TAB 2: System Activity Log */}
          <TabContent value="logs">
            <Card>
              <CardHeader
                title="System Operational Audit Trail"
                description="Chronological log of events, communications, agent workflows, and organizer interventions."
              />
              {activityLogs.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {activityLogs.map((log) => (
                    <div
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-surface-900">{log.action}</span>
                          <Badge
                            variant={
                              log.severity === "SUCCESS"
                                ? "success"
                                : log.severity === "ERROR"
                                ? "error"
                                : log.severity === "WARNING"
                                ? "warning"
                                : "default"
                            }
                            size="sm"
                          >
                            {log.severity}
                          </Badge>
                        </div>
                        <p className="text-xs text-surface-500">
                          Entity: <span className="font-semibold text-surface-700">{log.entityType}</span> • Agent: <span className="font-semibold text-brand-600">{log.agentName || "System"}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-auto text-xs text-surface-400">
                        <span>{new Date(log.createdAt).toLocaleString()}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-surface-400" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={History}
                  title="Audit Trail Empty"
                  description="All autonomous operations, human approvals, agent runs, and entity mutations will be chronologically recorded here for security and compliance."
                  endpoint="/api/activity"
                />
              )}
            </Card>
          </TabContent>
        </Tabs>
      )}

      {/* Verification Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedVerification)}
        onClose={() => setSelectedVerification(null)}
        title={selectedVerification?.actionType}
        subtitle={`Service: ${selectedVerification?.targetService}`}
        width="lg"
        footer={
          <Button size="sm" variant="secondary" onClick={() => setSelectedVerification(null)}>
            Close Proof
          </Button>
        }
      >
        {selectedVerification && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Badge
                variant={selectedVerification.status === "VERIFIED" ? "success" : "error"}
                size="md"
                dot
              >
                Verification: {selectedVerification.status}
              </Badge>
              <span className="text-xs text-surface-500">
                Audited: {selectedVerification.verifiedAt ? new Date(selectedVerification.verifiedAt).toLocaleString() : "Pending"}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Target Record Identifier
              </span>
              <p className="text-xs font-mono bg-surface-50 p-2.5 rounded-lg border border-surface-200 text-surface-800">
                {selectedVerification.recordId}
              </p>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Independently Verified Evidence
              </span>
              <pre className="text-xs font-mono bg-surface-900 text-surface-100 p-4 rounded-xl overflow-x-auto leading-relaxed">
                {JSON.stringify(selectedVerification.evidence || {}, null, 2)}
              </pre>
            </div>

            {selectedVerification.discrepancy && (
              <div>
                <span className="text-[11px] font-semibold text-rose-600 uppercase tracking-wider block mb-1">
                  Discrepancy Details
                </span>
                <pre className="text-xs font-mono bg-rose-50 border border-rose-200 text-rose-900 p-3 rounded-lg overflow-x-auto">
                  {JSON.stringify(selectedVerification.discrepancy, null, 2)}
                </pre>
              </div>
            )}

            {selectedVerification.recoverySuggestion && (
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Autonomous Recovery Suggestion
                </span>
                <p className="text-xs text-surface-700 bg-amber-50 p-3 rounded-lg border border-amber-200 leading-relaxed">
                  {selectedVerification.recoverySuggestion}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Activity Log Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action}
        subtitle={`Entity: ${selectedLog?.entityType}`}
        footer={
          <Button size="sm" variant="secondary" onClick={() => setSelectedLog(null)}>
            Close
          </Button>
        }
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge variant="default">{selectedLog.severity}</Badge>
              <span className="text-xs text-surface-500">
                Agent: {selectedLog.agentName || "System Core"}
              </span>
            </div>
            {selectedLog.details && (
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Log Payload Details
                </span>
                <pre className="text-xs font-mono bg-surface-50 p-3 rounded-lg border border-surface-200 overflow-x-auto">
                  {JSON.stringify(selectedLog.details, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
