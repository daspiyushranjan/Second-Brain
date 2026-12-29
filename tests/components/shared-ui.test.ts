import { describe, it, expect } from "vitest";
import { CreateEventSchema, UploadDocumentSchema, UpdateSettingsSchema, CreateCommitmentSchema } from "../../src/types/schemas";

describe("Shared UI Form Validation Schemas", () => {
  describe("CreateEventSchema", () => {
    it("validates valid event input", () => {
      const input = {
        name: "NextGen AI Summit 2026",
        slug: "nextgen-ai-summit-2026",
        description: "Annual event for AI practitioners",
        location: "San Francisco, CA",
      };
      const result = CreateEventSchema.safeParse(input);
      expect(result.success).toBe(true);
    });

    it("fails when name is too short", () => {
      const input = {
        name: "A",
        slug: "valid-slug",
      };
      const result = CreateEventSchema.safeParse(input);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toContain("at least 2 characters");
      }
    });

    it("fails when slug contains uppercase or spaces", () => {
      const input = {
        name: "Valid Name",
        slug: "Invalid Slug With Spaces",
      };
      const result = CreateEventSchema.safeParse(input);
      expect(result.success).toBe(false);
    });
  });

  describe("UploadDocumentSchema", () => {
    it("validates document upload payload", () => {
      const input = {
        title: "Sponsorship Deck",
        fileType: "markdown",
        rawText: "This is a detailed event prospectus containing all package details.",
      };
      const result = UploadDocumentSchema.safeParse(input);
      expect(result.success).toBe(true);
    });

    it("fails when document content is too short", () => {
      const input = {
        title: "Deck",
        rawText: "Short",
      };
      const result = UploadDocumentSchema.safeParse(input);
      expect(result.success).toBe(false);
    });
  });

  describe("UpdateSettingsSchema", () => {
    it("validates settings key-value pair", () => {
      const input = {
        key: "autoTriageInbound",
        value: true,
        description: "Autonomous triage of incoming emails",
      };
      const result = UpdateSettingsSchema.safeParse(input);
      expect(result.success).toBe(true);
    });

    it("fails when key is missing", () => {
      const input = {
        key: "",
        value: "value",
      };
      const result = UpdateSettingsSchema.safeParse(input);
      expect(result.success).toBe(false);
    });
  });

  describe("CreateCommitmentSchema", () => {
    it("validates valid commitment data", () => {
      const input = {
        sponsorId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca456",
        tier: "PLATINUM",
        amount: 25000,
        currency: "USD",
        deliverables: "Workshop slot & booth",
        status: "AGREED",
      };
      const result = CreateCommitmentSchema.safeParse(input);
      expect(result.success).toBe(true);
    });

    it("fails when amount is not positive", () => {
      const input = {
        sponsorId: "4e25a2df-6ad7-48f5-93ec-e82245bca123",
        eventId: "4e25a2df-6ad7-48f5-93ec-e82245bca456",
        tier: "PLATINUM",
        amount: -500,
      };
      const result = CreateCommitmentSchema.safeParse(input);
      expect(result.success).toBe(false);
    });
  });
});
