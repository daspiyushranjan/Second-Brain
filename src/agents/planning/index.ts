import {
  AgentContext,
  AgentResult,
  BaseAgent,
  PlanningInput,
  PlanningOutput,
  ProposedTask,
} from "../types";
import { llmClient } from "@/services/llm/client";
import { recordAgentRun } from "@/utils/agent-runs";
import { logger } from "@/utils/logger";

/**
 * PLANNING AGENT
 * Role: Turns information into actionable plans: tasks, priorities, deadlines,
 * dependencies, suggested assignments, missing information, and conflicts.
 * 
 * CRITICAL RULE: Proposals require human review and approval before becoming real confirmed plans.
 */
export class PlanningAgent implements BaseAgent<PlanningInput, PlanningOutput> {
  readonly name = "planning" as const;
  readonly description = "Generates actionable task plans, identifies conflicts and missing prerequisites.";

  async execute(input: PlanningInput, context: AgentContext): Promise<AgentResult<PlanningOutput>> {
    const startTime = Date.now();
    logger.info("PlanningAgent formulating plan", { goal: input.goal, context });

    try {
      const communicationsSummary = input.contextData.communications
        ? JSON.stringify(input.contextData.communications)
        : "None provided";

      const knowledgeSummary = input.contextData.knowledgeContext?.synthesizedAnswer
        ? input.contextData.knowledgeContext.synthesizedAnswer
        : "None provided";

      const prompt = `Formulate an operational execution plan for the following event objective:
Goal: ${input.goal}

Context from Inbound Communications:
${communicationsSummary}

Context from Knowledge Base:
${knowledgeSummary}

Generate a structured plan in JSON format with the following fields:
{
  "summary": string,
  "proposedTasks": [
    {
      "title": string,
      "description": string,
      "priority": "low" | "medium" | "high" | "critical",
      "deadline": string (YYYY-MM-DD or relative date),
      "suggestedAssignee": string,
      "dependencies": string[] (titles of prerequisite tasks)
    }
  ],
  "identifiedConflicts": string[],
  "missingInformation": string[]
}`;

      const systemPrompt = `You are the Planning Agent for Second Brain, an autonomous event operations platform.
Break down goals into concrete, sequentially ordered tasks with clear priorities, deadlines, and dependencies.
Flag any missing info or schedule conflicts immediately.
Output strictly valid JSON.`;

      let parsed: {
        summary?: string;
        proposedTasks?: Array<{
          title?: string;
          description?: string;
          priority?: "low" | "medium" | "high" | "critical";
          deadline?: string;
          suggestedAssignee?: string;
          dependencies?: string[];
        }>;
        identifiedConflicts?: string[];
        missingInformation?: string[];
      } = {};

      try {
        const llmRes = await llmClient.generateCompletion({
          prompt,
          systemPrompt,
          responseFormat: "json",
          temperature: 0.1,
        });

        let clean = llmRes.content.trim();
        if (clean.startsWith("```json")) clean = clean.slice(7);
        else if (clean.startsWith("```")) clean = clean.slice(3);
        if (clean.endsWith("```")) clean = clean.slice(0, -3);
        clean = clean.trim();

        parsed = JSON.parse(clean);
      } catch (llmErr) {
        logger.warn("PlanningAgent LLM failure, using deterministic task decomposition fallback", { error: String(llmErr) });
        parsed = {
          summary: `Operational task breakdown for: ${input.goal}`,
          proposedTasks: [
            {
              title: `Review and confirm: ${input.goal}`,
              description: `Organizer review for objective: ${input.goal}`,
              priority: "high",
              suggestedAssignee: "Lead Organizer",
              dependencies: [],
            },
          ],
          identifiedConflicts: [],
          missingInformation: [],
        };
      }

      const proposedTasks: ProposedTask[] = (parsed.proposedTasks || []).map((t) => ({
        title: t.title || "Untitled Task",
        description: t.description || "",
        priority: t.priority || "medium",
        deadline: t.deadline,
        suggestedAssignee: t.suggestedAssignee,
        dependencies: t.dependencies || [],
      }));

      const output: PlanningOutput = {
        summary: parsed.summary || `Plan generated for: ${input.goal}`,
        proposedTasks,
        identifiedConflicts: parsed.identifiedConflicts || [],
        missingInformation: parsed.missingInformation || [],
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
          actionType: "approve_generated_plan",
          description: `Approve plan containing ${proposedTasks.length} tasks for "${input.goal}"`,
          payload: {
            goal: input.goal,
            taskCount: proposedTasks.length,
            tasks: proposedTasks,
          },
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error("PlanningAgent execution failed", error);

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
          code: "PLANNING_AGENT_ERROR",
          message: errMsg,
        },
        executedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
      };
    }
  }
}

export const planningAgent = new PlanningAgent();
