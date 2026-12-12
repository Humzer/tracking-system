import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type {
  DeliveryInput,
  FieldSiteInput,
  InventoryItemInput,
  ProjectCompletionFeedbackInput,
  ProjectFeedbackReviewInput,
  ProjectInput,
  ReliefRequestInput,
  WorkspaceInvite,
} from "@/lib/relief-schemas";

export type Organization = Tables<"organizations">;
export type InventoryItem = Tables<"inventory_items">;
export type Delivery = Tables<"deliveries">;
export type ReliefRequest = Tables<"relief_requests">;
export type FieldSite = Tables<"field_sites">;
export type Project = Tables<"projects">;
export type ProjectCompletionFeedback = Tables<"project_completion_feedback">;

export type ReliefData = {
  inventory: InventoryItem[];
  deliveries: Delivery[];
  requests: ReliefRequest[];
  sites: FieldSite[];
};

export type ProjectWorkflowData = {
  projects: Project[];
  feedback: ProjectCompletionFeedback[];
};

export async function loadOrganizations(): Promise<Organization[]> {
  const { data, error } = await supabase
    .from("organizations")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function loadReliefData(organizationId: string): Promise<ReliefData> {
  const [inventory, deliveries, requests, sites] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("*")
      .eq("organization_id", organizationId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("deliveries")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("relief_requests")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("field_sites")
      .select("*")
      .eq("organization_id", organizationId)
      .order("updated_at", { ascending: false }),
  ]);

  if (inventory.error) throw new Error(inventory.error.message);
  if (deliveries.error) throw new Error(deliveries.error.message);
  if (requests.error) throw new Error(requests.error.message);
  if (sites.error) throw new Error(sites.error.message);

  return {
    inventory: inventory.data ?? [],
    deliveries: deliveries.data ?? [],
    requests: requests.data ?? [],
    sites: sites.data ?? [],
  };
}

export async function createTeam(name: string, userId: string): Promise<string> {
  void userId;
  const { data, error } = await supabase.rpc("create_organization_with_examples", { _name: name });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("The workspace could not be created.");
  return data;
}

export async function loadProjectWorkflow(organizationId: string): Promise<ProjectWorkflowData> {
  const [projects, feedback] = await Promise.all([
    supabase
      .from("projects")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("project_completion_feedback")
      .select("*")
      .eq("organization_id", organizationId)
      .order("submitted_at", { ascending: false }),
  ]);
  if (projects.error) throw new Error(projects.error.message);
  if (feedback.error) throw new Error(feedback.error.message);
  return { projects: projects.data ?? [], feedback: feedback.data ?? [] };
}

export async function addProject(
  organizationId: string,
  userId: string,
  input: ProjectInput,
): Promise<void> {
  const { error } = await supabase
    .from("projects")
    .insert({ ...input, organization_id: organizationId, created_by: userId });
  if (error) throw new Error(error.message);
}

export async function submitProjectCompletionFeedback(
  organizationId: string,
  userId: string,
  input: ProjectCompletionFeedbackInput,
): Promise<void> {
  const { error } = await supabase.from("project_completion_feedback").insert({
    ...input,
    organization_id: organizationId,
    submitted_by: userId,
  });
  if (error) throw new Error(error.message);
}

export async function reviewProjectCompletionFeedback(
  organizationId: string,
  userId: string,
  feedbackId: string,
  input: ProjectFeedbackReviewInput,
): Promise<void> {
  const { error } = await supabase
    .from("project_completion_feedback")
    .update({
      ...input,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("organization_id", organizationId)
    .eq("id", feedbackId);
  if (error) throw new Error(error.message);
}

export async function joinTeam(invite: WorkspaceInvite, userId: string): Promise<string> {
  const { error } = await supabase.from("team_members").insert({
    organization_id: invite.organization_id,
    user_id: userId,
    role: "member",
    invite_code: invite.invite_code,
  });
  if (error) throw new Error(error.message);
  return invite.organization_id;
}

export async function rotateTeamInvite(organizationId: string): Promise<string> {
  const newCode = crypto.randomUUID();
  const { data, error } = await supabase
    .from("organizations")
    .update({ invite_code: newCode })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the workspace owner can change the invitation code.");
  return newCode;
}

export async function addInventoryItem(
  organizationId: string,
  input: InventoryItemInput,
): Promise<void> {
  const { error } = await supabase
    .from("inventory_items")
    .insert({ ...input, organization_id: organizationId });
  if (error) throw new Error(error.message);
}

export async function addDelivery(organizationId: string, input: DeliveryInput): Promise<void> {
  const { error } = await supabase.from("deliveries").insert({ ...input, organization_id: organizationId });
  if (error) throw new Error(error.message);
}

export async function addReliefRequest(
  organizationId: string,
  input: ReliefRequestInput,
): Promise<void> {
  const { error } = await supabase
    .from("relief_requests")
    .insert({ ...input, organization_id: organizationId });
  if (error) throw new Error(error.message);
}

export async function addFieldSite(organizationId: string, input: FieldSiteInput): Promise<void> {
  const { error } = await supabase.from("field_sites").insert({ ...input, organization_id: organizationId });
  if (error) throw new Error(error.message);
}

export async function setDeliveryStatus(
  organizationId: string,
  id: string,
  status: Delivery["status"],
): Promise<void> {
  const { error } = await supabase
    .from("deliveries")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setRequestStatus(
  organizationId: string,
  id: string,
  status: ReliefRequest["status"],
): Promise<void> {
  const { error } = await supabase
    .from("relief_requests")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setFieldSiteStatus(
  organizationId: string,
  id: string,
  status: "active" | "standby" | "closed",
): Promise<void> {
  const { error } = await supabase
    .from("field_sites")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function adjustInventory(
  organizationId: string,
  item: InventoryItem,
  amount: -1 | 1,
): Promise<void> {
  const { error } = await supabase
    .from("inventory_items")
    .update({ quantity: Math.max(0, item.quantity + amount), updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", item.id);
  if (error) throw new Error(error.message);
}