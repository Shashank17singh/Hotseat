"use client";

import { useState } from "react";

export function ExportProfile({ disabled }: { disabled: boolean }) {
  const [audio, setAudio] = useState(false);
  const [cloud, setCloud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function download() {
    setBusy(true);
    setMessage("");
    try {
      const { profileArchive } = await import("@/lib/archive");
      const url = URL.createObjectURL(await profileArchive(audio, cloud));
      const a = document.createElement("a");
      a.href = url;
      a.download = "Hotseat-" + new Date().toISOString().slice(0,10) + ".zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url),60000);
      setMessage("ZIP prepared. Check your downloads before deleting any data.");
    } catch {
      setMessage("Export failed. Check your connection and available space, or export local text only.");
    } finally { setBusy(false); }
  }
  return <section className="section archive" aria-labelledby="archive-title">
    <h2 id="archive-title">Export my data</h2>
    <p className="section__note">Save this profile’s interviews, reports, courses, plans, offline and coding drafts, answer drafts, reviews and settings as a ZIP. It includes private text in readable form. Keep it safe. Passwords, sync codes and API credentials are excluded.</p>
    <label><input type="checkbox" checked={audio} disabled={busy} onChange={e => setAudio(e.target.checked)} /> Include saved recordings</label>
    <label><input type="checkbox" checked={cloud} disabled={busy} onChange={e => setCloud(e.target.checked)} /> Include the synced copy if connected</label>
    <button type="button" className="btn" disabled={disabled || busy} onClick={() => void download()}>{busy ? "Preparing export…" : "Download my data"}</button>
    {message && <p role="status" className="field__help">{message}</p>}
  </section>;
}
