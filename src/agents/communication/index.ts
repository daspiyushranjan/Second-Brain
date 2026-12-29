import {
  AgentContext,
  AgentResult,
  BaseAgent,
  CommunicationInput,
  CommunicationOutput,
} from "../types";
import { llmClient } from "@/services/llm/client";
import { recordAgentRun } from "@/utils/agent-runs";
import { logger } from "@/utils/logger";

/**
 * COMMUNICATION AGENT
 * Role: Processes incoming emails/messages, extracts deadlines, requests, names,
 * commitments, and action items. Prepares suggested replies.
 * 
 * CRITICAL RULE: Must NEVER send important external communication without human approval.
 */
export class CommunicationAgent implements BaseAgent<CommunicationInput, CommunicationOutput> {
  readonly name = "communication" as const;
  readonly description = "Ingests incoming communications, extracts commitments and actions, drafts replies for human approval.";

  async execute(input: CommunicationInput, context: AgentContext): Promise<AgentResult<CommunicationOutput>> {
    const startTime = Date.now();
    logger.info("CommunicationAgent analyzing message", { sender: input.rawMessage.sender, context });

    try {
      const messageBody = input.rawMessage.body;
      const messageSender = input.rawMessage.sender;
      const messageSubject = input.rawMessage.subject || "No subject";

      const prompt = `Analyze this communication and extract all key operational data:
Sender: ${messageSender}
Subject: ${messageSubject}
Message Body:
"${messageBody}"

Respond with a JSON object strictly following this schema:
{
  "senderName": string | null,
  "sponsorsMentioned": string[],
  "deadlines": string[],
  "requests": string[],
  "actionItems": string[],
  "commitments": [
    {
      "sponsorName": string,
      "tier": "TITLE" | "PLATINUM" | "GOLD" | "SILVER" | "BRONZE" | "IN_KIND" | "COMMUNITY",
      "amount": number | null,
      "deadline": string | null,
      "notes": string | null
    }
  ],
  "suggestedReply": {
    "subject": string,
    "body": string
  }
}`;

      const systemPrompt = `You are the Communication Agent for Second Brain, an autonomous event operations platform.
Your job is to read inbound messages from organizers, attendees, and sponsors, and extract actionable details with high precision.
CRITICAL SAFETY RULE: You NEVER auto-send communications. You always draft suggested replies for human approval.
Ensure output is valid JSON only.`;

      let parsed: {
        senderName?: string | null;
        sponsorsMentioned?: string[];
        deadlines?: string[];
        requests?: string[];
        actionItems?: string[];
        commitments?: Array<{
          sponsorName?: string;
          tier?: string;
          amount?: number | null;
          deadline?: string | null;
          notes?: string | null;
        }>;
        suggestedReply?: {
          subject?: string;
          body?: string;
        };
      } = {};

      try {
        const llmRes = await llmClient.generateCompletion({
          prompt,
          systemPrompt,
          responseFormat: "json",
          temperature: 0.1,
        });

        // Strip markdown backticks if present
        let cleanContent = llmRes.content.trim();
        if (cleanContent.startsWith("```json")) {
          cleanContent = cleanContent.slice(7);
        } else if (cleanContent.startsWith("```")) {
          cleanContent = cleanContent.slice(3);
        }
        if (cleanContent.endsWith("```")) {
          cleanContent = cleanContent.slice(0, -3);
        }
        cleanContent = cleanContent.trim();

        parsed = JSON.parse(cleanContent);
      } catch (llmErr) {
        logger.warn("CommunicationAgent LLM parsing failed, using rule-based extraction fallback", { error: String(llmErr) });
        // Deterministic fallback if LLM was unavailable
        parsed = {
          senderName: messageSender.split("@")[0],
          sponsorsMentioned: [],
          deadlines: [],
          requests: [messageBody.slice(0, 100)],
          actionItems: ["Review incoming message from " + messageSender],
          commitments: [],
          suggestedReply: {
            subject: `Re: ${messageSubject}`,
            body: `Hello,\n\nThank you for reaching out regarding "${messageSubject}". Our team has received your message and will review it promptly.\n\nBest regards,\nEvent Operations Team`,
          },
        };
      }

      const output: CommunicationOutput = {
        extractedEntities: {
          senderName: parsed.senderName || undefined,
          sponsorsMentioned: parsed.sponsorsMentioned || [],
          deadlines: parsed.deadlines || [],
          requests: parsed.requests || [],
          actionItems: parsed.actionItems || [],
          commitments: (parsed.commitments || []).map((c) => ({
            sponsorName: c.sponsorName,
            tier: c.tier,
            amount:
              c.amount !== undefined && c.amount !== null && !isNaN(Number(c.amount))
                ? Number(c.amount)
                : undefined,
            deadline: c.deadline || undefined,
            notes: c.notes || undefined,
          })),
        },
        suggestedReply: {
          subject: parsed.suggestedReply?.subject || `Re: ${messageSubject}`,
          body:
            parsed.suggestedReply?.body ||
            `Hello,\n\nThank you for reaching out. We have logged your request and will follow up shortly.\n\nBest regards,\nEvent Operations Team`,
          needsHumanApproval: true, // STRICT CONSTRAINT: Always requires human sign-off
        },
      };

      await recordAgentRun({
        agentName: this.name,
        status: "COMPLETED",
        input,
        output,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });

      return {
        agentName: this.name,
        status: "completed",
        output,
        requiresApproval: true,
        approvalDetails: {
          actionType: "send_email_reply",
          description: `Send draft reply to ${messageSender}`,
          payload: {
            recipient: messageSender,
            subject: output.suggestedReply?.subject,
            body: output.suggestedReply?.body,
            messageId: input.rawMessage.messageId,
          },
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error("CommunicationAgent execution failed", error);

      await recordAgentRun({
        agentName: this.name,
        status: "FAILED",
        input,
        error: errMsg,
        durationMs: Date.now() - startTime,
        eventId: context.eventId,
        workflowId: context.workflowId,
      });

      return {
        agentName: this.name,
        status: "failed",
        error: {
          code: "COMMUNICATION_AGENT_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }
}

export const communicationAgent = new CommunicationAgent();
