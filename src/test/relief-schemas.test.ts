import { describe, expect, it } from "vitest";

import {
  inventoryItemSchema,
  projectCompletionFeedbackSchema,
  projectFeedbackReviewSchema,
  projectSchema,
  reliefRequestSchema,
} from "@/lib/relief-schemas";

describe("relief record validation", () => {
  it("rejects beneficiary names and contact details from anonymous assistance requests", () => {
    const request = {
      area: "East Ward",
      request_type: "Water containers",
      quantity: 36,
      priority: "high",
      status: "open",
      needed_by: null,
    };

    expect(reliefRequestSchema.safeParse({ ...request, beneficiary_name: "Example Person" }).success).toBe(false);
    expect(reliefRequestSchema.safeParse({ ...request, contact_email: "person@example.test" }).success).toBe(false);
    expect(reliefRequestSchema.safeParse({ ...request, contact_phone: "+10000000000" }).success).toBe(false);
  });

  it("rejects negative stock quantities", () => {
    const item = {
      name: "Water purification tablets",
      category: "Water",
      unit: "boxes",
      quantity: -1,
      minimum_stock: 4,
    };

    expect(inventoryItemSchema.safeParse(item).success).toBe(false);
  });

  it("requires a project title and area", () => {
    expect(projectSchema.safeParse({ title: "Water point", area: "North Ward" }).success).toBe(true);
    expect(projectSchema.safeParse({ title: "", area: "North Ward" }).success).toBe(false);
    expect(projectSchema.safeParse({ title: "Water point", area: "" }).success).toBe(false);
  });

  it("allows employees to report only completion or in-progress status", () => {
    const report = {
      project_id: "550e8400-e29b-41d4-a716-446655440000",
      completion_notes: "Water point opened to the community.",
    };
    expect(projectCompletionFeedbackSchema.safeParse({ ...report, completion_status: "completed" }).success).toBe(true);
    expect(projectCompletionFeedbackSchema.safeParse({ ...report, completion_status: "in_progress" }).success).toBe(true);
    expect(projectCompletionFeedbackSchema.safeParse({ ...report, completion_status: "approved" }).success).toBe(false);
    expect(projectCompletionFeedbackSchema.safeParse({ ...report, completion_status: "pending" }).success).toBe(false);
  });

  it("limits admin decisions to approve or request changes", () => {
    expect(projectFeedbackReviewSchema.safeParse({ status: "approved" }).success).toBe(true);
    expect(projectFeedbackReviewSchema.safeParse({ status: "changes_requested" }).success).toBe(true);
    expect(projectFeedbackReviewSchema.safeParse({ status: "pending" }).success).toBe(false);
  });
});