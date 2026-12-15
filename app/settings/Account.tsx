"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { account, type Account as Profile } from "@/lib/identity";
import { listSessions, retryProgress, writePersonalKey } from "@/lib/storage";
import { currentCode, disconnect, lastSyncIssue, signIn, syncChanged, syncedProgress } from "@/lib/sync";
import { errorMessage } from "@/components/Notice";
import { reviewsEnabled, synchronizeNotes } from "@/lib/review";
import { Recovery } from "./Recovery";

export function AccountPanel({ disabled }: { disabled: boolean }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [linked, setLinked] = useState(false);
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [leave, setLeave] = useState(false);

  useEffect(() => {
    function refresh() {
      setUser(account());
      setLinked(!!currentCode());
    }
    refresh();
    window.addEventListener(syncChanged, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("hotseat-account-refresh", refresh);
    return () => { window.removeEventListener("hotseat-account-refresh", refresh); window.removeEventListener(syncChanged, refresh); window.removeEventListener("storage", refresh); };
  }, []);
  const locked = busy || disabled;
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const password = String(data.get("password"));
    setError("");
    if (create && data.get("confirm") !== password) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await signIn(String(data.get("username")), password, create ? String(data.get("name")) : undefined);
      form.reset();
      window.location.replace("/history");
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }
  function leaveDevice() {
    writePersonalKey(null);
    disconnect();
    window.location.reload();
  }
  async function refreshStatus(logout = false) {
    setStatus("");
    setError("");
    setBusy(true);
    try {
      let flushed = await retryProgress();
      if (reviewsEnabled()) {
        try { await synchronizeNotes(await listSessions()); } catch { flushed = false; }
      }
      if (logout) {
        if (!flushed) { setLeave(true); return; }
        leaveDevice();
      } else {
        if (!flushed) throw Error(lastSyncIssue() || "Progress is still pending.");
        const data = await syncedProgress();
        setStatus("Connected · " + data.length + " synced summaries.");
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return <section className="section" id="account" aria-labelledby="account-title">
    <h2 id="account-title">{user ? "Your Hotseat account" : "Hotseat account"}</h2>
    {user ? <>
      <p className="section__note">Signed in as <strong>{user.name}</strong> (@{user.username}). Your encrypted progress summaries sync across devices. Full reports and recordings stay in this browser. Review sync is optional.</p>
      <div className="btn-row">
        <Link className="btn" href="/history">My progress</Link>
        <button className="btn" disabled={locked} onClick={() => void refreshStatus()}>Check sync</button>
        <button className="btn" disabled={locked} onClick={() => void refreshStatus(true)}>Sign out</button>
      </div>
      <Recovery key={user.space} signedIn locked={locked} setBusy={setBusy} />
      {leave && <div className="notice">Some updates are waiting to sync. Signing out now clears the pending changes from the queue.
        <button className="btn" onClick={leaveDevice}>Sign out anyway</button>
        <button className="btn" onClick={() => setLeave(false)}>Stay signed in</button></div>}
    </> : linked ? <p className="section__note">This browser is using a private sync code. Save your code and disconnect below before switching to an account.</p> : <>
      <p className="section__note">Use a Hotseat username to sync your scores and course progress. Guest practice stays separate on this device.</p>
      <div className="btn-row auth-switch">
        <button className="btn" aria-pressed={!create} onClick={() => { setCreate(false); setError(""); }} disabled={locked}>Sign in</button>
        <button className="btn" aria-pressed={create} onClick={() => { setCreate(true); setError(""); }} disabled={locked}>Create account</button>
      </div>
      <form method="post" key={String(create)} className="account-form" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }}>
        {create && <label className="field">Full name<input className="input" name="name" autoComplete="name" maxLength={70} required /></label>}
        <label className="field">Username<input className="input" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} />
          {create && <span className="field__help">3–32 letters, numbers or underscores</span>}</label>
        <label className="field">Password<input className="input" type="password" name="password" required autoComplete={create ? "new-password" : "current-password"} minLength={12} maxLength={128} /></label>
        {create && <label className="field">Confirm password<input className="input" type="password" name="confirm" required autoComplete="new-password" maxLength={128} /></label>}
        <p className="field__help">{create && "Choose at least 12 characters. After signing in, create a recovery code here in Settings. "}Stay signed in on a trusted device only. Signing in enables encrypted summary sync.</p>
        <div className="btn-row">
          <button className="btn btn--primary" disabled={locked}>{create ? "Create my account" : "Sign in to Hotseat"}</button>
          <Link href="/practice" className="textlink">Continue as guest</Link>
        </div>
      </form>
      {!create && <Recovery signedIn={false} locked={locked} setBusy={setBusy} />}
    </>}
    {(busy || status) && <p role="status" className="field__help">{busy ? "Please wait…" : status}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
  </section>;
}

export function SyncHealth() {
  const [info, setInfo] = useState("");
  async function check() {
    setInfo("Checking…");
    try {
      const response = await fetch("/api/health/sync", { cache: "no-store", signal: AbortSignal.timeout(20000) });
      if (!response.ok || (await response.json()).sync !== "available") throw Error();
      setInfo("Progress database available. No personal data was requested.");
    } catch { setInfo("Progress database unreachable. Local practice is available."); }
  }
  return <section className="section" aria-labelledby="health-title">
    <h2 id="health-title">Connection check</h2>
    <button type="button" className="btn" disabled={info === "Checking…"} onClick={check}>Check progress database</button>
    <p aria-live="polite" className="field__help">{info}</p>
  </section>;
}
