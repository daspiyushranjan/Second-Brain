import { getEnv } from "@/config/env";
import { logger } from "@/utils/logger";

export interface LlmRequestOptions {
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  responseFormat?: "json" | "text";
  timeoutMs?: number;
  mockResponse?: string;
}

export interface LlmResponse {
  content: string;
  model: string;
  provider: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  durationMs: number;
}

/**
 * Shared LLM Client for Second Brain
 * Provides a unified, swappable interface across Gemini, OpenAI, Anthropic, Groq, and Mock.
 * Includes automated timeout, single retry on transient failures, and JSON sanitization.
 */
export class LlmClient {
  private static instance: LlmClient;

  private constructor() {}

  public static getInstance(): LlmClient {
    if (!LlmClient.instance) {
      LlmClient.instance = new LlmClient();
    }
    return LlmClient.instance;
  }

  /**
   * Generates a completion from the configured LLM provider
   */
  async generateCompletion(options: LlmRequestOptions): Promise<LlmResponse> {
    const env = getEnv();
    const provider = env.LLM_PROVIDER;
    const model = env.LLM_MODEL;
    const apiKey = env.LLM_API_KEY;
    const timeoutMs = options.timeoutMs || 15000;
    const startTime = Date.now();

    // If mock provider is configured or explicitly testing mock
    if (provider === "mock" || options.mockResponse) {
      return {
        content: options.mockResponse || JSON.stringify({ message: "Mock LLM completion" }),
        model: "mock-model",
        provider: "mock",
        durationMs: Date.now() - startTime,
      };
    }

    // Try execution with 1 retry on transient failure
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (provider === "gemini") {
          return await this.callGemini(options, apiKey, model, timeoutMs, startTime);
        } else if (provider === "openai" || provider === "groq") {
          return await this.callOpenAiCompatible(options, apiKey, model, provider, timeoutMs, startTime);
        } else if (provider === "anthropic") {
          return await this.callAnthropic(options, apiKey, model, timeoutMs, startTime);
        } else {
          throw new Error(`Unsupported LLM provider: ${provider}`);
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err : new Error(String(err));
        logger.warn(`LLM call attempt ${attempt} failed: ${lastError.message}`);
        if (attempt === 1) {
          // Wait 500ms before retry
          await new Promise((res) => setTimeout(res, 500));
        }
      }
    }

    throw lastError || new Error("LLM completion failed after retry");
  }

  /**
   * Gemini generateContent implementation
   */
  private async callGemini(
    options: LlmRequestOptions,
    apiKey: string,
    model: string,
    timeoutMs: number,
    startTime: number
  ): Promise<LlmResponse> {
    // Model fallback sequence if configured model is unavailable
    const candidateModels = [model, "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-latest"];
    const modelsToTry = Array.from(new Set(candidateModels));

    let lastErrorMsg = "";

    for (const currentModel of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent?key=${apiKey}`;

      const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];

      let fullPrompt = options.prompt;
      if (options.systemPrompt) {
        fullPrompt = `${options.systemPrompt}\n\nTask:\n${options.prompt}`;
      }

      contents.push({
        role: "user",
        parts: [{ text: fullPrompt }],
      });

      const body: Record<string, unknown> = {
        contents,
        generationConfig: {
          temperature: options.temperature ?? 0.1,
          ...(options.responseFormat === "json" ? { responseMimeType: "application/json" } : {}),
        },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          const errMsg = errData.error?.message || `HTTP ${response.status}`;
          lastErrorMsg = errMsg;
          // If 404 (model not found/deprecated), try next candidate model
          if (response.status === 404 && modelsToTry.indexOf(currentModel) < modelsToTry.length - 1) {
            logger.warn(`Model ${currentModel} not found, trying fallback model...`);
            continue;
          }
          throw new Error(`Gemini API Error (${response.status}): ${errMsg}`);
        }

        const data = await response.json();
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

        return {
          content,
          model: currentModel,
          provider: "gemini",
          usage: {
            promptTokens: data.usageMetadata?.promptTokenCount,
            completionTokens: data.usageMetadata?.candidatesTokenCount,
            totalTokens: data.usageMetadata?.totalTokenCount,
          },
          durationMs: Date.now() - startTime,
        };
      } catch (err: unknown) {
        clearTimeout(timer);
        if (err instanceof Error && err.name === "AbortError") {
          throw new Error(`Gemini API call timed out after ${timeoutMs}ms`);
        }
        throw err;
      }
    }

    throw new Error(`Gemini generation failed: ${lastErrorMsg}`);
  }

  /**
   * OpenAI / Groq compatible chat completions implementation
   */
  private async callOpenAiCompatible(
    options: LlmRequestOptions,
    apiKey: string,
    model: string,
    provider: "openai" | "groq",
    timeoutMs: number,
    startTime: number
  ): Promise<LlmResponse> {
    const env = getEnv();
    const baseUrl = env.LLM_BASE_URL || (provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1");
    const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;

    const messages = [];
    if (options.systemPrompt) {
      messages.push({ role: "system", content: options.systemPrompt });
    }
    messages.push({ role: "user", content: options.prompt });

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: options.temperature ?? 0.1,
      ...(options.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(`${provider} API Error (${response.status}): ${errData.error?.message || response.statusText}`);
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content || "";

      return {
        content,
        model,
        provider,
        usage: {
          promptTokens: data.usage?.prompt_tokens,
          completionTokens: data.usage?.completion_tokens,
          totalTokens: data.usage?.total_tokens,
        },
        durationMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`${provider} API call timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
  }

  /**
   * Anthropic Messages API implementation
   */
  private async callAnthropic(
    options: LlmRequestOptions,
    apiKey: string,
    model: string,
    timeoutMs: number,
    startTime: number
  ): Promise<LlmResponse> {
    const url = "https://api.anthropic.com/v1/messages";

    const body: Record<string, unknown> = {
      model: model || "claude-3-5-sonnet-20241022",
      max_tokens: 4096,
      temperature: options.temperature ?? 0.1,
      system: options.systemPrompt || undefined,
      messages: [{ role: "user", content: options.prompt }],
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(`Anthropic API Error (${response.status}): ${errData.error?.message || response.statusText}`);
      }

      const data = await response.json();
      const content = data.content?.[0]?.text || "";

      return {
        content,
        model,
        provider: "anthropic",
        usage: {
          promptTokens: data.usage?.input_tokens,
          completionTokens: data.usage?.output_tokens,
          totalTokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
        },
        durationMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Anthropic API call timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
  }
}

export const llmClient = LlmClient.getInstance();
