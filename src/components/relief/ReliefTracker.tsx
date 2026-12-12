import { useState, type FormEvent, type ReactNode } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FolderKanban,
  HeartPulse,
  LoaderCircle,
  LogOut,
  MapPin,
  MapPinned,
  Package,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/auth-context";
import {
  addDelivery,
  addFieldSite,
  addInventoryItem,
  addProject,
  addReliefRequest,
  adjustInventory,
  createTeam,
  joinTeam,
  loadOrganizations,
  loadProjectWorkflow,
  loadReliefData,
  reviewProjectCompletionFeedback,
  rotateTeamInvite,
  setDeliveryStatus,
  setFieldSiteStatus,
  setRequestStatus,
  submitProjectCompletionFeedback,
  type Delivery,
  type FieldSite,
  type InventoryItem,
  type Organization,
  type Project,
  type ProjectCompletionFeedback,
  type ProjectWorkflowData,
  type ReliefData,
  type ReliefRequest,
} from "@/lib/relief-data";
import {
  deliverySchema,
  fieldSiteSchema,
  inventoryItemSchema,
  projectCompletionFeedbackSchema,
  projectFeedbackReviewSchema,
  projectSchema,
  reliefRequestSchema,
  teamNameSchema,
  workspaceInviteSchema,
  type DeliveryInput,
  type FieldSiteInput,
  type InventoryItemInput,
  type ProjectCompletionFeedbackInput,
  type ProjectFeedbackReviewInput,
  type ProjectInput,
  type ReliefRequestInput,
} from "@/lib/relief-schemas";

type Section = "overview" | "inventory" | "deliveries" | "requests" | "sites" | "projects" | "feedback";
type RecordType = "inventory" | "delivery" | "request" | "site";
type NewRecordPayload =
  | { kind: "inventory"; data: InventoryItemInput }
  | { kind: "delivery"; data: DeliveryInput }
  | { kind: "request"; data: ReliefRequestInput }
  | { kind: "site"; data: FieldSiteInput };

const navigation: { id: Section; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "inventory", label: "Aid inventory", icon: Package },
  { id: "deliveries", label: "Deliveries", icon: Truck },
  { id: "requests", label: "Relief requests", icon: ClipboardList },
  { id: "sites", label: "Field sites", icon: MapPinned },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "feedback", label: "Project reports", icon: ClipboardCheck },
];

const emptyData: ReliefData = { inventory: [], deliveries: [], requests: [], sites: [] };

function valueFromForm(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function countFromForm(form: FormData, key: string): number {
  const value = valueFromForm(form, key);
  return value === "" ? 0 : Number(value);
}

function StatusPill({ label, tone }: { label: string; tone: "success" | "warning" | "critical" | "info" | "neutral" }) {
  return <span className={`relief-status relief-status-${tone}`}>{label}</span>;
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dateLabel(value: string | null) {
  if (!value) return "Not scheduled";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function deliveryTone(status: string): "success" | "warning" | "critical" | "info" | "neutral" {
  if (status === "delivered") return "success";
  if (status === "delayed") return "critical";
  if (status === "in_transit") return "info";
  return "neutral";
}

function requestTone(priority: string): "success" | "warning" | "critical" | "info" | "neutral" {
  if (priority === "urgent") return "critical";
  if (priority === "high") return "warning";
  return "neutral";
}

function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="relief-empty">
      <div className="relief-empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

function LoadingView({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      <div className="flex items-center gap-3 text-sm">
        <LoaderCircle className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        {label}
      </div>
    </div>
  );
}

function AuthScreen({ onOpenSample }: { onOpenSample: () => void }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (mode === "sign-up") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your inbox for a confirmation link. Your team workspace will be ready after you confirm.");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithProvider(provider: "google" | "lovable") {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin,
      });
      if (result.error) throw result.error;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in could not be completed.");
      setBusy(false);
    }
  }

  return (
    <main className="relief-auth-shell">
      <section className="relief-auth-brand-panel">
        <div className="relief-brand">
          <div className="relief-brand-mark"><HeartPulse size={22} aria-hidden="true" /></div>
          <div>
            <div className="relief-brand-title">Relief Operations</div>
            <div className="relief-brand-subtitle">Team coordination</div>
          </div>
        </div>
        <div className="relief-auth-brand-copy">
          <h1>One team. One clear picture.</h1>
          <p>Keep supplies, deliveries, requests, and field sites together in a protected workspace.</p>
        </div>
        <div className="relief-auth-brand-footer flex items-center gap-2">
          <ShieldCheck size={15} aria-hidden="true" />
          Beneficiary records stay anonymous.
        </div>
      </section>

      <section className="relief-auth-form-side">
        <div className="relief-auth-form">
          <div className="mb-6 flex items-center gap-2 text-sm font-semibold text-primary">
            <HeartPulse size={18} aria-hidden="true" /> Relief Operations
          </div>
          <h2>{mode === "sign-in" ? "Sign in to your team" : "Create your team account"}</h2>
          <p>{mode === "sign-in" ? "Use your work email to continue." : "Confirm your email before opening the workspace."}</p>

          {notice ? <div className="relief-success-message mb-4" role="status">{notice}</div> : null}
          {error ? <div className="relief-error mb-4" role="alert">{error}</div> : null}

          <form onSubmit={submitEmail}>
            <label className="relief-auth-field" htmlFor="relief-email">
              Email address
              <Input
                id="relief-email"
                type="email"
                autoComplete="email"
                placeholder="you@organization.org"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="relief-auth-field" htmlFor="relief-password">
              Password
              <Input
                id="relief-password"
                type="password"
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>
            <Button className="mt-1 w-full" type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
              {mode === "sign-in" ? "Sign in" : "Create account"}
            </Button>
          </form>

          {mode === "sign-in" ? (
            <div className="mt-3 text-right">
              <Link className="text-xs font-medium text-primary underline-offset-4 hover:underline" to="/reset-password">
                Forgot password?
              </Link>
            </div>
          ) : null}

          <div className="relief-auth-divider">or continue with</div>
          <div className="grid gap-2">
            <Button
              className="provider-google w-full gap-2"
              variant="outline"
              type="button"
              disabled={busy}
              onClick={() => void signInWithProvider("google")}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              Continue with Google
            </Button>
            <Button
              className="w-full"
              variant="outline"
              type="button"
              disabled={busy}
              onClick={() => void signInWithProvider("lovable")}
            >
              <LovableMark />
              Continue with Lovable
            </Button>
          </div>

          <div className="mt-3 border-t border-border pt-3">
            <Button className="w-full" variant="secondary" type="button" disabled={busy} onClick={onOpenSample}>
              Open sample workspace
            </Button>
            <p className="mt-2 text-center text-xs text-muted-foreground">Explore fictional records without signing in.</p>
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            {mode === "sign-in" ? "New to the workspace?" : "Already have an account?"}{" "}
            <Button
              className="h-auto p-0 text-xs font-semibold text-primary"
              variant="link"
              type="button"
              onClick={() => {
                setMode(mode === "sign-in" ? "sign-up" : "sign-in");
                setError("");
                setNotice("");
              }}
            >
              {mode === "sign-in" ? "Create an account" : "Sign in"}
            </Button>
          </p>
          <div className="mt-8 border-t border-border pt-4 text-center text-xs text-muted-foreground">
            Staff accounts use login email only. Assistance is recorded as anonymous totals.
          </div>
        </div>
      </section>
    </main>
  );
}

function WorkspaceSetup({
  userId,
  email,
  onJoined,
  onSignOut,
}: {
  userId: string;
  email: string;
  onJoined: (organizationId: string) => void;
  onSignOut: () => void;
}) {
  const queryClient = useQueryClient();
  const [teamName, setTeamName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refreshMembership(organizationId: string) {
    await queryClient.invalidateQueries({ queryKey: ["relief-organizations", userId] });
    onJoined(organizationId);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsedName = teamNameSchema.safeParse(teamName);
    if (!parsedName.success) {
      setError(parsedName.error.issues[0]?.message ?? "Enter a workspace name.");
      return;
    }
    setBusy(true);
    try {
      const id = await createTeam(parsedName.data, userId);
      await refreshMembership(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The workspace could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsedCode = workspaceInviteSchema.safeParse(inviteCode.trim());
    if (!parsedCode.success) {
      setError("Enter the full invitation code shared by your teammate.");
      return;
    }
    setBusy(true);
    try {
      const id = await joinTeam(parsedCode.data, userId);
      await refreshMembership(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This workspace could not be joined.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-background px-5 pb-12">
      <div className="relief-setup-shell">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div className="relief-brand">
            <div className="relief-brand-mark"><HeartPulse size={22} aria-hidden="true" /></div>
            <div>
              <div className="relief-brand-title">Relief Operations</div>
              <div className="relief-brand-subtitle">Signed in as {email}</div>
            </div>
          </div>
          <Button variant="ghost" size="sm" type="button" onClick={onSignOut}>
            <LogOut aria-hidden="true" /> Sign out
          </Button>
        </div>
        <div className="relief-setup-heading">
          <h1>Set up your team space</h1>
          <p>Create a workspace for your nonprofit or join one using a teammate’s invitation code.</p>
        </div>
        {error ? <div className="relief-error mb-4" role="alert">{error}</div> : null}
        <div className="relief-setup-grid">
          <section className="relief-setup-option">
            <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
              <Users size={18} aria-hidden="true" />
            </div>
            <h2>Create a team workspace</h2>
            <p>Your account becomes the workspace owner. You can invite colleagues after setup.</p>
            <form className="grid gap-12" onSubmit={handleCreate}>
              <label className="relief-form-label" htmlFor="workspace-name">
                Organization name
                <Input
                  id="workspace-name"
                  value={teamName}
                  onChange={(event) => setTeamName(event.target.value)}
                  placeholder="Example: Harbor Relief Team"
                  required
                />
              </label>
              <Button type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                Create workspace
              </Button>
            </form>
          </section>
          <section className="relief-setup-option">
            <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-accent text-accent-foreground">
              <Copy size={17} aria-hidden="true" />
            </div>
            <h2>Join an existing workspace</h2>
            <p>Ask a current team member for their invitation code.</p>
            <form className="grid gap-12" onSubmit={handleJoin}>
              <label className="relief-form-label" htmlFor="invite-code">
                Invitation code
                <Input
                  id="invite-code"
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  placeholder="workspace-id.invitation-code"
                  autoComplete="off"
                  required
                />
              </label>
              <Button type="submit" variant="outline" disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                Join workspace
              </Button>
            </form>
          </section>
        </div>
        <div className="mt-5 text-xs text-muted-foreground">
          Assistance requests in this workspace are recorded as counts by area only.
        </div>
      </div>
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
  note,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  note: string;
}) {
  return (
    <div className="relief-stat-card">
      <div>
        <div className="relief-stat-label">{label}</div>
        <div className="relief-stat-number">{value.toLocaleString()}</div>
        <div className="relief-stat-note">{note}</div>
      </div>
      <div className="relief-stat-icon">{icon}</div>
    </div>
  );
}

function Overview({
  data,
  onNavigate,
  onAdd,
}: {
  data: ReliefData;
  onNavigate: (section: Section) => void;
  onAdd: (type?: RecordType) => void;
}) {
  const openRequests = data.requests.filter((request) => request.status !== "fulfilled");
  const urgentRequests = openRequests.filter((request) => request.priority === "urgent");
  const activeDeliveries = data.deliveries.filter(
    (delivery) => delivery.status === "in_transit" || delivery.status === "delayed",
  );
  const lowStock = data.inventory.filter((item) => item.quantity <= item.minimum_stock);
  const activeSites = data.sites.filter((site) => site.status === "active");

  return (
    <>
      <div className="relief-heading-row">
        <div>
          <h2>Current operations</h2>
          <p>Shared totals across your organization. Beneficiary identities are not recorded.</p>
        </div>
        <Button type="button" onClick={() => onAdd()}><Plus aria-hidden="true" /> Add record</Button>
      </div>
      <div className="relief-stat-grid">
        <StatCard icon={<Boxes size={18} aria-hidden="true" />} label="Stock lines" value={data.inventory.length} note={`${lowStock.length} at or below reorder point`} />
        <StatCard icon={<ClipboardList size={18} aria-hidden="true" />} label="Open requests" value={openRequests.length} note={`${urgentRequests.length} marked urgent`} />
        <StatCard icon={<Truck size={18} aria-hidden="true" />} label="Deliveries moving" value={activeDeliveries.length} note={`${data.deliveries.length} total deliveries`} />
        <StatCard icon={<MapPinned size={18} aria-hidden="true" />} label="Active field sites" value={activeSites.length} note={`${data.sites.reduce((sum, site) => sum + site.people_supported, 0).toLocaleString()} people supported, total`} />
      </div>

      <div className="relief-overview-grid">
        <section className="relief-panel">
          <div className="relief-panel-header">
            <div>
              <h3 className="relief-panel-title">Priority requests</h3>
              <p className="relief-panel-caption">Aggregate needs waiting for follow-up</p>
            </div>
            <Button variant="ghost" size="sm" type="button" onClick={() => onNavigate("requests")}>
              View all <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          {openRequests.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={20} aria-hidden="true" />}
              title="No open requests"
              description="New requests can be added as anonymous totals by area."
              action={<Button type="button" variant="outline" size="sm" onClick={() => onAdd("request")}>Add a request</Button>}
            />
          ) : (
            <div className="relief-list">
              {[...openRequests]
                .sort((a, b) => ["urgent", "high", "routine"].indexOf(a.priority) - ["urgent", "high", "routine"].indexOf(b.priority))
                .slice(0, 5)
                .map((request) => (
                  <div className="relief-list-row" key={request.id}>
                    <div className="relief-list-main">
                      <div className="relief-list-title">{request.request_type}</div>
                      <div className="relief-list-meta">{request.area} · {request.quantity.toLocaleString()} requested</div>
                    </div>
                    <StatusPill label={statusLabel(request.priority)} tone={requestTone(request.priority)} />
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="relief-panel">
          <div className="relief-panel-header">
            <div>
              <h3 className="relief-panel-title">Stock watch</h3>
              <p className="relief-panel-caption">Items at or below their reorder point</p>
            </div>
            <Button variant="ghost" size="sm" type="button" onClick={() => onNavigate("inventory")}>
              Inventory <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          {lowStock.length === 0 ? (
            <EmptyState
              icon={<Package size={20} aria-hidden="true" />}
              title="No stock alerts"
              description="Items will appear here when stock reaches their reorder point."
              action={<Button type="button" variant="outline" size="sm" onClick={() => onAdd("inventory")}>Add stock item</Button>}
            />
          ) : (
            <div className="relief-list">
              {lowStock.slice(0, 5).map((item) => (
                <div className="relief-list-row" key={item.id}>
                  <div className="relief-list-main">
                    <div className="relief-list-title">{item.name}</div>
                    <div className="relief-list-meta">{item.category} · reorder at {item.minimum_stock} {item.unit}</div>
                  </div>
                  <StatusPill label={`${item.quantity} ${item.unit}`} tone={item.quantity === 0 ? "critical" : "warning"} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="relief-panel">
          <div className="relief-panel-header">
            <div>
              <h3 className="relief-panel-title">Deliveries in motion</h3>
              <p className="relief-panel-caption">Planned arrivals and exceptions</p>
            </div>
            <Button variant="ghost" size="sm" type="button" onClick={() => onNavigate("deliveries")}>
              Deliveries <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          {activeDeliveries.length === 0 ? (
            <EmptyState
              icon={<Truck size={20} aria-hidden="true" />}
              title="No deliveries moving"
              description="Planned shipments will appear here as your team adds them."
              action={<Button type="button" variant="outline" size="sm" onClick={() => onAdd("delivery")}>Plan a delivery</Button>}
            />
          ) : (
            <div className="relief-list">
              {activeDeliveries.slice(0, 5).map((delivery) => (
                <div className="relief-list-row" key={delivery.id}>
                  <div className="relief-list-main">
                    <div className="relief-list-title">{delivery.reference} · {delivery.destination}</div>
                    <div className="relief-list-meta">{delivery.packages.toLocaleString()} packages · {dateLabel(delivery.eta)}</div>
                  </div>
                  <StatusPill label={statusLabel(delivery.status)} tone={deliveryTone(delivery.status)} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="relief-panel">
          <div className="relief-panel-header">
            <div>
              <h3 className="relief-panel-title">Field coverage</h3>
              <p className="relief-panel-caption">Active sites and anonymous reach totals</p>
            </div>
            <Button variant="ghost" size="sm" type="button" onClick={() => onNavigate("sites")}>
              Field sites <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          {data.sites.length === 0 ? (
            <EmptyState
              icon={<MapPin size={20} aria-hidden="true" />}
              title="No field sites yet"
              description="Add sites and update the total number of people supported."
              action={<Button type="button" variant="outline" size="sm" onClick={() => onAdd("site")}>Add a field site</Button>}
            />
          ) : (
            <div className="relief-list">
              {data.sites.slice(0, 5).map((site) => (
                <div className="relief-list-row" key={site.id}>
                  <div className="relief-list-main">
                    <div className="relief-list-title">{site.name}</div>
                    <div className="relief-list-meta">{site.area} · {site.people_supported.toLocaleString()} people supported</div>
                  </div>
                  <StatusPill label={statusLabel(site.status)} tone={site.status === "active" ? "success" : "neutral"} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function InventoryTable({
  items,
  filter,
  onAdjust,
}: {
  items: InventoryItem[];
  filter: string;
  onAdjust: (item: InventoryItem, amount: -1 | 1) => void;
}) {
  const visible = items.filter((item) => `${item.name} ${item.category} ${item.unit}`.toLowerCase().includes(filter.toLowerCase()));
  if (items.length === 0) {
    return <EmptyState icon={<Package size={20} aria-hidden="true" />} title="No inventory recorded" description="Add supply lines and set a reorder point for each item." />;
  }
  if (visible.length === 0) {
    return <EmptyState icon={<Search size={20} aria-hidden="true" />} title="No matching supplies" description="Try another item or category." />;
  }
  return (
    <div className="relief-table-panel">
      <div className="relief-table-scroll">
        <table className="relief-table">
          <thead><tr><th>Supply</th><th>Category</th><th>On hand</th><th>Reorder point</th><th>Stock status</th><th>Adjust</th></tr></thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id}>
                <td><span className="relief-table-primary">{item.name}</span></td>
                <td>{item.category}</td>
                <td><span className="relief-table-primary">{item.quantity.toLocaleString()}</span> {item.unit}</td>
                <td>{item.minimum_stock.toLocaleString()} {item.unit}</td>
                <td><StatusPill label={item.quantity <= item.minimum_stock ? item.quantity === 0 ? "Out of stock" : "Reorder" : "Available"} tone={item.quantity <= item.minimum_stock ? item.quantity === 0 ? "critical" : "warning" : "success"} /></td>
                <td>
                  <div className="relief-row-actions">
                    <Button type="button" variant="outline" size="icon" title={`Remove one ${item.name}`} aria-label={`Remove one ${item.name}`} disabled={item.quantity === 0} onClick={() => onAdjust(item, -1)}>
                      <span aria-hidden="true">−</span>
                    </Button>
                    <Button type="button" variant="outline" size="icon" title={`Add one ${item.name}`} aria-label={`Add one ${item.name}`} onClick={() => onAdjust(item, 1)}>
                      <Plus aria-hidden="true" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DeliveriesTable({
  deliveries,
  filter,
  onAdvance,
}: {
  deliveries: Delivery[];
  filter: string;
  onAdvance: (delivery: Delivery, status: Delivery["status"]) => void;
}) {
  const visible = deliveries.filter((delivery) => `${delivery.reference} ${delivery.destination} ${delivery.contents} ${delivery.status}`.toLowerCase().includes(filter.toLowerCase()));
  if (deliveries.length === 0) {
    return <EmptyState icon={<Truck size={20} aria-hidden="true" />} title="No deliveries recorded" description="Plan a shipment with a destination, contents, and expected arrival." />;
  }
  if (visible.length === 0) {
    return <EmptyState icon={<Search size={20} aria-hidden="true" />} title="No matching deliveries" description="Try another destination, reference, or status." />;
  }
  return (
    <div className="relief-table-panel">
      <div className="relief-table-scroll">
        <table className="relief-table">
          <thead><tr><th>Reference</th><th>Shipment</th><th>Destination</th><th>Packages</th><th>Arrival</th><th>Status</th><th>Next step</th></tr></thead>
          <tbody>
            {visible.map((delivery) => (
              <tr key={delivery.id}>
                <td><span className="relief-table-primary">{delivery.reference}</span></td>
                <td><span className="relief-table-primary">{delivery.contents}</span></td>
                <td>{delivery.destination}</td>
                <td>{delivery.packages.toLocaleString()}</td>
                <td>{dateLabel(delivery.eta)}</td>
                <td><StatusPill label={statusLabel(delivery.status)} tone={deliveryTone(delivery.status)} /></td>
                <td>
                  {delivery.status !== "delivered" ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => onAdvance(delivery, delivery.status === "planned" ? "in_transit" : "delivered")}>
                      {delivery.status === "planned" ? "Dispatch" : "Mark arrived"}
                    </Button>
                  ) : <span className="text-xs text-muted-foreground">Complete</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RequestsTable({
  requests,
  filter,
  onAdvance,
}: {
  requests: ReliefRequest[];
  filter: string;
  onAdvance: (request: ReliefRequest, status: ReliefRequest["status"]) => void;
}) {
  const visible = requests.filter((request) => `${request.area} ${request.request_type} ${request.priority} ${request.status}`.toLowerCase().includes(filter.toLowerCase()));
  if (requests.length === 0) {
    return <EmptyState icon={<ClipboardList size={20} aria-hidden="true" />} title="No requests recorded" description="Capture total quantities by area. Do not enter individual names or contact details." />;
  }
  if (visible.length === 0) {
    return <EmptyState icon={<Search size={20} aria-hidden="true" />} title="No matching requests" description="Try another area, need, or priority." />;
  }
  return (
    <div className="relief-table-panel">
      <div className="relief-table-scroll">
        <table className="relief-table">
          <thead><tr><th>Need</th><th>Area</th><th>Total requested</th><th>Priority</th><th>Status</th><th>Next step</th></tr></thead>
          <tbody>
            {visible.map((request) => (
              <tr key={request.id}>
                <td><span className="relief-table-primary">{request.request_type}</span><span className="relief-table-secondary">Needed by {dateLabel(request.needed_by)}</span></td>
                <td>{request.area}</td>
                <td>{request.quantity.toLocaleString()}</td>
                <td><StatusPill label={statusLabel(request.priority)} tone={requestTone(request.priority)} /></td>
                <td><StatusPill label={statusLabel(request.status)} tone={request.status === "fulfilled" ? "success" : request.status === "in_progress" ? "info" : "neutral"} /></td>
                <td>
                  {request.status === "open" ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => onAdvance(request, "in_progress")}>Start review</Button>
                  ) : request.status === "in_progress" ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => onAdvance(request, "fulfilled")}>Mark supplied</Button>
                  ) : <span className="text-xs text-muted-foreground">Complete</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FieldSites({
  sites,
  filter,
  onStatusChange,
}: {
  sites: FieldSite[];
  filter: string;
  onStatusChange: (site: FieldSite, status: "active" | "standby" | "closed") => void;
}) {
  const visible = sites.filter((site) => `${site.name} ${site.area} ${site.status} ${site.stock_level}`.toLowerCase().includes(filter.toLowerCase()));
  if (sites.length === 0) {
    return <div className="relief-table-panel"><EmptyState icon={<MapPin size={20} aria-hidden="true" />} title="No field sites recorded" description="Add a site and keep active-team and people-supported figures as totals." /></div>;
  }
  if (visible.length === 0) {
    return <div className="relief-table-panel"><EmptyState icon={<Search size={20} aria-hidden="true" />} title="No matching sites" description="Try another site, area, or stock status." /></div>;
  }
  return (
    <div className="relief-sites-grid">
      {visible.map((site) => (
        <article className="relief-site-card" key={site.id}>
          <div className="relief-panel-header">
            <div className="min-w-0">
              <h3>{site.name}</h3>
              <div className="relief-site-area"><MapPin size={13} aria-hidden="true" />{site.area}</div>
            </div>
            <StatusPill label={statusLabel(site.stock_level)} tone={site.stock_level === "critical" ? "critical" : site.stock_level === "low" ? "warning" : "success"} />
          </div>
          <div className="relief-site-metrics">
            <div><div className="relief-site-metric-label">Active teams</div><div className="relief-site-metric-value">{site.teams_active.toLocaleString()}</div></div>
            <div><div className="relief-site-metric-label">People supported</div><div className="relief-site-metric-value">{site.people_supported.toLocaleString()}</div></div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <StatusPill label={statusLabel(site.status)} tone={site.status === "active" ? "success" : "neutral"} />
            <label className="sr-only" htmlFor={`site-status-${site.id}`}>Change status for {site.name}</label>
            <select
              id={`site-status-${site.id}`}
              className="relief-form-select w-auto"
              value={site.status}
              onChange={(event) => onStatusChange(site, event.target.value as "active" | "standby" | "closed")}
            >
              <option value="active">Active</option>
              <option value="standby">Standby</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        </article>
      ))}
    </div>
  );
}

function NewRecordFields({ type }: { type: RecordType }) {
  if (type === "inventory") {
    return (
      <div className="relief-form-grid">
        <label className="relief-form-label relief-form-span" htmlFor="record-name">Supply name<Input id="record-name" name="name" required /></label>
        <label className="relief-form-label" htmlFor="record-category">Category<select className="relief-form-select" id="record-category" name="category"><option>Food & water</option><option>Medical</option><option>Shelter</option><option>Hygiene</option><option>Other</option></select></label>
        <label className="relief-form-label" htmlFor="record-unit">Unit<Input id="record-unit" name="unit" placeholder="boxes" required /></label>
        <label className="relief-form-label" htmlFor="record-quantity">Current stock<Input id="record-quantity" name="quantity" type="number" min="0" step="1" defaultValue="0" required /></label>
        <label className="relief-form-label" htmlFor="record-minimum">Reorder point<Input id="record-minimum" name="minimum_stock" type="number" min="0" step="1" defaultValue="0" required /></label>
      </div>
    );
  }
  if (type === "delivery") {
    return (
      <div className="relief-form-grid">
        <label className="relief-form-label" htmlFor="delivery-reference">Reference<Input id="delivery-reference" name="reference" placeholder="DEL-024" required /></label>
        <label className="relief-form-label" htmlFor="delivery-destination">Destination area<Input id="delivery-destination" name="destination" placeholder="East Ward" required /></label>
        <label className="relief-form-label relief-form-span" htmlFor="delivery-contents">Shipment contents<Input id="delivery-contents" name="contents" placeholder="Water containers, hygiene kits" required /></label>
        <label className="relief-form-label" htmlFor="delivery-packages">Package count<Input id="delivery-packages" name="packages" type="number" min="0" step="1" defaultValue="1" required /></label>
        <label className="relief-form-label" htmlFor="delivery-eta">Expected arrival<input className="relief-form-select" id="delivery-eta" name="eta" type="date" /></label>
        <label className="relief-form-label relief-form-span" htmlFor="delivery-status">Status<select className="relief-form-select" id="delivery-status" name="status"><option value="planned">Planned</option><option value="in_transit">In transit</option><option value="delayed">Delayed</option><option value="delivered">Delivered</option></select></label>
      </div>
    );
  }
  if (type === "request") {
    return (
      <div className="relief-form-grid">
        <label className="relief-form-label" htmlFor="request-area">Area<Input id="request-area" name="area" placeholder="River Ward" required /></label>
        <label className="relief-form-label" htmlFor="request-type">Need type<Input id="request-type" name="request_type" placeholder="Clean water" required /></label>
        <label className="relief-form-label" htmlFor="request-quantity">Total quantity requested<Input id="request-quantity" name="quantity" type="number" min="0" step="1" defaultValue="1" required /></label>
        <label className="relief-form-label" htmlFor="request-priority">Priority<select className="relief-form-select" id="request-priority" name="priority"><option value="routine">Routine</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
        <label className="relief-form-label" htmlFor="request-needed-by">Needed by<input className="relief-form-select" id="request-needed-by" name="needed_by" type="date" /></label>
        <label className="relief-form-label" htmlFor="request-status">Status<select className="relief-form-select" id="request-status" name="status"><option value="open">Open</option><option value="in_progress">In progress</option><option value="fulfilled">Fulfilled</option></select></label>
        <div className="relief-form-note relief-form-span">Record the combined count for an area. Do not add names, phone numbers, or personal contact details.</div>
      </div>
    );
  }
  return (
    <div className="relief-form-grid">
      <label className="relief-form-label" htmlFor="site-name">Site name<Input id="site-name" name="name" placeholder="North Distribution Point" required /></label>
      <label className="relief-form-label" htmlFor="site-area">Area<Input id="site-area" name="area" placeholder="North Ward" required /></label>
      <label className="relief-form-label" htmlFor="site-teams">Active teams<Input id="site-teams" name="teams_active" type="number" min="0" step="1" defaultValue="0" required /></label>
      <label className="relief-form-label" htmlFor="site-people">People supported, total<Input id="site-people" name="people_supported" type="number" min="0" step="1" defaultValue="0" required /></label>
      <label className="relief-form-label" htmlFor="site-stock">Stock level<select className="relief-form-select" id="site-stock" name="stock_level"><option value="good">Good</option><option value="low">Low</option><option value="critical">Critical</option></select></label>
      <label className="relief-form-label" htmlFor="site-status">Site status<select className="relief-form-select" id="site-status" name="status"><option value="active">Active</option><option value="standby">Standby</option><option value="closed">Closed</option></select></label>
      <div className="relief-form-note relief-form-span">Reach figures are totals only. Do not enter individual recipient information.</div>
    </div>
  );
}

export function ReliefTracker() {
  const queryClient = useQueryClient();
  const { session, loading: authLoading } = useAuthSession();
  const [isSampleMode, setIsSampleMode] = useState(false);
  const [sampleData, setSampleData] = useState<ReliefData>(createSampleReliefData);
  const user = session?.user;
  const userId = user?.id;
  const email = isSampleMode ? "Sample mode" : user?.email ?? "Team member";
  const [section, setSection] = useState<Section>("overview");
  const [selectedOrganizationId, setSelectedOrganizationId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [newRecordOpen, setNewRecordOpen] = useState(false);
  const [newRecordType, setNewRecordType] = useState<RecordType>("request");
  const [teamDialogOpen, setTeamDialogOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [inviteFeedback, setInviteFeedback] = useState("");

  const organizationsQuery = useQuery({
    queryKey: ["relief-organizations", userId],
    queryFn: loadOrganizations,
    enabled: Boolean(userId),
  });
  const organizations = isSampleMode ? [SAMPLE_ORGANIZATION] : organizationsQuery.data ?? [];
  const activeOrganization = isSampleMode
    ? SAMPLE_ORGANIZATION
    : organizations.find((organization) => organization.id === selectedOrganizationId) ?? organizations[0];

  const reliefQuery = useQuery({
    queryKey: ["relief-data", activeOrganization?.id],
    queryFn: () => {
      if (!activeOrganization) throw new Error("Choose a workspace to view its records.");
      return loadReliefData(activeOrganization.id);
    },
    enabled: Boolean(activeOrganization) && !isSampleMode,
  });
  const data = isSampleMode ? sampleData : reliefQuery.data ?? emptyData;

  const refreshReliefData = async () => {
    if (activeOrganization && !isSampleMode) {
      await queryClient.invalidateQueries({ queryKey: ["relief-data", activeOrganization.id] });
    }
  };

  const addRecordMutation = useMutation({
    mutationFn: async (payload: NewRecordPayload) => {
      if (isSampleMode) {
        const now = new Date().toISOString();
        const sampleOrganizationId = SAMPLE_ORGANIZATION.id;
        setSampleData((current) => ({
          inventory: payload.kind === "inventory" ? [{ ...payload.data, id: crypto.randomUUID(), organization_id: sampleOrganizationId, updated_at: now }, ...current.inventory] : current.inventory,
          deliveries: payload.kind === "delivery" ? [{ ...payload.data, id: crypto.randomUUID(), organization_id: sampleOrganizationId, created_at: now, updated_at: now }, ...current.deliveries] : current.deliveries,
          requests: payload.kind === "request" ? [{ ...payload.data, id: crypto.randomUUID(), organization_id: sampleOrganizationId, created_at: now, updated_at: now }, ...current.requests] : current.requests,
          sites: payload.kind === "site" ? [{ ...payload.data, id: crypto.randomUUID(), organization_id: sampleOrganizationId, updated_at: now }, ...current.sites] : current.sites,
        }));
        return;
      }
      if (!activeOrganization) throw new Error("Choose a workspace first.");
      switch (payload.kind) {
        case "inventory": return addInventoryItem(activeOrganization.id, payload.data);
        case "delivery": return addDelivery(activeOrganization.id, payload.data);
        case "request": return addReliefRequest(activeOrganization.id, payload.data);
        case "site": return addFieldSite(activeOrganization.id, payload.data);
      }
    },
    onSuccess: refreshReliefData,
    onError: (error) => setActionError(error instanceof Error ? error.message : "The record could not be saved."),
  });

  const adjustStockMutation = useMutation({
    mutationFn: async ({ item, amount }: { item: InventoryItem; amount: -1 | 1 }) => {
      if (isSampleMode) {
        setSampleData((current) => ({
          ...current,
          inventory: current.inventory.map((sampleItem) => sampleItem.id === item.id
            ? { ...sampleItem, quantity: Math.max(0, sampleItem.quantity + amount), updated_at: new Date().toISOString() }
            : sampleItem),
        }));
        return;
      }
      if (!activeOrganization) throw new Error("Choose a workspace first.");
      return adjustInventory(activeOrganization.id, item, amount);
    },
    onSuccess: refreshReliefData,
    onError: (error) => setActionError(error instanceof Error ? error.message : "Stock could not be adjusted."),
  });

  const deliveryMutation = useMutation({
    mutationFn: async ({ delivery, status }: { delivery: Delivery; status: Delivery["status"] }) => {
      if (isSampleMode) {
        setSampleData((current) => ({
          ...current,
          deliveries: current.deliveries.map((sampleDelivery) => sampleDelivery.id === delivery.id
            ? { ...sampleDelivery, status, updated_at: new Date().toISOString() }
            : sampleDelivery),
        }));
        return;
      }
      if (!activeOrganization) throw new Error("Choose a workspace first.");
      return setDeliveryStatus(activeOrganization.id, delivery.id, status);
    },
    onSuccess: refreshReliefData,
    onError: (error) => setActionError(error instanceof Error ? error.message : "The delivery could not be updated."),
  });

  const requestMutation = useMutation({
    mutationFn: async ({ request, status }: { request: ReliefRequest; status: ReliefRequest["status"] }) => {
      if (isSampleMode) {
        setSampleData((current) => ({
          ...current,
          requests: current.requests.map((sampleRequest) => sampleRequest.id === request.id
            ? { ...sampleRequest, status, updated_at: new Date().toISOString() }
            : sampleRequest),
        }));
        return;
      }
      if (!activeOrganization) throw new Error("Choose a workspace first.");
      return setRequestStatus(activeOrganization.id, request.id, status);
    },
    onSuccess: refreshReliefData,
    onError: (error) => setActionError(error instanceof Error ? error.message : "The request could not be updated."),
  });

  const siteMutation = useMutation({
    mutationFn: async ({ site, status }: { site: FieldSite; status: "active" | "standby" | "closed" }) => {
      if (isSampleMode) {
        setSampleData((current) => ({
          ...current,
          sites: current.sites.map((sampleSite) => sampleSite.id === site.id
            ? { ...sampleSite, status, updated_at: new Date().toISOString() }
            : sampleSite),
        }));
        return;
      }
      if (!activeOrganization) throw new Error("Choose a workspace first.");
      return setFieldSiteStatus(activeOrganization.id, site.id, status);
    },
    onSuccess: refreshReliefData,
    onError: (error) => setActionError(error instanceof Error ? error.message : "The field site could not be updated."),
  });

  const addRecord = (type?: RecordType) => {
    const sectionType: Record<Section, RecordType> = {
      overview: "request",
      inventory: "inventory",
      deliveries: "delivery",
      requests: "request",
      sites: "site",
    };
    setNewRecordType(type ?? sectionType[section]);
    setFormError("");
    setNewRecordOpen(true);
  };

  async function submitNewRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setActionError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    let payload: NewRecordPayload | null = null;

    if (newRecordType === "inventory") {
      const parsed = inventoryItemSchema.safeParse({
        name: valueFromForm(form, "name"),
        category: valueFromForm(form, "category"),
        unit: valueFromForm(form, "unit"),
        quantity: countFromForm(form, "quantity"),
        minimum_stock: countFromForm(form, "minimum_stock"),
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Check the supply details.");
        return;
      }
      payload = { kind: "inventory", data: parsed.data };
    } else if (newRecordType === "delivery") {
      const parsed = deliverySchema.safeParse({
        reference: valueFromForm(form, "reference"),
        destination: valueFromForm(form, "destination"),
        contents: valueFromForm(form, "contents"),
        packages: countFromForm(form, "packages"),
        status: valueFromForm(form, "status"),
        eta: valueFromForm(form, "eta") || null,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Check the delivery details.");
        return;
      }
      payload = { kind: "delivery", data: parsed.data };
    } else if (newRecordType === "request") {
      const parsed = reliefRequestSchema.safeParse({
        area: valueFromForm(form, "area"),
        request_type: valueFromForm(form, "request_type"),
        quantity: countFromForm(form, "quantity"),
        priority: valueFromForm(form, "priority"),
        status: valueFromForm(form, "status"),
        needed_by: valueFromForm(form, "needed_by") || null,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Check the request details.");
        return;
      }
      payload = { kind: "request", data: parsed.data };
    } else {
      const parsed = fieldSiteSchema.safeParse({
        name: valueFromForm(form, "name"),
        area: valueFromForm(form, "area"),
        status: valueFromForm(form, "status"),
        teams_active: countFromForm(form, "teams_active"),
        people_supported: countFromForm(form, "people_supported"),
        stock_level: valueFromForm(form, "stock_level"),
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Check the field-site details.");
        return;
      }
      payload = { kind: "site", data: parsed.data };
    }

    try {
      if (!payload) return;
      await addRecordMutation.mutateAsync(payload);
      formElement.reset();
      setNewRecordOpen(false);
    } catch {
      // The mutation error is shown above the current view.
    }
  }

  async function signOut() {
    if (isSampleMode) {
      setIsSampleMode(false);
      setSampleData(createSampleReliefData());
      setSection("overview");
      return;
    }
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
  }

  if (authLoading) return <LoadingView label="Opening secure workspace…" />;
  if (!userId && !isSampleMode) return <AuthScreen onOpenSample={() => setIsSampleMode(true)} />;
  if (!isSampleMode && organizationsQuery.isLoading) return <LoadingView label="Loading team workspaces…" />;
  if (!isSampleMode && organizationsQuery.isError) {
    return <ErrorScreen title="Team workspaces could not load" message={organizationsQuery.error.message} onRetry={() => void organizationsQuery.refetch()} />;
  }
  if (!isSampleMode && organizations.length === 0) {
    if (!userId) return <AuthScreen onOpenSample={() => setIsSampleMode(true)} />;
    return <WorkspaceSetup userId={userId} email={email} onJoined={setSelectedOrganizationId} onSignOut={() => void signOut()} />;
  }
  if (!activeOrganization || (!isSampleMode && reliefQuery.isLoading)) return <LoadingView label="Loading relief records…" />;
  if (!isSampleMode && reliefQuery.isError) {
    return <ErrorScreen title="Relief records could not load" message={reliefQuery.error.message} onRetry={() => void reliefQuery.refetch()} />;
  }

  const currentOrganization = activeOrganization;
  const isOwner = !isSampleMode && currentOrganization.owner_user_id === userId;
  const viewConfig: Record<Section, { title: string; subtitle: string }> = {
    overview: { title: "Operations overview", subtitle: "A shared picture of current relief work." },
    inventory: { title: "Aid inventory", subtitle: "Supply counts and reorder thresholds." },
    deliveries: { title: "Deliveries", subtitle: "Shipment destinations, timing, and progress." },
    requests: { title: "Relief requests", subtitle: "Anonymous needs by area and aggregate quantity." },
    sites: { title: "Field sites", subtitle: "Operational status and aggregate reach totals." },
  };

  async function copyInviteCode() {
    try {
      await navigator.clipboard.writeText(`${currentOrganization.id}.${currentOrganization.invite_code}`);
      setInviteFeedback("Invitation code copied.");
    } catch {
      setInviteFeedback("Copy was unavailable. Select the code above to copy it.");
    }
  }

  async function rotateInviteCode() {
    try {
      const newCode = await rotateTeamInvite(currentOrganization.id);
      setInviteFeedback("A new invitation code is ready. The previous code no longer works.");
      await queryClient.invalidateQueries({ queryKey: ["relief-organizations", userId] });
      setSelectedOrganizationId(currentOrganization.id);
      setInviteFeedback(`New code: ${currentOrganization.id}.${newCode}`);
    } catch (caught) {
      setInviteFeedback(caught instanceof Error ? caught.message : "The invitation code could not be changed.");
    }
  }

  return (
    <div className="relief-app">
      <aside className="relief-sidebar">
        <div className="relief-brand">
          <div className="relief-brand-mark"><HeartPulse size={22} aria-hidden="true" /></div>
          <div>
            <div className="relief-brand-title">Relief Operations</div>
            <div className="relief-brand-subtitle">Team coordination</div>
          </div>
        </div>
        <nav className="relief-nav" aria-label="Operations views">
          <div className="relief-nav-label">Workspace</div>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                className="relief-nav-button"
                variant="ghost"
                type="button"
                data-active={section === item.id}
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => {
                  setSection(item.id);
                  setFilter("");
                  setActionError("");
                }}
              >
                <Icon size={17} aria-hidden="true" /> {item.label}
              </Button>
            );
          })}
        </nav>
        <div className="relief-sidebar-footer">
          <div className="mb-2 flex items-center gap-2 text-rail-foreground">
            <ShieldCheck size={15} aria-hidden="true" /> {isSampleMode ? "Sample workspace" : "Team-only access"}
          </div>
          {isSampleMode ? "Fictional records. Changes reset when you leave." : "Records are limited to signed-in workspace members."}
        </div>
      </aside>

      <main className="relief-main">
        <div className="relief-content">
          <header className="relief-topbar">
            <div className="min-w-0">
              <h1 className="relief-title">{viewConfig[section].title}</h1>
              <p className="relief-subtitle">{viewConfig[section].subtitle}</p>
            </div>
            <div className="relief-top-actions">
              {organizations.length > 1 ? (
                <label className="sr-only" htmlFor="active-workspace">Switch workspace</label>
              ) : null}
              {organizations.length > 1 ? (
                <select
                  id="active-workspace"
                  className="relief-form-select max-w-48"
                  value={activeOrganization.id}
                  onChange={(event) => setSelectedOrganizationId(event.target.value)}
                >
                  {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
                </select>
              ) : <span className="relief-account">{currentOrganization.name}</span>}
              {!isSampleMode ? (
                <Button variant="outline" size="sm" type="button" onClick={() => { setTeamDialogOpen(true); setInviteFeedback(""); }} title="Invite teammates">
                  <Users aria-hidden="true" /> Team
                </Button>
              ) : null}
              <span className="relief-account" title={email}>{email}</span>
              <Button variant="ghost" size="icon" type="button" title="Sign out" aria-label="Sign out" onClick={() => void signOut()}>
                <LogOut aria-hidden="true" />
              </Button>
            </div>
          </header>

          {isSampleMode ? (
            <div className="mb-4 border-l-2 border-primary bg-secondary/60 px-3 py-2 text-xs text-secondary-foreground" role="note">
              Sample workspace · fictional records; changes reset when you leave.
            </div>
          ) : null}

          {actionError ? <div className="relief-error mb-4" role="alert">{actionError}</div> : null}

          {section === "overview" ? (
            <Overview data={data} onNavigate={setSection} onAdd={addRecord} />
          ) : (
            <>
              <div className="relief-heading-row">
                <div>
                  <h2>{section === "sites" ? "Operational sites" : viewConfig[section].title}</h2>
                  <p>{section === "requests" ? "Counts by area only; no beneficiary identities are stored." : viewConfig[section].subtitle}</p>
                </div>
                <div className="relief-inline">
                  <div className="relief-search-wrap">
                    <Search size={15} aria-hidden="true" />
                    <Input className="relief-search" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter records" aria-label="Filter records" />
                  </div>
                  <Button type="button" onClick={() => addRecord()}><Plus aria-hidden="true" /> Add record</Button>
                </div>
              </div>

              {section === "inventory" ? <InventoryTable items={data.inventory} filter={filter} onAdjust={(item, amount) => adjustStockMutation.mutate({ item, amount })} /> : null}
              {section === "deliveries" ? <DeliveriesTable deliveries={data.deliveries} filter={filter} onAdvance={(delivery, status) => deliveryMutation.mutate({ delivery, status })} /> : null}
              {section === "requests" ? <RequestsTable requests={data.requests} filter={filter} onAdvance={(request, status) => requestMutation.mutate({ request, status })} /> : null}
              {section === "sites" ? <FieldSites sites={data.sites} filter={filter} onStatusChange={(site, status) => siteMutation.mutate({ site, status })} /> : null}
            </>
          )}
        </div>
      </main>

      <Dialog open={newRecordOpen} onOpenChange={setNewRecordOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add {newRecordType === "inventory" ? "inventory item" : newRecordType === "delivery" ? "delivery" : newRecordType === "request" ? "relief request" : "field site"}</DialogTitle>
          <DialogDescription>Saved in {currentOrganization.name}. Keep assistance totals anonymous.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-5" onSubmit={submitNewRecord}>
            <label className="relief-form-label" htmlFor="record-type">
              Record type
              <select
                id="record-type"
                className="relief-form-select"
                value={newRecordType}
                onChange={(event) => setNewRecordType(event.target.value as RecordType)}
              >
                <option value="inventory">Aid inventory</option>
                <option value="delivery">Delivery</option>
                <option value="request">Relief request</option>
                <option value="site">Field site</option>
              </select>
            </label>
            <NewRecordFields type={newRecordType} />
            {formError ? <div className="relief-error" role="alert">{formError}</div> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewRecordOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addRecordMutation.isPending}>
                {addRecordMutation.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                Save record
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={teamDialogOpen} onOpenChange={setTeamDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Workspace access</DialogTitle>
          <DialogDescription>Share this code only with people who should join {currentOrganization.name}.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
          <div className="relief-code-display" aria-label="Workspace invitation code">{currentOrganization.id}.{currentOrganization.invite_code}</div>
            <div className="relief-inline flex-wrap">
              <Button type="button" variant="outline" onClick={() => void copyInviteCode()}><Copy aria-hidden="true" /> Copy code</Button>
              {isOwner ? (
                <Button type="button" variant="outline" onClick={() => void rotateInviteCode()}>
                  <RotateCcw aria-hidden="true" /> Create a new code
                </Button>
              ) : null}
            </div>
            {inviteFeedback ? <div className="text-xs text-muted-foreground" role="status">{inviteFeedback}</div> : null}
            <div className="relief-form-note">Anyone with the current code can join. Creating a new code disables the previous one.</div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setTeamDialogOpen(false)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ErrorScreen({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-lg bg-destructive/10 text-destructive">
          <AlertTriangle size={20} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <Button className="mt-5" type="button" onClick={onRetry}><RotateCcw aria-hidden="true" /> Try again</Button>
      </div>
    </div>
  );
}