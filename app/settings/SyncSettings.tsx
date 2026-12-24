"use client";

import { useEffect, useState } from "react";
import { deviceSummaries, retryProgress } from "@/lib/storage";
import { connect, currentCode, disconnect, eraseCloud, lastSyncIssue, newCode, syncDevice, syncedProgress, syncChanged } from "@/lib/sync";

export function SyncSettings({ disabled }: { disabled: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  const [entry, setEntry] = useState("");
  const [mode, setMode] = useState<"home" | "join" | "show" | "delete" | "leave">("home");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  useEffect(() => {
    function refresh() {
      setCode(currentCode());
      setProblem(lastSyncIssue() ?? "");
      setMode("home");
      setMessage("");
    }
    refresh();
    function changed(e: StorageEvent) {
      if (!e.key || e.key.startsWith("hotseat.sync.")) refresh();
    }
    function status() {
      setProblem((current) => lastSyncIssue() ?? (current.includes("retry sync automatically") ? "" : current));
    }
    window.addEventListener("hotseat-retry-status", status);
    window.addEventListener("storage", changed);
    window.addEventListener(syncChanged, refresh);
    if (currentCode()) void syncedProgress().catch(() => { if (!currentCode()) refresh(); });
    return () => {
      window.removeEventListener("hotseat-retry-status", status);
      window.removeEventListener("storage", changed);
      window.removeEventListener(syncChanged, refresh);
    };
  }, []);

  function show(next: typeof mode) {
    setEntry("");
    setMode(next);
    setMessage("");
    setProblem("");
  }

  async function run(task: () => Promise<void>, success: string, next: typeof mode = "home") {
    setBusy(true);
    setProblem("");
    setMessage("");
    try {
      await task();
      show(next);
      setMessage(success);
      window.dispatchEvent(new Event("hotseat-account-refresh"));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Sync failed. Please retry.");
    } finally {
      setCode(currentCode());
      setBusy(false);
    }
  }

  const locked = disabled || busy;
  return (
    <section className="section" aria-labelledby="sync-head">
      <h2 id="sync-head">Progress sync</h2>
      <p className="section__note">{code ? "Sync is enabled. View saved scores in History." :
        "Off by default. Enable sync to see your progress on another device."}</p>
      <p className="field__help">
        Sync saves up to 60 recent interview summaries and 20 course summaries, encrypted in your browser.
        It includes dates, roles, interview settings, scores, skill names, course titles and progress counts.
        Sync excludes recordings, answers, resumes and API keys.
      </p>
      <div className="field">
        {!code && mode === "home" && <>
          <p className="field__help">Enabling sync includes existing summaries on this browser. Use a private device you trust.</p>
          <div className="btn-row">
            <button className="btn btn--primary" disabled={locked} onClick={() => void run(async () => connect(newCode(), await deviceSummaries()), "Sync enabled. Save your code somewhere private.", "show")}>Enable sync</button>
            <button className="btn" disabled={locked} onClick={() => show("join")}>Use a sync code</button>
          </div>
        </>}
        {!code && mode === "join" && <>
          <label className="field__label" htmlFor="join-code">Sync code from your other device</label>
          <input id="join-code" type="password" className="input" autoComplete="off" spellCheck={false} value={entry}
            onChange={(event) => setEntry(event.target.value)} disabled={locked} maxLength={64} />
          <p className="field__help">This browser will remember the code and sync new practice. Choose Sync now to add older summaries.</p>
          <div className="btn-row">
            <button className="btn btn--primary" disabled={locked || !entry.trim()} onClick={() => void run(() => connect(entry.trim()), "Device connected.")}>Connect device</button>
            <button className="btn" disabled={locked} onClick={() => show("home")}>Cancel</button>
          </div>
        </>}
        {code && mode === "home" && <div className="btn-row">
          <button className="btn" disabled={locked} onClick={() => void run(async () => { await retryProgress(); if (!currentCode()) throw Error("This device is disconnected."); await syncDevice(await deviceSummaries()); }, "Device summaries synced.")}>Sync now</button>
          <button className="btn" disabled={locked} onClick={() => show("show")}>Show sync code</button>
          <button className="btn" disabled={locked} onClick={() => show("leave")}>Disconnect</button>
          <button className="btn btn--danger" disabled={locked} onClick={() => show("delete")}>Delete synced data</button>
        </div>}
        {code && mode === "show" && <>
          <label htmlFor="sync-code" className="field__label">Private sync code</label>
          <input id="sync-code" className="input" value={code} onFocus={(e) => e.target.select()} readOnly />
          <p className="field__help">Anyone with this code can read or erase your synced progress. Hotseat cannot recover a lost code. On your other device, open Settings and select Use a sync code.</p>
          <div className="btn-row">
            <button className="btn" disabled={locked} onClick={() => void run(async () => {
              try { await navigator.clipboard.writeText(code); } catch { throw Error("Select the code and copy it manually."); }
            }, "Code copied.", "show")}>Copy code</button>
            <button className="btn" disabled={locked} onClick={() => show("home")}>Hide code</button>
          </div>
        </>}
        {code && (mode === "leave" || mode === "delete") && <>
          <p>{mode === "leave" ? "Keep your code before disconnecting. Your cloud copy will remain, and this browser will forget the code." :
            "Permanently delete synced progress for all connected devices? Local interviews and courses will remain."}</p>
          <div className="btn-row">
            {mode === "leave" ?
              <button className="btn" disabled={locked} onClick={() => { disconnect(); setCode(null); show("home"); }}>Disconnect this device</button> :
              <button className="btn btn--danger" disabled={locked} onClick={() => void run(eraseCloud, "Synced data deleted.")}>Confirm cloud deletion</button>}
            <button className="btn" disabled={locked} onClick={() => show("home")}>Cancel</button>
          </div>
        </>}
        {(busy || message) && <p className="field__help" role="status">{busy ? "Syncing…" : message}</p>}
        {problem && <p className="notice" role="alert">{problem}</p>}
      </div>
    </section>
  );
}
