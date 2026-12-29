"use client";

import { useState } from "react";
import {
  CalendarCheck,
  AlertTriangle,
  Clock,
  ArrowRight,
  Kanban,
  List,
  GitBranch,
  ShieldAlert,
  Calendar,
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
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { CreateTaskInput, CreateTaskSchema } from "@/types/schemas";

interface TaskDependencyItem {
  id: string;
  type: string;
  dependsOnTask: {
    id: string;
    title: string;
    status: string;
  };
}

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "TODO" | "IN_PROGRESS" | "WAITING_APPROVAL" | "DONE" | "BLOCKED";
  deadline: string | null;
  assignedTo: string | null;
  requiresApproval: boolean;
  event: {
    id: string;
    name: string;
  };
  dependencies?: TaskDependencyItem[];
}

interface PlanItem {
  id: string;
  title: string;
  goal: string;
  summary: string | null;
  status: string;
  createdAt: string;
  _count?: {
    tasks: number;
  };
}

interface PlanningApiResponse {
  plans: PlanItem[];
  tasks: TaskItem[];
  events?: Array<{ id: string; name: string }>;
}

export default function PlanningPage() {
  const { data, loading, error, refetch } = useApi<PlanningApiResponse>("/api/planning");

  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanItem | null>(null);

  // Create Task Modal state
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [taskData, setTaskData] = useState<Partial<CreateTaskInput>>({
    title: "",
    description: "",
    priority: "MEDIUM",
    status: "TODO",
    deadline: "",
    requiresApproval: false,
    eventId: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const tasks = data?.tasks || [];
  const plans = data?.plans || [];
  const events = data?.events || [];

  const boardColumns: Array<{ status: TaskItem["status"]; title: string; color: string }> = [
    { status: "TODO", title: "Backlog / To-Do", color: "border-surface-300" },
    { status: "IN_PROGRESS", title: "In Progress", color: "border-blue-300" },
    { status: "WAITING_APPROVAL", title: "Waiting Human Approval", color: "border-amber-300" },
    { status: "DONE", title: "Completed & Verified", color: "border-emerald-300" },
  ];

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const eventId = taskData.eventId || (events.length > 0 ? events[0].id : undefined);
    if (!eventId) {
      setFormErrors({ eventId: "Please select or create an event first" });
      return;
    }

    const payload = { ...taskData, eventId };
    const validation = CreateTaskSchema.safeParse(payload);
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
      const res = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setIsCreateTaskOpen(false);
        setTaskData({
          title: "",
          description: "",
          priority: "MEDIUM",
          status: "TODO",
          deadline: "",
          requiresApproval: false,
          eventId: "",
        });
        await refetch();
      } else {
        setFormErrors({ submit: json.error?.message || "Failed to create task" });
      }
    } catch {
      setFormErrors({ submit: "Network error while creating task" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (taskId: string, newStatus: TaskItem["status"]) => {
    setIsUpdatingStatus(true);
    try {
      const res = await fetch(`/api/planning/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        if (selectedTask && selectedTask.id === taskId) {
          setSelectedTask({ ...selectedTask, status: newStatus });
        }
        await refetch();
      }
    } catch {
      alert("Failed to update task status");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!confirm("Are you sure you want to delete this task?")) return;
    try {
      const res = await fetch(`/api/planning/tasks/${taskId}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setSelectedTask(null);
        await refetch();
      }
    } catch {
      alert("Network error while deleting task");
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Planning & Task Management
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Execution roadmaps, prioritized tasks, and dependency tracking architected by the Planning Agent.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsCreateTaskOpen(true)}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            Create Task
          </Button>
          <div className="inline-flex items-center rounded-lg border border-surface-200 bg-surface-100 p-1">
            <button
              onClick={() => setViewMode("list")}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition ${
                viewMode === "list" ? "bg-white text-surface-900 shadow-xs" : "text-surface-600 hover:text-surface-900"
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              onClick={() => setViewMode("board")}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition ${
                viewMode === "board" ? "bg-white text-surface-900 shadow-xs" : "text-surface-600 hover:text-surface-900"
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
          </div>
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
          title="Could not load planning tasks"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <>
          {/* Active Plans Section */}
          {plans.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((p) => (
                <Card key={p.id} hoverable onClick={() => setSelectedPlan(p)}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-brand-600 uppercase tracking-wider">
                      Operational Plan
                    </span>
                    <Badge variant="info" size="sm">
                      {p.status}
                    </Badge>
                  </div>
                  <h3 className="text-sm font-bold text-surface-900">{p.title}</h3>
                  <p className="text-xs text-surface-500 line-clamp-2 mt-1 mb-3">{p.goal}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-surface-100 text-[11px] text-surface-500">
                    <span>{p._count?.tasks ?? 0} Subtasks</span>
                    <span className="text-brand-600 flex items-center gap-1">
                      Details <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* LIST VIEW */}
          {viewMode === "list" && (
            <Card>
              <CardHeader
                title="Operational Task Backlog"
                description="Prioritized tasks generated from goals, incoming sponsor requests, and event deadlines."
              />
              {tasks.length > 0 ? (
                <div className="divide-y divide-surface-100">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-surface-900">{task.title}</h4>
                          <Badge
                            variant={
                              task.priority === "CRITICAL"
                                ? "error"
                                : task.priority === "HIGH"
                                ? "warning"
                                : "default"
                            }
                            size="sm"
                          >
                            {task.priority}
                          </Badge>
                          {task.requiresApproval && (
                            <span className="flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              <ShieldAlert className="w-3 h-3" /> Approval Required
                            </span>
                          )}
                          {task.dependencies && task.dependencies.length > 0 && (
                            <span className="flex items-center gap-1 text-[10px] text-surface-600 bg-surface-100 px-2 py-0.5 rounded">
                              <GitBranch className="w-3 h-3" /> {task.dependencies.length} Prerequisite(s)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-surface-500">
                          Event: {task.event.name} {task.description ? `• ${task.description}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                        {task.deadline && (
                          <span className="text-xs text-surface-500 flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-surface-400" />
                            {new Date(task.deadline).toLocaleDateString()}
                          </span>
                        )}
                        <Badge
                          variant={task.status === "DONE" ? "success" : "info"}
                          size="sm"
                          dot
                        >
                          {task.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={CalendarCheck}
                  title="Task Board Clear"
                  description="No tasks are currently recorded in the database. Create a task manually or let the Planning Agent generate them from event goals."
                  actionText="Create First Task"
                  onAction={() => setIsCreateTaskOpen(true)}
                  endpoint="/api/planning"
                />
              )}
            </Card>
          )}

          {/* BOARD / KANBAN VIEW */}
          {viewMode === "board" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {boardColumns.map((col) => {
                const columnTasks = tasks.filter((t) => t.status === col.status);
                return (
                  <div key={col.status} className="space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b-2 border-surface-200">
                      <span className="text-xs font-bold text-surface-800">{col.title}</span>
                      <span className="text-xs text-surface-400 font-mono">({columnTasks.length})</span>
                    </div>

                    <div className="space-y-2 min-h-[300px]">
                      {columnTasks.length > 0 ? (
                        columnTasks.map((t) => (
                          <Card
                            key={t.id}
                            hoverable
                            onClick={() => setSelectedTask(t)}
                            className="p-3 bg-white"
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <Badge
                                variant={
                                  t.priority === "CRITICAL"
                                    ? "error"
                                    : t.priority === "HIGH"
                                    ? "warning"
                                    : "default"
                                }
                                size="sm"
                              >
                                {t.priority}
                              </Badge>
                              {t.requiresApproval && (
                                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                              )}
                            </div>
                            <h4 className="text-xs font-semibold text-surface-900 leading-snug">
                              {t.title}
                            </h4>
                            <p className="text-[11px] text-surface-500 mt-1 line-clamp-2">
                              {t.description || t.event.name}
                            </p>
                            {t.deadline && (
                              <div className="flex items-center gap-1 text-[10px] text-surface-400 mt-2 pt-2 border-t border-surface-100">
                                <Clock className="w-3 h-3" />
                                {new Date(t.deadline).toLocaleDateString()}
                              </div>
                            )}
                          </Card>
                        ))
                      ) : (
                        <div className="h-28 rounded-lg border border-dashed border-surface-200 flex items-center justify-center text-[11px] text-surface-400">
                          No tasks in {col.title}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create Task Modal */}
      <Modal
        isOpen={isCreateTaskOpen}
        onClose={() => setIsCreateTaskOpen(false)}
        title="Create Operational Task"
        description="Add a task with priority, deadline, and approval requirements."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsCreateTaskOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateTask} isLoading={isSubmitting}>
              Create Task
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          {formErrors.submit && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
              {formErrors.submit}
            </div>
          )}

          {events.length > 0 && (
            <FormField label="Assign to Event" required error={formErrors.eventId}>
              <Select
                value={taskData.eventId || (events[0]?.id ?? "")}
                onChange={(e) => setTaskData((prev) => ({ ...prev, eventId: e.target.value }))}
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <FormField label="Task Title" required error={formErrors.title}>
            <Input
              placeholder="e.g. Confirm keynote speaker AV requirements"
              value={taskData.title || ""}
              onChange={(e) => setTaskData((prev) => ({ ...prev, title: e.target.value }))}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Priority" required>
              <Select
                value={taskData.priority}
                onChange={(e) => setTaskData((prev) => ({ ...prev, priority: e.target.value as CreateTaskInput["priority"] }))}
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </Select>
            </FormField>

            <FormField label="Status" required>
              <Select
                value={taskData.status}
                onChange={(e) => setTaskData((prev) => ({ ...prev, status: e.target.value as CreateTaskInput["status"] }))}
              >
                <option value="TODO">To-Do</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="WAITING_APPROVAL">Waiting Approval</option>
                <option value="DONE">Done</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Deadline Date" error={formErrors.deadline}>
            <Input
              type="date"
              value={taskData.deadline || ""}
              onChange={(e) => setTaskData((prev) => ({ ...prev, deadline: e.target.value }))}
            />
          </FormField>

          <FormField label="Task Description" error={formErrors.description}>
            <Textarea
              rows={3}
              placeholder="Add scope details or prerequisites for this task..."
              value={taskData.description || ""}
              onChange={(e) => setTaskData((prev) => ({ ...prev, description: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Task Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.title}
        subtitle={`Event: ${selectedTask?.event.name}`}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              size="sm"
              variant="destructive"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => selectedTask && handleDeleteTask(selectedTask.id)}
            >
              Delete Task
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setSelectedTask(null)}>
              Close
            </Button>
          </div>
        }
      >
        {selectedTask && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Badge variant="info" size="md" dot>
                {selectedTask.status}
              </Badge>
              <Badge
                variant={selectedTask.priority === "CRITICAL" ? "error" : "warning"}
                size="md"
              >
                {selectedTask.priority} Priority
              </Badge>
            </div>

            {/* Quick Status Updater */}
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Move Task Status
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(["TODO", "IN_PROGRESS", "WAITING_APPROVAL", "DONE"] as const).map((st) => (
                  <button
                    key={st}
                    disabled={isUpdatingStatus || selectedTask.status === st}
                    onClick={() => handleUpdateStatus(selectedTask.id, st)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                      selectedTask.status === st
                        ? "bg-brand-600 text-white border-brand-600"
                        : "bg-surface-50 text-surface-700 border-surface-200 hover:bg-surface-100"
                    }`}
                  >
                    {st.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Description & Scope
              </span>
              <p className="text-xs text-surface-700 leading-relaxed bg-surface-50 p-3 rounded-lg border border-surface-200">
                {selectedTask.description || "No detailed description provided."}
              </p>
            </div>

            {selectedTask.requiresApproval && (
              <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-900">
                  This task involves external side-effects or sensitive database updates and strictly requires human organizer authorization before Execution Agent can dispatch.
                </p>
              </div>
            )}

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Prerequisites & Task Dependencies
              </span>
              {selectedTask.dependencies && selectedTask.dependencies.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedTask.dependencies.map((dep) => (
                    <div
                      key={dep.id}
                      className="p-2.5 rounded-lg border border-surface-200 flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-surface-800">{dep.dependsOnTask.title}</span>
                      <Badge variant="default" size="sm">
                        {dep.dependsOnTask.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-surface-400 italic">No blocking dependencies.</p>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Plan Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedPlan)}
        onClose={() => setSelectedPlan(null)}
        title={selectedPlan?.title}
        subtitle="Strategic Goal Plan"
        footer={
          <Button size="sm" variant="secondary" onClick={() => setSelectedPlan(null)}>
            Close
          </Button>
        }
      >
        {selectedPlan && (
          <div className="space-y-4">
            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Objective / Goal
              </span>
              <p className="text-xs text-surface-800 bg-surface-50 p-3 rounded-lg border border-surface-200">
                {selectedPlan.goal}
              </p>
            </div>
            {selectedPlan.summary && (
              <div>
                <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                  Executive Summary
                </span>
                <p className="text-xs text-surface-600 leading-relaxed">{selectedPlan.summary}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
