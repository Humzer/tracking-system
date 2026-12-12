import { z } from "zod";

const requiredText = z.string().trim().min(1, "This field is required.");
const count = z.number().int().min(0, "Use zero or a positive whole number.");

export const inventoryItemSchema = z
  .object({
    name: requiredText,
    category: requiredText,
    unit: requiredText,
    quantity: count,
    minimum_stock: count,
  })
  .strict();

export const deliverySchema = z
  .object({
    reference: requiredText,
    destination: requiredText,
    contents: requiredText,
    packages: count,
    status: z.enum(["planned", "in_transit", "delivered", "delayed"]),
    eta: z.string().nullable(),
  })
  .strict();

export const reliefRequestSchema = z
  .object({
    area: requiredText,
    request_type: requiredText,
    quantity: count,
    priority: z.enum(["routine", "high", "urgent"]),
    status: z.enum(["open", "in_progress", "fulfilled"]),
    needed_by: z.string().nullable(),
  })
  .strict();

export const fieldSiteSchema = z
  .object({
    name: requiredText,
    area: requiredText,
    status: z.enum(["active", "standby", "closed"]),
    teams_active: count,
    people_supported: count,
    stock_level: z.enum(["good", "low", "critical"]),
  })
  .strict();

export const projectSchema = z
  .object({
    title: requiredText.max(120, "Use 120 characters or fewer for a project title."),
    area: requiredText,
    description: z.string().trim().max(3000, "Use 3,000 characters or fewer.").default(""),
  })
  .strict();

export const projectCompletionFeedbackSchema = z
  .object({
    project_id: z.string().uuid(),
    completion_status: z.enum(["completed", "in_progress"]),
    completion_notes: z.string().trim().max(2000, "Use 2,000 characters or fewer.").default(""),
  })
  .strict();

export const projectFeedbackReviewSchema = z
  .object({
    status: z.enum(["approved", "changes_requested"]),
    admin_note: z.string().trim().max(2000, "Use 2,000 characters or fewer.").default(""),
  })
  .strict();

export const teamNameSchema = requiredText;
export const workspaceInviteSchema = z
  .string()
  .trim()
  .refine((value) => value.split(".").length === 2, "Enter the full invitation code shared by your teammate.")
  .transform((value) => {
    const [organization_id, invite_code] = value.split(".");
    return { organization_id: organization_id ?? "", invite_code: invite_code ?? "" };
  })
  .pipe(z.object({ organization_id: z.string().uuid(), invite_code: z.string().uuid() }));

export type InventoryItemInput = z.infer<typeof inventoryItemSchema>;
export type DeliveryInput = z.infer<typeof deliverySchema>;
export type ReliefRequestInput = z.infer<typeof reliefRequestSchema>;
export type FieldSiteInput = z.infer<typeof fieldSiteSchema>;
export type ProjectInput = z.infer<typeof projectSchema>;
export type ProjectCompletionFeedbackInput = z.infer<typeof projectCompletionFeedbackSchema>;
export type ProjectFeedbackReviewInput = z.infer<typeof projectFeedbackReviewSchema>;
export type WorkspaceInvite = z.infer<typeof workspaceInviteSchema>;