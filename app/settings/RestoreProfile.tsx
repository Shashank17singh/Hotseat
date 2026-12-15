"use client";

import { useState } from "react";
import type { previewBackup } from "@/lib/restore";

export function RestoreProfile({disabled,onBusy,onDone}:{
  disabled:boolean;onBusy:(busy:boolean)=>void;onDone:()=>void;
}) {
  const [preview,setPreview] = useState<Awaited<ReturnType<typeof previewBackup>>>();
  const [reading,setReading] = useState(false);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  async function inspect(file:File) {
    setMessage("");
    setPreview(undefined);
    setReading(true);
    try {
      const {previewBackup} = await import("@/lib/restore");
      setPreview(await previewBackup(file));
    } catch {
      setMessage("Cannot read this backup. Choose a valid Hotseat ZIP under 64 MB. For large backups, export again without recordings.");
    } finally { setReading(false); }
  }
  async function restore() {
    if (!preview || disabled || saving) return;
    setSaving(true);
    onBusy(true);
    setMessage("");
    try {
      const n = await preview.restore();
      setMessage(n ? "Restore complete. Added "+n+(n===1?" record":" records")+" to this profile." : "No missing records to restore.");
      setPreview(undefined);
    } catch {
      setMessage("Restore interrupted. Some records may have been saved. Check available space and retry. Existing records are kept.");
    } finally {
      setSaving(false);
      onBusy(false);
      onDone();
    }
  }
  return <section className="section archive" id="restore" aria-labelledby="restore-title">
    <h2 id="restore-title">Restore my data</h2>
    <p className="section__note">Choose a Hotseat ZIP you trust, up to 64 MB. Preview it on this device. Only missing records are added to the current profile. Existing work, accounts, preferences and cloud copies stay unchanged during import.</p>
    <label className="field"><span className="field__label">Hotseat backup ZIP</span>
      <input className="input" type="file" accept=".zip,application/zip" disabled={disabled || reading || saving}
        onChange={e=>{
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void inspect(file);
        }}/></label>
    {reading && <p role="status">Checking backup…</p>}
    {preview && <div className="notice">
      <strong>Backup contents</strong>
      <p>{preview.counts}</p>
      <p>Review sync, if enabled, can sync restored reviews later. Check imported code before running it.</p>
      <div className="btn-row">
        <button type="button" className="btn btn--primary" disabled={disabled || saving} onClick={()=>void restore()}>{saving?"Restoring…":"Restore missing data"}</button>
        <button type="button" className="btn" disabled={saving} onClick={()=>setPreview(undefined)}>Cancel</button>
      </div>
    </div>}
    {message && <p role="status" className="field__help">{message}</p>}
  </section>;
}
