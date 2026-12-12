import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, HeartPulse, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => ({
    meta: [
      { title: "Reset access | Relief Operations" },
      {
        name: "description",
        content: "Reset the password for your Relief Operations team account.",
      },
      { property: "og:title", content: "Reset access | Relief Operations" },
      {
        property: "og:description",
        content: "Reset the password for your Relief Operations team account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function ResetPasswordPage() {
  const [recovery, setRecovery] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    setRecovery(hash.get("type") === "recovery");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (recovery) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        setNotice("Your password has been updated. You can return to your team workspace.");
      } else {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (resetError) throw resetError;
        setNotice("If that address is registered, a password-reset link is on its way.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The password could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <section className="relief-setup-option w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <div className="relief-brand-mark"><HeartPulse size={21} aria-hidden="true" /></div>
          <div>
            <div className="font-semibold text-foreground">Relief Operations</div>
            <div className="text-xs text-muted-foreground">Team account access</div>
          </div>
        </div>
        <h1 className="m-0 text-xl font-semibold">{recovery ? "Choose a new password" : "Reset your password"}</h1>
        <p className="mb-5 mt-2 text-sm leading-6 text-muted-foreground">
          {recovery
            ? "Set a new password for your team account."
            : "Enter the login email for your team account."}
        </p>
        {notice ? <div className="relief-success-message mb-4" role="status">{notice}</div> : null}
        {error ? <div className="relief-error mb-4" role="alert">{error}</div> : null}
        {!notice || recovery ? (
          <form className="grid gap-4" onSubmit={submit}>
            {recovery ? (
              <label className="relief-form-label" htmlFor="new-password">
                New password
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
            ) : (
              <label className="relief-form-label" htmlFor="reset-email">
                Email address
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
              {recovery ? "Save new password" : "Send reset link"}
            </Button>
          </form>
        ) : null}
        <Link className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline" to="/">
          <ArrowLeft size={15} aria-hidden="true" /> Return to sign in
        </Link>
      </section>
    </main>
  );
}