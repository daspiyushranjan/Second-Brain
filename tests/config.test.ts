import { describe, it, expect } from "vitest";
import { validateEnv } from "../src/config/env";

describe("Environment Configuration & Validation", () => {
  it("should fail validation if DATABASE_URL is missing or empty", () => {
    expect(() => {
      validateEnv({
        DATABASE_URL: "",
      });
    }).toThrow(/Configuration validation failed/);
  });

  it("should validate and apply defaults with valid DATABASE_URL", () => {
    const validEnv = {
      DATABASE_URL: "postgresql://postgres:test@localhost:5432/test",
    };

    const parsed = validateEnv(validEnv);
    expect(parsed.DATABASE_URL).toBe("postgresql://postgres:test@localhost:5432/test");
    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.LLM_PROVIDER).toBe("gemini");
    expect(parsed.EMBEDDING_PROVIDER).toBe("gemini");
    expect(parsed.EMBEDDING_DIMENSION).toBe(1536);
  });

  it("should enforce valid URL for NEXT_PUBLIC_APP_URL", () => {
    expect(() => {
      validateEnv({
        DATABASE_URL: "postgresql://postgres:test@localhost:5432/test",
        NEXT_PUBLIC_APP_URL: "not-a-valid-url",
      });
    }).toThrow(/must be a valid URL/);
  });
});
