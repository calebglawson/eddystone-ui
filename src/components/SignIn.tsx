import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, SIGNED_OUT } from "../api/client";
import { keys, useAuth } from "../api/queries";
import { inputClass, linkClass } from "../format";
import { clearRecordings } from "../voice/recorder";
import { SafetyPage } from "./Notice";
import { Button, Card, PageTitle, SectionHead, Status } from "./ui";

/** Shows the sign-in page (or the first-visit setup) until this browser is signed in. Nothing else loads before. */
export function SignInGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const qc = useQueryClient();
  const path = useLocation().pathname;
  // Any 401 means the sign-in ended (expired, or signed out elsewhere): ask the server and show the page.
  useEffect(() => {
    const check = () => void qc.invalidateQueries({ queryKey: keys.auth });
    window.addEventListener(SIGNED_OUT, check);
    return () => window.removeEventListener(SIGNED_OUT, check);
  }, [qc]);
  if (auth.data?.signed_in) return children;
  let page: ReactNode;
  if (!auth.data) page = <Status loading={auth.isPending} error={auth.error} />;
  else if (path === "/safety") page = <SafetyPage />;
  else page = <SignInPage configured={auth.data.configured} />;
  return (
    <div className="mx-auto max-w-md px-(--gutter) pt-[calc(2.5rem+env(safe-area-inset-top))] pb-10">
      <p className="mb-8 inline-flex items-center gap-2 text-xl font-semibold text-water">
        <img src="/icon.svg" alt="" className="size-7 rounded-md" />
        Eddystone
      </p>
      {page}
    </div>
  );
}

function SignInPage({ configured }: { configured: boolean }) {
  return (
    <div className="space-y-4">
      <PageTitle
        subtitle={
          configured
            ? undefined
            : "Choose the username and password you'll sign in with, and save them in your password manager. You can change them later in Settings."
        }
      >
        {configured ? "Sign in" : "Create your login"}
      </PageTitle>
      <Card>
        <LoginForm mode={configured ? "sign-in" : "setup"} onDone={() => location.reload()} />
      </Card>
      <Link to="/safety" className={`${linkClass} text-sm`}>
        Not medical care · Crisis help
      </Link>
    </div>
  );
}

type Mode = "setup" | "sign-in" | "change";

/**
 * A real form with labelled, autocomplete-tagged fields, so password managers fill it and offer to
 * save what was typed. Inputs are uncontrolled: autofill then can't be lost between renders.
 */
function LoginForm({ mode, onDone }: { mode: Mode; onDone: () => void }) {
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const fresh = mode !== "sign-in";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const field = (k: string) => String(f.get(k) ?? "");
    if (fresh && field("password") !== field("confirm")) {
      setError(new Error("The two passwords don't match."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const login = { username: field("username"), password: field("password") };
      if (mode === "change") await api.put<void>("/auth/login", { ...login, current_password: field("current-password") });
      else await api.post<void>(mode === "setup" ? "/auth/setup" : "/auth/sign-in", login);
      form.reset();
      onDone();
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  }

  const id = (name: string) => `${mode}-${name}`;
  return (
    <form method="post" onSubmit={submit} className="space-y-3">
      {mode === "change" && (
        <Field id={id("current-password")} name="current-password" label="Current password" type="password" autoComplete="current-password" />
      )}
      <Field
        id={id("username")}
        name="username"
        label={mode === "change" ? "New username (or the same one)" : "Username"}
        type="text"
        autoComplete="username"
      />
      <Field
        id={id("password")}
        name="password"
        label={fresh ? "New password (at least 12 characters)" : "Password"}
        type="password"
        autoComplete={fresh ? "new-password" : "current-password"}
        minLength={fresh ? 12 : undefined}
      />
      {fresh && <Field id={id("confirm")} name="confirm" label="New password again" type="password" autoComplete="new-password" minLength={12} />}
      <Button type="submit" disabled={busy}>
        {mode === "sign-in" ? "Sign in" : mode === "setup" ? "Create login" : "Change login"}
      </Button>
      <Status error={error} />
    </form>
  );
}

function Field({ label, ...input }: { id: string; name: string; label: string; type: string; autoComplete: string; minLength?: number }) {
  return (
    <div className="space-y-1">
      <label htmlFor={input.id} className="block text-sm font-medium">
        {label}
      </label>
      <input {...input} required autoCapitalize="none" autoCorrect="off" spellCheck={false} className={inputClass} />
    </div>
  );
}

/** Settings → Sign-in: create the login if there's none yet, change it, sign out. */
export function SignInSettings() {
  const auth = useAuth().data;
  const [changed, setChanged] = useState(false);
  if (!auth) return null;
  return (
    <section className="space-y-2">
      <SectionHead title="Sign-in" />
      <Card className="space-y-4">
        {auth.configured ? (
          <>
            <p className="text-sm text-muted">Changing your login signs out every other browser.</p>
            <LoginForm mode="change" onDone={() => setChanged(true)} />
            {changed && <p className="text-sm">Changed. Other browsers are signed out.</p>}
          </>
        ) : (
          <>
            <p className="text-sm">
              There's no login yet. Create one now: until you do, the first person to open Eddystone without the API token is asked to create it.
            </p>
            <LoginForm mode="setup" onDone={() => location.reload()} />
          </>
        )}
        {auth.can_sign_out && <SignOut />}
      </Card>
    </section>
  );
}

// Personal text kept in this browser between visits: unsent message drafts, unfinished questionnaires,
// and the name last given to the other person on a recording.
const LOCAL_TEXT = ["eddystone.draft.", "eddystone.measure.", "eddystone.recording."];

function SignOut() {
  const [error, setError] = useState<Error | null>(null);
  async function signOut() {
    try {
      await api.post<void>("/auth/sign-out");
    } catch (err) {
      setError(err as Error);
      return;
    }
    for (const key of Object.keys(localStorage)) if (LOCAL_TEXT.some((p) => key.startsWith(p))) localStorage.removeItem(key);
    await clearRecordings(); // unsent call audio, other people's voices included
    location.replace("/");
  }
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <Button variant="ghost" onClick={signOut}>
        Sign out
      </Button>
      <p className="text-sm text-muted">Also clears unsent drafts and unfinished questionnaire answers from this browser.</p>
      <Status error={error} />
    </div>
  );
}
