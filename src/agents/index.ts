export * from "./types";
export * from "./coordinator";
export * from "./communication";
export * from "./knowledge";
export * from "./planning";
export * from "./execution";
export * from "./verification";

import { coordinatorAgent } from "./coordinator";
import { communicationAgent } from "./communication";
import { knowledgeAgent } from "./knowledge";
import { planningAgent } from "./planning";
import { executionAgent } from "./execution";
import { verificationAgent } from "./verification";

export const agents = {
  coordinator: coordinatorAgent,
  communication: communicationAgent,
  knowledge: knowledgeAgent,
  planning: planningAgent,
  execution: executionAgent,
  verification: verificationAgent,
} as const;
