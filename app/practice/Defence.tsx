"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ResumeInput } from "@/components/ResumeInput";
import { claimList, defencePlan, profileClaims, projectPlan } from "@/lib/defence";
import { saveSession } from "@/lib/storage";
import type { DeviceMode, ResumeProfile, Session } from "@/lib/types";

export function Defence({prior,project=false}:{prior?:Session;project?:boolean}) {
  const router = useRouter();
  const [role,setRole] = useState(prior?.config.role ?? "Software Engineer");
  const [mode,setMode] = useState<DeviceMode>(prior?.deviceMode ?? "typed");
  const [raw,setRaw] = useState(()=>claimList(prior?.plan.questions.map(q=>q.question.match(/^Your r[e\u00e9]sum[e\u00e9] says “(.+)”[.]? /)?.[1] ?? "").join("\n") ?? "").join("\n"));
  const [deep,setDeep] = useState(project || !!prior?.projectBrief);
  const [name,setName] = useState(prior?.projectBrief?.name ?? "");
  const [stack,setStack] = useState(prior?.projectBrief?.stack ?? "");
  const [feature,setFeature] = useState(prior?.projectBrief?.feature ?? "");
  const [profile,setProfile] = useState<ResumeProfile>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const claims = claimList(raw);
  const invalid = !deep && (claims.length > 20 || claims.some(s => s.length > 260));
  const brief = {name:name.trim(),stack:stack.trim(),feature:feature.trim()};
  const plan = deep ? (Object.values(brief).every(Boolean) ? projectPlan(brief) : undefined) :
    !invalid && claims.length ? defencePlan(claims) : undefined;

  async function start() {
    if (!plan || busy || role.trim().length < 2) return;
    setBusy(true);
    setError(false);
    try {
      const id = crypto.randomUUID(), now = Date.now();
      await saveSession({id,createdAt:now,updatedAt:now,deviceMode:mode,defence:true,projectBrief:deep?brief:undefined,
        status:"in_progress",turns:[],plan,config:{role:role.trim(),seniority:"student",
          type:"technical",difficulty:"medium",persona:"neutral",questionCount:plan.questions.length,selfReview:true}});
      router.push("/interview?id="+id);
    } catch { setBusy(false); setError(true); }
  }

  return <div className="lab-grid">
    <section>
      <div className="lab-eyebrow">Projects · Experience · Skills</div>
      <h2>{deep?"Explain your project":"Defend your resume"}</h2>
      <p>Practise explaining a design choice, a result or a contribution. Maya asks follow-ups based on your answers.</p>
      <ol className="lab-plan">
        <li><span>01</span><div><strong>{deep?"Choose a feature":"Choose your claims"}</strong><p>{deep?"Pick something you built and trace how it works.":"Paste a few bullets. Remove personal details before you begin."}</p></div></li>
        <li><span>02</span><div><strong>Give evidence</strong><p>For a speed improvement, explain what you measured before and after.</p></div></li>
        <li><span>03</span><div><strong>Review your answers</strong><p>Score each claim against the checklist and retry weak answers.</p></div></li>
      </ol>
    </section>
    <form className="lab-panel" onSubmit={e=>{e.preventDefault();void start();}}>
      <h2>Build your round</h2>
      <label className="field"><span className="field__label">Target role</span>
        <input className="input" maxLength={120} value={role} onChange={e=>setRole(e.target.value)} /></label>
      <label className="tick strict-choice">
        <input type="checkbox" checked={deep} onChange={e=>setDeep(e.target.checked)} />
        <span>Project deep dive<small>Eight questions on ownership, architecture, data, testing and deployment.</small></span>
      </label>
      {deep ? <>
        <label className="field"><span className="field__label">Project name</span>
          <input className="input" value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder="Interview practice app" /></label>
        <label className="field"><span className="field__label">Technologies used</span>
          <input className="input" value={stack} onChange={e=>setStack(e.target.value)} maxLength={140} placeholder="Next.js, TypeScript, Supabase" /></label>
        <label className="field"><span className="field__label">Feature you built</span>
          <textarea className="input" rows={3} value={feature} onChange={e=>setFeature(e.target.value)} maxLength={180} placeholder="Sync practice history between devices" /></label>
        <p className="field__help">Questions are built on this device. Leave out secrets and private data. Bookmarked questions may sync if you enable review sync.</p>
      </> : <>
      <label className="field"><span className="field__label">Resume claims · one per line</span>
        <textarea rows={6} className="input" maxLength={6000} value={raw}
          placeholder="Built a reporting dashboard with PostgreSQL" onChange={e=>setRaw(e.target.value)}/></label>
      <p className="field__help">Up to 20 claims, 260 characters each. Pasted claims generate questions on this device. Saved questions may sync if you enable review sync.</p>
      <details className="preflight">
        <summary>Import from a resume with AI</summary>
        <p className="field__help">Optional. Hotseat sends resume text to the configured AI provider for extraction. Check the imported lines before starting.</p>
        <ResumeInput profile={profile} onChange={value=>{
          setProfile(value);
          setRaw(value ? profileClaims(value) : "");
        }}/>
      </details></>}
      <label className="field"><span className="field__label">Answer mode</span>
        <select className="input" value={mode} onChange={e=>setMode(e.target.value as DeviceMode)}>
          <option value="typed">Type answers</option><option value="microphone">Microphone</option><option value="camera">Camera and microphone</option>
        </select></label>
      {mode !== "typed" && <p className="field__help">Live captions may use your browser’s online speech service.</p>}
      {invalid && <p role="alert">Shorten the list or split long claims onto separate lines.</p>}
      {plan && <p className="field__help">{deep?"Project deep dive":claims.length+(claims.length===1?" unique claim":" unique claims")} · {plan.questions.length} questions plus follow-ups</p>}
      {error && <p role="alert">Unable to save your interview. Check available browser storage.</p>}
      <button disabled={!plan || role.trim().length < 2 || busy} className="btn btn--primary">{busy?"Preparing…":deep?"Start project interview":"Start resume defence"}</button>
    </form>
  </div>;
}
