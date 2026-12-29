import { getEnv } from "@/config/env";
import { logger } from "@/utils/logger";

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMCompletionOptions {
  temperature?: number;
  maxTokens?: number;
}

export interface LLMResponse {
  content: string;
  provider: string;
  model: string;
  tokensUsed?: number;
}

export interface LLMService {
  complete(messages: LLMMessage[], options?: LLMCompletionOptions): Promise<LLMResponse>;
}

/**
 * Factory for creating an LLM client dynamically configured from environment variables.
 * Enables zero-code-change switching between OpenAI, Anthropic, Gemini, Groq, etc.
 */
export class ConfigurableLLMService implements LLMService {
  private provider: string;
  private model: string;
  private apiKey: string;
  private baseUrl?: string;

  constructor() {
    const env = getEnv();
    this.provider = env.LLM_PROVIDER;
    this.model = env.LLM_MODEL;
    this.apiKey = env.LLM_API_KEY;
    this.baseUrl = env.LLM_BASE_URL;
  }

  async complete(messages: LLMMessage[], options?: LLMCompletionOptions): Promise<LLMResponse> {
    logger.info(`LLM request routed to provider: ${this.provider}, model: ${this.model}`, {
      messageCount: messages.length,
      options,
    });

    // In Loop 1: Return structured scaffold response.
    // Provider adapters (Gemini SDK, OpenAI SDK, Anthropic SDK) are wired in subsequent loops.
    return {
      content: `[Scaffold response from ${this.provider} (${this.model})]`,
      provider: this.provider,
      model: this.model,
      tokensUsed: 0,
    };
  }
}

export const llmService = new ConfigurableLLMService();
