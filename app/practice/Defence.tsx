"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ResumeInput } from "@/components/ResumeInput";
import { claimList, defencePlan, profileClaims } from "@/lib/defence";
import { saveSession } from "@/lib/storage";
import type { DeviceMode, ResumeProfile } from "@/lib/types";

export function Defence() {
  const router = useRouter();
  const [role,setRole] = useState("Software Engineer");
  const [mode,setMode] = useState<DeviceMode>("typed");
  const [raw,setRaw] = useState("");
  const [profile,setProfile] = useState<ResumeProfile>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const claims = claimList(raw);
  const invalid = claims.length > 20 || claims.some(s => s.length > 260);
  const plan = !invalid && claims.length ? defencePlan(claims) : undefined;

  async function start() {
    if (!plan || busy || role.trim().length < 2) return;
    setBusy(true);
    setError(false);
    try {
      const id = crypto.randomUUID(), now = Date.now();
      await saveSession({id,createdAt:now,updatedAt:now,deviceMode:mode,defence:true,
        status:"in_progress",turns:[],plan,config:{role:role.trim(),seniority:"student",
          type:"technical",difficulty:"medium",persona:"neutral",questionCount:plan.questions.length,selfReview:true}});
      router.push("/interview?id="+id);
    } catch { setBusy(false); setError(true); }
  }

  return <div className="lab-grid">
    <section>
      <div className="lab-eyebrow">Projects · Experience · Skills</div>
      <h2>Defend your résumé</h2>
      <p>Practise explaining a design choice, a result or a contribution. Maya asks follow-ups based on your answers.</p>
      <ol className="lab-plan">
        <li><span>01</span><div><strong>Choose your claims</strong><p>Paste a few bullets. Remove personal details before you begin.</p></div></li>
        <li><span>02</span><div><strong>Give evidence</strong><p>For a speed improvement, explain what you measured before and after.</p></div></li>
        <li><span>03</span><div><strong>Review your answers</strong><p>Score each claim against the checklist and retry weak answers.</p></div></li>
      </ol>
    </section>
    <form className="lab-panel" onSubmit={e=>{e.preventDefault();void start();}}>
      <h2>Build your round</h2>
      <label className="field"><span className="field__label">Target role</span>
        <input className="input" maxLength={120} value={role} onChange={e=>setRole(e.target.value)} /></label>
      <label className="field"><span className="field__label">Résumé claims · one per line</span>
        <textarea rows={6} className="input" maxLength={6000} value={raw}
          placeholder="Built a reporting dashboard with PostgreSQL" onChange={e=>setRaw(e.target.value)}/></label>
      <p className="field__help">Up to 20 claims, 260 characters each. Pasted claims generate questions on this device. Saved questions may sync if you enable review sync.</p>
      <details className="preflight">
        <summary>Import from a résumé with AI</summary>
        <p className="field__help">Optional. Hotseat sends résumé text to the configured AI provider for extraction. Check the imported lines before starting.</p>
        <ResumeInput profile={profile} onChange={value=>{
          setProfile(value);
          setRaw(value ? profileClaims(value) : "");
        }}/>
      </details>
      <label className="field"><span className="field__label">Answer mode</span>
        <select className="input" value={mode} onChange={e=>setMode(e.target.value as DeviceMode)}>
          <option value="typed">Type answers</option><option value="microphone">Microphone</option><option value="camera">Camera and microphone</option>
        </select></label>
      {mode !== "typed" && <p className="field__help">Live captions may use your browser’s online speech service.</p>}
      {invalid && <p role="alert">Shorten the list or split long claims onto separate lines.</p>}
      {plan && <p className="field__help">{claims.length} unique claims · {plan.questions.length} questions plus follow-ups</p>}
      {error && <p role="alert">Unable to save your interview. Check available browser storage.</p>}
      <button disabled={!plan || role.trim().length < 2 || busy} className="btn btn--primary">{busy?"Preparing…":"Start résumé defence"}</button>
    </form>
  </div>;
}
