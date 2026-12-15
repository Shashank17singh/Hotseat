"use client";

import { useState } from "react";
import { issueRecovery, resetPassword } from "@/lib/sync";
import { errorMessage } from "@/components/Notice";

export function Recovery({ signedIn, locked, setBusy }: {
  signedIn: boolean; locked: boolean; setBusy: (busy: boolean) => void;
}) {
  const [issued, setIssued] = useState<{code:string; expires:string}>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(form: HTMLFormElement) {
    if (locked) return;
    setError("");
    setMessage("");
    setBusy(true);
    const data = new FormData(form);
    try {
      if (signedIn) {
        setIssued(await issueRecovery(String(data.get("current"))));
      } else {
        const password = String(data.get("newPassword"));
        if (password !== data.get("repeatPassword")) throw Error("Passwords do not match.");
        await resetPassword(String(data.get("recoveryUser")), String(data.get("recoveryCode")), password);
        setMessage("Password reset. Sign in above with the new password, then create a fresh recovery code.");
      }
      form.reset();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <details className="lab-example">
    <summary>{signedIn ? "Create or replace a recovery code" : "Forgot password?"}</summary>
    {issued ? <>
      <p>Save this code privately. Anyone with it and your username can reset your password. It expires on {new Date(issued.expires).toLocaleDateString()}.</p>
      <label className="field">Your one-time recovery code
        <input className="input" readOnly autoComplete="off" value={issued.code} onFocus={e => e.target.select()} /></label>
      <div className="btn-row">
        <button className="btn" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(issued.code); setMessage("Copied. Store it in a safe place."); }
          catch { setMessage("Select the code and copy it manually."); }
        }}>Copy code</button>
        <button className="btn" type="button" onClick={() => {setIssued(undefined); setMessage("");}}>I saved it · Hide code</button>
      </div>
    </> : <form method="post" className="account-form" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
      {signedIn ? <>
        <p className="field__help">Prepare for a forgotten password. Creating a code replaces any previous code. It works once within 180 days. Save it outside Hotseat.</p>
        <label className="field">Current password<input className="input" name="current" type="password" required minLength={12} maxLength={128} autoComplete="current-password" /></label>
      </> : <>
        <p className="field__help">Use the code you saved while signed in. A reset keeps your synced scores and disconnects the previous sync key. Without a code, encrypted accounts cannot be recovered.</p>
        <label className="field">Account username<input className="input" name="recoveryUser" required autoCapitalize="none" autoComplete="username" maxLength={32} /></label>
        <label className="field">Recovery code<input className="input" name="recoveryCode" type="password" required autoComplete="off" maxLength={64} /></label>
        <label className="field">New password<input className="input" name="newPassword" type="password" required autoComplete="new-password" minLength={12} maxLength={128} /></label>
        <label className="field">Repeat new password<input className="input" name="repeatPassword" type="password" required autoComplete="new-password" minLength={12} maxLength={128} /></label>
      </>}
      <button className="btn" disabled={locked}>{signedIn ? "Generate recovery code" : "Reset password"}</button>
    </form>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
  </details>;
}
