"use client";

import { useEffect, useState } from "react";
import { allowReviews, reviewsEnabled, synchronizeNotes } from "@/lib/review";
import { listSessions } from "@/lib/storage";
import { errorMessage } from "@/components/Notice";

export function ReviewSync() {
  const [on, change] = useState(reviewsEnabled);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const done = () => setStatus("Bookmarks and retries are up to date.");
    window.addEventListener("hotseat-reviews-updated", done);
    return () => window.removeEventListener("hotseat-reviews-updated", done);
  }, []);
  async function refresh() {
    setBusy(true);
    setStatus("");
    try { await synchronizeNotes(await listSessions()); }
    catch (error) { setStatus(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <section className="section" aria-labelledby="review-sync-title">
    <h2 id="review-sync-title">Review sync</h2>
    <p className="section__note">Opt in on each device to sync bookmarked questions, role and company, hints, criteria and the latest five retries with feedback. Hotseat encrypts these before upload. Original answers and recordings stay local.</p>
    <div className="btn-row">
      <button className="btn" disabled={busy} onClick={() => {
        allowReviews(!on);
        change(!on);
        setStatus(on ? "Paused here. Existing copies stay in the cloud. Enable sync before removing reviews across devices." : "Syncing reviews…");
      }}>{on ? "Pause review sync" : "Enable review sync"}</button>
      {on && <button disabled={busy} className="btn" onClick={() => void refresh()}>{busy ? "Syncing…" : "Sync reviews now"}</button>}
    </div>
    {status && <p role="status" className="field__help">{status}</p>}
  </section>;
}
