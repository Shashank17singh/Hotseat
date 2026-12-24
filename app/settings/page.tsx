"use client";

import { account } from "@/lib/identity";
import { AccountPanel, SyncHealth } from "./Account";
import { ReviewSync } from "./ReviewSync";
import { RestoreProfile } from "./RestoreProfile";
import { ExportProfile } from "./ExportProfile";
import {Usage} from "./Usage";
import { Install } from "@/components/Install";
import { useEffect, useState } from "react";
import { TopBar } from "@/components/TopBar";
import { VoiceSample } from "@/components/VoiceSample";
import { clearRecordings, DEFAULT_SETTINGS, deleteEverything, readSettings, recordingUsage, writeSettings } from "@/lib/storage";
import type { Settings } from "@/lib/storage";
import { SyncSettings } from "./SyncSettings";
import { ProviderSettings } from "./ProviderSettings";

export default function SettingsPage() {
  const [restoring,setRestoring] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [deviceOnly, setDeviceOnly] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletion, setDeletion] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [usage, setUsage] = useState<{ count: number; bytes: number } | null>();
  const [clearClips, setClearClips] = useState<"idle" | "confirm" | "busy" | "failed">("idle");

  useEffect(() => {
    // localStorage is only readable on the client, so this cannot be initial state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSignedIn(!!account());
    setSettings(readSettings());
    recordingUsage().then(setUsage, () => setUsage(null));
  }, []);

  function update(patch: Partial<Settings>) {
    if (deletion === "busy") return;
    setDeletion("idle");
    const next = { ...settings, ...patch };
    setSettings(next);
    writeSettings(next);
  }

  async function removeRecordings() {
    setClearClips("busy");
    try {
      await clearRecordings();
      setUsage({ count: 0, bytes: 0 });
      setClearClips("idle");
    } catch {
      setClearClips("failed");
    }
  }

  async function wipe(localOnly = false) {
    if (!localOnly && signedIn && (!account() || confirmName.trim().toLowerCase() !== account()?.username)) return;
    setDeletion("busy");
    try {
      await deleteEverything(localOnly);
      if (signedIn) { window.location.reload(); return; }
      setDeviceOnly(localOnly);
      setSettings(DEFAULT_SETTINGS);
      setUsage({ count: 0, bytes: 0 });
      setClearClips("idle");
      setConfirmDelete(false);
      setDeletion("done");
    } catch {
      setSettings(readSettings());
      setDeletion("failed");
    }
  }

  return (
    <>
      <TopBar />
      <main id="main" className="page page--narrow">
        <div className="page__head"><h1>Settings</h1></div>

        <AccountPanel disabled={restoring || deletion === "busy"} />
        <ProviderSettings key={deletion === "done" ? "cleared" : "active"} disabled={restoring || deletion === "busy"} />

        <Usage key={deletion==="done"?"reset":"usage"}/>
        <section className="section" aria-labelledby="voice-head">
          <h2 id="voice-head">Interviewer voice</h2>
          <label className="field">Answer language
            <select className="input" value={settings.answerLanguage??"en"} onChange={e=>update({answerLanguage:e.target.value as Settings["answerLanguage"]})}>
              <option value="en">English (India)</option><option value="hi">Hindi</option><option value="auto">Hinglish · auto-detect</option>
            </select>
          </label>
          <p className="field__help">Maya asks in Indian English. You can type in all three languages. Live captions use Hindi for mixed answers. Where voice transcription is available, Hinglish uses automatic detection. Review the transcript before sending.</p>
          <p className="section__note"><strong>Maya · English (India)</strong> · Ahana by Mithi</p>
          <p className="field__help">Hotseat downloads the built-in voice automatically for your first sample or spoken interview. Allow about 52 MB. Your browser saves the files for later and reads the questions aloud locally. If the voice fails, Hotseat tries browser speech.</p>
          <div className="field">
            <label className="field__label" htmlFor="rate">Speed: {settings.speechRate.toFixed(1)}x</label>
            <input id="rate" type="range" min={0.7} max={1.4} step={0.1} value={settings.speechRate} onChange={(event) => update({ speechRate: Number(event.target.value) })} />
          </div>
          <div className="btn-row" style={{ marginTop: "var(--space-md)" }}>
            <VoiceSample settings />
            <a className="field__help" href="/voice/NOTICE.txt" target="_blank" rel="noreferrer">Voice credits</a>
          </div>
        </section>

        {!signedIn && <SyncSettings key={deletion === "done" ? "sync-cleared" : "sync-active"} disabled={restoring || deletion === "busy"} />}
        {signedIn && <ReviewSync />}
        <SyncHealth />
        <Install />

        <section className="section" aria-labelledby="practice-head">
          <h2 id="practice-head">Practice recommendations</h2>
          <Toggle id="suggest-focus" label="Suggest focus skills from past interviews" help="Hotseat compares recent scores, including synced summaries when connected. If you choose a suggestion for an AI interview, the chosen skill is sent as part of the interview setup." checked={settings.suggestFocusSkills} onChange={(suggestFocusSkills) => update({ suggestFocusSkills })} />
        </section>

        <section className="section" aria-labelledby="room-head">
          <h2 id="room-head">In the room</h2>
          <Toggle id="speak" label="Read questions aloud" help="Turn off to read them on screen." checked={settings.speakQuestions} onChange={(speakQuestions) => update({ speakQuestions })} />
          <Toggle id="subtitles" label="Show subtitles" help="Shows what the interviewer is saying as it speaks." checked={settings.showSubtitles} onChange={(showSubtitles) => update({ showSubtitles })} />
          <Toggle id="clips" label="Keep recordings of my answers" help="Save submitted recordings in this browser for replay. If you use Groq transcription, Hotseat sends a separate audio track to Groq." checked={settings.recordVideo} onChange={(recordVideo) => update({ recordVideo })} />
          <Toggle id="presence" label="Estimate how often I face the camera" help="Runs on this device and downloads a small model once. An estimate from head position, never part of your score." checked={settings.cameraPresence} onChange={(cameraPresence) => update({ cameraPresence })} />
        </section>

        <section className="section" aria-labelledby="recordings-head">
          <h2 id="recordings-head">Saved recordings</h2>
          <p className="section__note" role="status">{usage === undefined ? "Checking storage…" : usage === null ? "Could not read recording storage." :
            usage.count ? `${usage.count} recording${usage.count === 1 ? "" : "s"} using ${Math.max(1, Math.round(usage.bytes / 1024)).toLocaleString()} KB in this browser.` : "No recordings saved in this browser."}</p>
          {usage && usage.count > 0 && (clearClips === "idle"
            ? <button type="button" className="btn btn--danger" disabled={restoring} onClick={() => setClearClips("confirm")}>Delete recordings only</button>
            : <div className="btn-row">
                <p>Remove every replay permanently? Reports, transcripts and scores will stay.</p>
                <button type="button" className="btn btn--danger" disabled={clearClips === "busy"} onClick={() => void removeRecordings()}>Confirm recording deletion</button>
                <button type="button" className="btn" disabled={clearClips === "busy"} onClick={() => setClearClips("idle")}>Cancel</button>
                {clearClips === "failed" && <p role="alert">Could not remove the recordings. Please retry.</p>}
              </div>)}
        </section>

        <ExportProfile disabled={restoring || deletion === "busy"} />
        <RestoreProfile key={deletion === "busy" ? "deleting" : "profile"} disabled={deletion === "busy" || clearClips === "busy"}
          onBusy={setRestoring} onDone={()=>{setDeletion("idle");recordingUsage().then(setUsage,()=>setUsage(null));}} />
        <section className="section" aria-labelledby="data-head">
          <h2 id="data-head">Where your data goes</h2>
          <ul className="list">
            <li>Video stays in this browser and is never uploaded.</li>
            <li>Guided practice uses self-ratings and skips AI requests. Optional voice rehearsal uses your browser’s caption service.</li>
            <li>AI interviews send text to the configured model. Groq transcription sends answer audio to Groq. Gemini, OpenAI and Claude receive text only. You can use browser captions or type.</li>
            <li>Optional AI retry feedback sends your question, skill, checklist and new answer to the selected provider.</li>
            <li>JavaScript and SQL run locally. Running Python, Java or C++ sends your source code and tests to Wandbox after you opt in.</li>
            <li>To fact-check a lesson, only the skill&apos;s name, such as FastAPI, is sent to Context7 to find its documentation.</li>
            <li>In Chrome and Edge, live captions are processed by your browser&apos;s speech service.</li>
            <li>Full reports and lessons stay in this browser. Optional sync stores encrypted progress summaries in Supabase. Review sync also includes bookmarked questions and retries when enabled.</li>
          </ul>
          <div className="btn-row" style={{ marginTop: "var(--space-md)" }}>
            {confirmDelete ? (
              <>
                <span>{signedIn ? "Delete everything permanently deletes your Hotseat account, its synced summaries and reviews, and this profile’s local data. Other devices retain local files. Device only clears this profile here and signs out. Guest data is separate." : "Delete everything removes local data and any connected cloud copy. Device only clears this browser and disconnects it. Save your sync code first to keep access to the cloud copy."}</span>
                {signedIn && <label className="field">Type {account()?.username} to confirm permanent account deletion
                  <input className="input" autoComplete="off" spellCheck={false} value={confirmName} onChange={e => setConfirmName(e.target.value)} /></label>}
                <button type="button" className="btn btn--danger" disabled={restoring || deletion === "busy" || (signedIn && (!account() || confirmName.trim().toLowerCase() !== account()?.username))} onClick={() => void wipe()}>Delete everything</button>
                <button type="button" className="btn" disabled={restoring || deletion === "busy"} onClick={() => void wipe(true)}>Delete on this device only</button>
                <button type="button" className="btn" disabled={restoring || deletion === "busy"} onClick={() => setConfirmDelete(false)}>Keep them</button>
              </>
            ) : (
              <button type="button" className="btn btn--danger" disabled={restoring} onClick={() => { setDeletion("idle"); setConfirmName(""); setConfirmDelete(true); }}>Delete all my data</button>
            )}
          </div>
          {deletion === "done" && <p className="field__help" role="status" style={{ marginTop: "var(--space-xs)" }}>{deviceOnly ? "Local practice removed. Any cloud copy is unchanged." : "All interviews, recordings and courses were deleted."} Settings, saved API key and setup draft cleared.</p>}
          {deletion === "failed" && <p className="notice" role="alert">Some data could not be deleted. Check your connection and browser storage permissions, then try again.</p>}
        </section>
      </main>
    </>
  );
}

function Toggle({ id, label, help, checked, onChange }: { id: string; label: string; help: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="field" style={{ gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: "var(--space-sm)", alignItems: "start" }}>
      <input id={id} type="checkbox" style={{ width: 20, height: 20, marginTop: 2, accentColor: "var(--color-accent)" }} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <label htmlFor={id}>
        <span style={{ display: "block", fontWeight: 500 }}>{label}</span>
        <span className="field__help">{help}</span>
      </label>
    </div>
  );
}
