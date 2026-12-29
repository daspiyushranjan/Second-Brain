/**
 * SECOND BRAIN - AGENT SYSTEM CONTRACTS & TYPES
 * Defines the shared contracts, inputs, outputs, and status types for all 6 specialized agents.
 * 
 * NOTE: These agents are scaffolded interfaces and type definitions for Loop 1.
 * Actual intelligence and tool logic are implemented in subsequent loops.
 */

export type AgentName =
  | "coordinator"
  | "communication"
  | "knowledge"
  | "planning"
  | "execution"
  | "verification";

export type AgentStatus =
  | "idle"
  | "running"
  | "waiting_approval"
  | "completed"
  | "failed";

export interface AgentContext {
  eventId?: string;
  workflowId?: string;
  triggeredBy?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface AgentResult<TOutput = unknown> {
  agentName: AgentName;
  status: AgentStatus;
  output?: TOutput;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  requiresApproval?: boolean;
  approvalDetails?: {
    actionType: string;
    description: string;
    payload: unknown;
  };
  executedAt: string;
  completedAt?: string;
}

export interface BaseAgent<TInput = unknown, TOutput = unknown> {
  readonly name: AgentName;
  readonly description: string;
  execute(input: TInput, context: AgentContext): Promise<AgentResult<TOutput>>;
}

// -----------------------------------------------------------------------------
// 1. Coordinator Agent Types
// -----------------------------------------------------------------------------
export interface CoordinatorInput {
  instruction?: string;
  sourceEvent?: {
    type: "incoming_email" | "user_request" | "sponsor_update" | "scheduled_check";
    payload: unknown;
  };
}

export interface WorkflowStepResult {
  stepId: string;
  agentName: AgentName;
  status: AgentStatus;
  summary: string;
  output?: unknown;
}

export interface CoordinatorOutput {
  workflowId: string;
  orchestrationSummary: string;
  delegatedSteps: WorkflowStepResult[];
  overallStatus: "completed" | "waiting_human_approval" | "failed";
}

// -----------------------------------------------------------------------------
// 2. Communication Agent Types
// -----------------------------------------------------------------------------
export interface CommunicationInput {
  rawMessage: {
    messageId?: string;
    sender: string;
    subject?: string;
    body: string;
    receivedAt: string;
  };
}

export interface ExtractedCommitment {
  sponsorName?: string;
  tier?: string;
  amount?: number;
  deadline?: string;
  notes?: string;
}

export interface CommunicationOutput {
  extractedEntities: {
    senderName?: string;
    sponsorsMentioned: string[];
    deadlines: string[];
    requests: string[];
    actionItems: string[];
    commitments: ExtractedCommitment[];
  };
  suggestedReply?: {
    subject: string;
    body: string;
    needsHumanApproval: true; // Communication Agent must NEVER send without approval
  };
}

// -----------------------------------------------------------------------------
// 3. Knowledge Agent Types (RAG & Semantic Retrieval)
// -----------------------------------------------------------------------------
export interface KnowledgeInput {
  query: string;
  filterByEventId?: string;
  similarityThreshold?: number;
  topK?: number;
}

export interface RetrievedChunk {
  documentId: string;
  title: string;
  content: string;
  score: number;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeOutput {
  relevantChunks: RetrievedChunk[];
  synthesizedAnswer?: string;
  confidenceScore: number;
}

// -----------------------------------------------------------------------------
// 4. Planning Agent Types
// -----------------------------------------------------------------------------
export interface PlanningInput {
  goal: string;
  contextData: {
    communications?: CommunicationOutput[];
    knowledgeContext?: KnowledgeOutput;
    existingTasks?: unknown[];
  };
}

export interface ProposedTask {
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  deadline?: string;
  dependencies?: string[];
  suggestedAssignee?: string;
}

export interface PlanningOutput {
  planId?: string;
  summary: string;
  proposedTasks: ProposedTask[];
  identifiedConflicts: string[];
  missingInformation: string[];
}

// -----------------------------------------------------------------------------
// 5. Execution Agent Types (Strictly Human-Approved Tasks)
// -----------------------------------------------------------------------------
export interface ExecutionInput {
  taskId: string;
  actionType: "database_write" | "calendar_event_create" | "email_send" | "sponsor_status_update";
  actionPayload: Record<string, unknown>;
  humanApprovalToken: string; // Mandatory token verifying human signed off
}

export interface ExecutionOutput {
  actionExecuted: string;
  targetService: string;
  recordId?: string;
  executionTimestamp: string;
  rawResponse: Record<string, unknown>;
  verificationPending: true; // Must be checked by Verification Agent
}

// -----------------------------------------------------------------------------
// 6. Verification Agent Types (Independent Verification & Evidence)
// -----------------------------------------------------------------------------
export interface VerificationInput {
  executionResult: ExecutionOutput;
  expectedState: {
    tableOrService: string;
    recordId: string;
    expectedFields: Record<string, unknown>;
  };
}

export interface VerificationOutput {
  verified: boolean;
  checkedAt: string;
  targetService: string;
  evidence: {
    foundData?: Record<string, unknown>;
    matchesExpected: boolean;
    discrepancies?: string[];
  };
  recoverySuggestion?: string;
}
