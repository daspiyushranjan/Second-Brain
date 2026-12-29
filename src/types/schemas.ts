import { z } from "zod";

// -----------------------------------------------------------------------------
// 1. Events Schemas
// -----------------------------------------------------------------------------
export const CreateEventSchema = z.object({
  name: z.string().min(2, "Event name must be at least 2 characters"),
  slug: z
    .string()
    .min(2, "Slug must be at least 2 characters")
    .regex(/^[a-z0-9-]+$/, "Slug must only contain lowercase letters, numbers, and hyphens"),
  description: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  status: z.enum(["PLANNING", "ACTIVE", "COMPLETED", "ARCHIVED"]).default("PLANNING"),
});

export const UpdateEventSchema = CreateEventSchema.partial();
export type CreateEventInput = z.infer<typeof CreateEventSchema>;
export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;

// -----------------------------------------------------------------------------
// 2. Communications Schemas
// -----------------------------------------------------------------------------
export const CreateCommunicationSchema = z.object({
  sender: z.string().min(3, "Sender must be at least 3 characters (e.g. email or name)"),
  recipient: z.string().default("events@secondbrain.app"),
  subject: z.string().optional().nullable(),
  body: z.string().min(5, "Message body must be at least 5 characters"),
  channel: z.enum(["EMAIL", "MESSAGE", "SLACK", "WEBHOOK"]).default("EMAIL"),
  direction: z.enum(["INBOUND", "OUTBOUND"]).default("INBOUND"),
  eventId: z.string().uuid().optional().nullable(),
  sponsorId: z.string().uuid().optional().nullable(),
  extractedData: z.record(z.any()).optional().nullable(),
});

export const UpdateCommunicationStatusSchema = z.object({
  status: z.enum(["RECEIVED", "PROCESSED", "REPLIED", "ARCHIVED"]),
  approvalDecision: z.enum(["APPROVED", "REJECTED"]).optional(),
  decisionReason: z.string().optional(),
});

export type CreateCommunicationInput = z.infer<typeof CreateCommunicationSchema>;
export type UpdateCommunicationStatusInput = z.infer<typeof UpdateCommunicationStatusSchema>;

// -----------------------------------------------------------------------------
// 3. Knowledge Base & Document Schemas
// -----------------------------------------------------------------------------
export const UploadDocumentSchema = z.object({
  title: z.string().min(2, "Document title must be at least 2 characters"),
  fileType: z.string().default("markdown"),
  rawText: z.string().min(10, "Document content must be at least 10 characters"),
  eventId: z.string().uuid().optional().nullable(),
});

export type UploadDocumentInput = z.infer<typeof UploadDocumentSchema>;

// -----------------------------------------------------------------------------
// 4. Planning & Task Schemas
// -----------------------------------------------------------------------------
export const CreateTaskSchema = z.object({
  title: z.string().min(2, "Task title must be at least 2 characters"),
  description: z.string().optional().nullable(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  status: z.enum(["TODO", "IN_PROGRESS", "WAITING_APPROVAL", "DONE", "BLOCKED"]).default("TODO"),
  deadline: z.string().optional().nullable(),
  assignedTo: z.string().optional().nullable(),
  requiresApproval: z.boolean().default(false),
  eventId: z.string().uuid("A valid Event ID is required for task creation"),
  planId: z.string().uuid().optional().nullable(),
});

export const UpdateTaskSchema = CreateTaskSchema.partial().omit({ eventId: true });

export const CreateTaskDependencySchema = z.object({
  taskId: z.string().uuid("Task ID is required"),
  dependsOnTaskId: z.string().uuid("Depends-on Task ID is required"),
  type: z.enum(["BLOCKS", "RELIES_ON"]).default("BLOCKS"),
});

export const CreatePlanSchema = z.object({
  title: z.string().min(2, "Plan title must be at least 2 characters"),
  goal: z.string().min(5, "Plan goal must be at least 5 characters"),
  summary: z.string().optional().nullable(),
  status: z.enum(["DRAFT", "IN_PROGRESS", "APPROVED", "COMPLETED", "CANCELLED"]).default("DRAFT"),
  eventId: z.string().uuid("A valid Event ID is required for plan creation"),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;
export type CreateTaskDependencyInput = z.infer<typeof CreateTaskDependencySchema>;
export type CreatePlanInput = z.infer<typeof CreatePlanSchema>;

// -----------------------------------------------------------------------------
// 5. Sponsor & Commitment Schemas
// -----------------------------------------------------------------------------
export const CreateSponsorSchema = z.object({
  name: z.string().min(2, "Contact name must be at least 2 characters"),
  company: z.string().min(2, "Company name must be at least 2 characters"),
  contactName: z.string().optional().nullable(),
  contactEmail: z.string().email("Valid email address required").optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  status: z
    .enum(["PROSPECT", "CONTACTED", "IN_DISCUSSION", "COMMITTED", "CONFIRMED", "DECLINED"])
    .default("PROSPECT"),
  notes: z.string().optional().nullable(),
  eventId: z.string().uuid("A valid Event ID is required for sponsor registration"),
});

export const UpdateSponsorSchema = CreateSponsorSchema.partial().omit({ eventId: true });

export const CreateCommitmentSchema = z.object({
  sponsorId: z.string().uuid("Valid Sponsor ID is required"),
  eventId: z.string().uuid("Valid Event ID is required"),
  tier: z
    .enum(["TITLE", "PLATINUM", "GOLD", "SILVER", "BRONZE", "IN_KIND", "COMMUNITY"])
    .default("SILVER"),
  amount: z.coerce.number().min(0, "Amount must be a non-negative number"),
  currency: z.string().default("USD"),
  deliverables: z.string().optional().nullable(),
  status: z.enum(["PROPOSED", "AGREED", "FULFILLED", "CANCELLED"]).default("PROPOSED"),
  agreementDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const UpdateCommitmentSchema = CreateCommitmentSchema.partial().omit({
  sponsorId: true,
  eventId: true,
});

export type CreateSponsorInput = z.infer<typeof CreateSponsorSchema>;
export type UpdateSponsorInput = z.infer<typeof UpdateSponsorSchema>;
export type CreateCommitmentInput = z.infer<typeof CreateCommitmentSchema>;
export type UpdateCommitmentInput = z.infer<typeof UpdateCommitmentSchema>;

// -----------------------------------------------------------------------------
// 6. Settings Schemas
// -----------------------------------------------------------------------------
export const UpdateSettingsSchema = z.object({
  key: z.string().min(1, "Setting key is required"),
  value: z.any(),
  description: z.string().optional().nullable(),
});

export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;
