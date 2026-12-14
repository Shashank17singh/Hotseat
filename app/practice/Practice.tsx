"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { LabEditor } from "@/components/LabEditor";
import { tasks } from "@/lib/lab";
import { placementPlan } from "@/lib/placement";
import { listSessions, saveSession } from "@/lib/storage";
import type { DeviceMode, InterviewConfig } from "@/lib/types";

const schedule = [
  ["01", "Algorithms", "Solve an array, string or stack problem in JavaScript."],
  ["02", "SQL", "Query a sample database and check the results."],
  ["03–05", "Résumé discussion", "Explain your project, architecture and debugging decisions."],
  ["06–12", "Technical fundamentals", "Discuss databases, software design, networking, operating systems, cloud, APIs and deployment."],
  ["13–15", "Behavioural", "Describe how you work with people, set priorities and learn."],
];

function Placement() {
  const router = useRouter();
  const [role, setRole] = useState("Software Engineer");
  const [project, setProject] = useState("");
  const [device, setDevice] = useState<DeviceMode>("typed");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function start() {
    if (busy || role.trim().length < 2) return;
    setBusy(true);
    setFailed(false);
    try {
      const config: InterviewConfig = {
        placement: true, type: "mixed", role: role.trim(), seniority: "student", persona: "neutral",
        questionCount: 15, difficulty: "medium", selfReview: true,
      };
      const previous = (await listSessions()).filter((s) => s.config.placement);
      const plan = placementPlan(project, previous.length);
      const id = crypto.randomUUID();
      const now = Date.now();
      await saveSession({ id, config, plan, createdAt: now, updatedAt: now, turns: [], deviceMode: device, status: "in_progress" });
      router.push("/interview?id=" + id);
    } catch { setFailed(true); setBusy(false); }
  }

  return <div className="lab-grid">
    <section aria-labelledby="round-title">
      <div className="lab-eyebrow">15 questions · Fresher · Medium</div>
      <h2 id="round-title">Software placement round</h2>
      <ol className="lab-plan">{schedule.map(([number, title, note]) =>
        <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{note}</p></div></li>)}</ol>
    </section>
    <form className="lab-panel" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <h2>Set up your round</h2>
      <p className="section__note">No API key needed. Run code against sample tests and use a checklist to score your answers at the end.</p>
      <label className="field"><span className="field__label">Target role</span>
        <input className="input" value={role} maxLength={120} required minLength={2} onChange={(e) => setRole(e.target.value)} /></label>
      <label className="field"><span className="field__label">Project from your résumé (optional)</span>
        <input className="input" value={project} maxLength={80} placeholder="Project name" onChange={(e) => setProject(e.target.value)} /></label>
      <label className="field"><span className="field__label">Answer mode</span>
        <select className="input" value={device} onChange={(e) => setDevice(e.target.value as DeviceMode)}>
          <option value="typed">Type answers</option><option value="microphone">Microphone</option><option value="camera">Camera and microphone</option>
        </select></label>
      <p className="field__help">Maya reads the questions aloud when voice is enabled in <Link href="/settings#voice-head">Settings</Link>. The first download is about 68 MB.</p>
      {failed && <p role="alert" className="notice">Could not save your round. Check browser storage and try again.</p>}
      <button className="btn btn--primary btn--large" disabled={busy || role.trim().length < 2}>{busy ? "Preparing…" : "Start placement interview"}</button>
    </form>
  </div>;
}

const modes = [["placement", "Placement"], ["javascript", "JavaScript"], ["sql", "SQL"]];

export function Practice() {
  const params = useSearchParams();
  const mode = modes.find(([key]) => key === params.get("mode"))?.[0] ?? "placement";
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, string>>({});
  const available = tasks.filter((t) => t.language === mode);
  const task = available.find((t) => t.id === selected[mode]) ?? available[0];
  return <>
    <nav aria-label="Practice modes" className="lab-tabs">
      {modes.map(([id, label]) => <Link key={id} href={"/practice?mode=" + id} scroll={false} aria-current={mode === id ? "page" : undefined}>{label}</Link>)}
    </nav>
    <div hidden={mode !== "placement"}><Placement /></div>
    {task && <div className="lab-grid">
      <section aria-labelledby="task-title">
        <label className="field"><span className="field__label">Exercise</span>
          <select className="input" value={task.id} onChange={(e) => setSelected({ ...selected, [mode]: e.target.value })}>
            {available.map((t, i) => <option value={t.id} key={t.id}>{i + 1}. {t.title}</option>)}
          </select>
        </label>
        <div className="lab-eyebrow">{task.topic} · {task.cases.length} tests</div>
        <h2 id="task-title">{task.title}</h2>
        <p>{task.prompt}</p>
        <details className="lab-example" key={task.id}><summary>Show hint</summary><p>{task.hint}</p></details>
        <p className="field__help">{mode === "sql" ? "Use a single SQLite SELECT or WITH query. Each test gets a fresh database. Column order and row order count." : "Keep the function name solve. Return the value directly. Each test runs separately in QuickJS."}</p>
      </section>
      <section className="lab-panel" aria-label="Playground">
        <LabEditor key={task.id} task={task} source={drafts[task.id] ?? task.starter}
          onChange={(code) => setDrafts({ ...drafts, [task.id]: code })} />
      </section>
    </div>}
  </>;
}
