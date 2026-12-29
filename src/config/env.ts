import { z } from "zod";

/**
 * Zod schema defining and validating all environment variables for Second Brain.
 * All configuration comes strictly from environment variables.
 */
const envSchema = z.object({
  // Database configuration (Supabase PostgreSQL with pgvector)
  DATABASE_URL: z
    .string({
      required_error: "DATABASE_URL is required. Please set your Supabase connection string in your .env file.",
    })
    .min(1, "DATABASE_URL cannot be empty"),
  DIRECT_URL: z.string().optional(),

  // Application settings
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  NEXT_PUBLIC_APP_URL: z
    .string()
    .url("NEXT_PUBLIC_APP_URL must be a valid URL")
    .default("http://localhost:3000"),
  APP_SECRET: z
    .string()
    .min(16, "APP_SECRET should be at least 16 characters for security")
    .default("second-brain-development-secret-key-32chars"),

  // LLM Provider configuration (Swappable via env)
  LLM_PROVIDER: z
    .enum(["openai", "anthropic", "gemini", "groq", "mock"])
    .default("gemini"),
  LLM_API_KEY: z.string().default("placeholder_llm_key"),
  LLM_MODEL: z.string().default("gemini-1.5-pro"),
  LLM_BASE_URL: z.string().optional().default(""),

  // Embedding Provider configuration (Swappable via env)
  EMBEDDING_PROVIDER: z
    .enum(["openai", "gemini", "cohere", "mock"])
    .default("gemini"),
  EMBEDDING_API_KEY: z.string().default("placeholder_embedding_key"),
  EMBEDDING_MODEL: z.string().default("text-embedding-004"),
  EMBEDDING_DIMENSION: z
    .string()
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().positive())
    .default("1536"),

  // Email Integration configuration
  EMAIL_INTEGRATION_PROVIDER: z
    .enum(["resend", "sendgrid", "smtp", "mock"])
    .default("mock"),
  EMAIL_API_KEY: z.string().default("placeholder_email_key"),
  EMAIL_FROM: z.string().email().default("events@secondbrain.app"),
  EMAIL_WEBHOOK_SECRET: z.string().default("placeholder_webhook_secret"),

  // Calendar Integration configuration
  CALENDAR_INTEGRATION_PROVIDER: z
    .enum(["google", "outlook", "mock"])
    .default("mock"),
  CALENDAR_CLIENT_ID: z.string().default("placeholder_calendar_client_id"),
  CALENDAR_CLIENT_SECRET: z.string().default("placeholder_calendar_client_secret"),
  CALENDAR_REDIRECT_URI: z
    .string()
    .default("http://localhost:3000/api/integrations/calendar/callback"),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates the process.env against envSchema.
 * Throws a formatted error with actionable instructions if required keys are missing or invalid.
 */
export function validateEnv(customEnv?: Record<string, unknown>): Env {
  const envToValidate = customEnv || process.env;
  const result = envSchema.safeParse(envToValidate);

  if (!result.success) {
    const errorDetails = result.error.errors
      .map((issue) => `  - [${issue.path.join(".")}] ${issue.message}`)
      .join("\n");

    const errorMessage = `
================================================================================
🚨 SECOND BRAIN CONFIGURATION ERROR: INVALID ENVIRONMENT VARIABLES
================================================================================
The following environment variables failed validation:
${errorDetails}

HOW TO FIX:
1. Ensure your '.env' file exists in the project root.
2. Check '.env.example' for reference on all required keys.
3. If setting up Supabase, ensure DATABASE_URL is set to your Postgres connection string.
================================================================================
`;
    console.error(errorMessage);
    throw new Error(`Configuration validation failed:\n${errorDetails}`);
  }

  return result.data;
}

// Global cached config instance (safe lazy or fallback for test / development)
let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = validateEnv();
  }
  return cachedEnv;
}
