"use client";

import { useEffect, useState } from "react";
import { currentCode } from "@/lib/sync";
import { listSessions } from "@/lib/storage";
import { reviewsEnabled, synchronizeNotes } from "@/lib/review";

export function SyncMonitor() {
  const [warning, setWarning] = useState("");
  const [issue, setIssue] = useState("");
  useEffect(() => {
    let live = true;
    let timer = 0;
    let checking = false;
    let syncing = false;
    let pending = false;

    async function health() {
      if (checking || document.hidden || !currentCode()) return;
      checking = true;
      try {
        if (!navigator.onLine) throw Error();
        const res = await fetch("/api/health/sync", { cache:"no-store", signal:AbortSignal.timeout(16000) });
        if (!res.ok || (await res.json()).sync !== "available") throw Error();
        if (live) setWarning("");
      } catch {
        if (live) setWarning("Sync is unavailable. Keep practising on this device while Hotseat reconnects.");
      } finally { checking = false; }
    }

    async function sync() {
      if (syncing) { pending = true; return; }
      if (!reviewsEnabled()) { setIssue(""); return; }
      syncing = true;
      try {
        await synchronizeNotes(await listSessions());
        if (live) setIssue("");
      } catch (e) {
        if (live && reviewsEnabled()) setIssue(e instanceof Error && e.message.startsWith("Review sync is full")
          ? e.message : "Reviews saved locally. Hotseat will retry sync when connected.");
      } finally {
        syncing = false;
        if (live && pending) { pending = false; schedule(); }
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 350);
    }
    function check() {
      if (!document.hidden) { void health(); schedule(); }
    }
    check();
    const interval = window.setInterval(check, 5 * 60000);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    window.addEventListener("hotseat-review-change", schedule);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      window.clearInterval(interval);
      window.clearTimeout(timer);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
      window.removeEventListener("hotseat-review-change", schedule);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return warning || issue ? <div role="status" className="notice sync-warning">{warning || issue}</div> : null;
}
