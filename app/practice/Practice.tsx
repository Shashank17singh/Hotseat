"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { playgroundDrafts, saveSolution } from "@/lib/lab-drafts";
import { useEffect, useState } from "react";
import { LabEditor } from "@/components/LabEditor";
import { remoteTasks } from "@/lib/remote-lab";
import { tasks } from "@/lib/lab";
import { Defence } from "./Defence";
import { ReviewQueue } from "./ReviewQueue";
import { tracks, type Track } from "@/lib/rounds";
import { DeviceCheck, SpeakerTest } from "../setup/DeviceCheck";
import { RoundOptions } from "@/components/RoundOptions";
import { placementPlan, roundLevel, type Level } from "@/lib/placement";
import { listSessions, saveSession } from "@/lib/storage";
import type { DeviceMode, InterviewConfig } from "@/lib/types";

const schedule = [
  ["01", "Algorithms", "Solve an array, string or stack problem in JavaScript."],
  ["02", "SQL", "Query a sample database and check the results."],
  ["03–05", "Résumé discussion", "Explain your project, architecture and debugging decisions."],
  ["06–12", "Technical fundamentals", "Discuss databases, software design, networking, operating systems, cloud, APIs and deployment."],
  ["13–15", "Behavioural", "Describe how you work with people, set priorities and learn."],
];

function Placement({ initial }: { initial: Track }) {
  const [track, setTrack] = useState(initial);
  const [setNumber, chooseSet] = useState("auto");
  const [level,setLevel] = useState<Level>("adaptive");
  const [strict,setStrict] = useState(false);
  const [minutes,setMinutes] = useState(0);
  const [checking, setChecking] = useState(false);
  const [name, focus] = tracks[track];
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
      const history = await listSessions();
      const difficulty = roundLevel(level,history,track === "general" ? undefined : name,role);
      const config: InterviewConfig = {
        placement: true, company: track === "general" ? undefined : name, type: "mixed", role: role.trim(), seniority: "student", persona: "neutral",
        questionCount: 15, difficulty, selfReview: true,
      };
      const previous = history.filter((s) => s.config.placement && s.config.company === config.company);
      const plan = placementPlan(project, setNumber === "auto" ? previous.length : Number(setNumber), track, difficulty);
      const id = crypto.randomUUID();
      const now = Date.now();
      await saveSession({ id, config, plan, strict:strict && device === "typed", timeLimitMinutes: device === "typed" ? minutes : 0, createdAt: now, updatedAt: now, turns: [], deviceMode: device, status: "in_progress" });
      router.push("/interview?id=" + id);
    } catch { setFailed(true); setBusy(false); }
  }

  return <div className="lab-grid">
    <section aria-labelledby="round-title">
      <div className="lab-eyebrow">15 questions · Fresher · {level}</div>
      <h2 id="round-title">{track === "general" ? "Software placement round" : name + " practice round"}</h2>
      <ol className="lab-plan">{schedule.map(([number, title, note]) =>
        <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{number === "06–12" && track !== "general" ? focus + ", plus core software concepts." : note}</p></div></li>)}</ol>
    </section>
    <form className="lab-panel" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <h2>Set up your round</h2>
      <p className="section__note">No API key needed. Local tests score submitted code using sample and hidden cases. Use a checklist to review other answers.</p>
      <div className="field">
        <label className="field__label" htmlFor="track">Company practice</label>
        <select id="track" className="input" value={track} onChange={(e) => setTrack(e.target.value as Track)}>
          {Object.entries(tracks).map(([id, [title]]) => <option key={id} value={id}>{title}</option>)}
        </select>
        <p className="field__help">Independent practice scenarios. Companies do not supply or endorse these questions.</p>
      </div>
      <label className="field"><span className="field__label">Question set</span>
        <select className="input" value={setNumber} onChange={e => chooseSet(e.target.value)}>
          <option value="auto">Rotate automatically</option>
          {[0,1,2].map(n => <option key={n} value={n}>Set {n+1}</option>)}
        </select>
        <span className="field__help">{track === "general" ? "Each set changes the coding exercises." : "Each set changes both coding exercises and four company scenarios."}</span>
      </label>
      <label className="field"><span className="field__label">Target role</span>
        <input className="input" value={role} maxLength={120} required minLength={2} onChange={(e) => setRole(e.target.value)} /></label>
      <label className="field"><span className="field__label">Project from your résumé (optional)</span>
        <input className="input" value={project} maxLength={80} placeholder="Project name" onChange={(e) => setProject(e.target.value)} /></label>
      <label className="field"><span className="field__label">Answer mode</span>
        <select className="input" value={device} onChange={(e) => {setStrict(false);setDevice(e.target.value as DeviceMode);}}>
          <option value="typed">Type answers</option><option value="microphone">Microphone</option><option value="camera">Camera and microphone</option>
        </select></label>
      <RoundOptions strict={strict} setStrict={setStrict} level={level} setLevel={setLevel} minutes={minutes} setMinutes={setMinutes} typed={device === "typed"} />
      <details className="preflight" onToggle={(e) => setChecking(e.currentTarget.open)}>
        <summary>Check {device === "typed" ? "speaker" : device === "camera" ? "mic, camera and speaker" : "mic and speaker"}</summary>
        {checking && (device === "typed" ? <SpeakerTest /> : <DeviceCheck key={device} audioOnly={device === "microphone"} />)}
      </details>
      <p className="field__help">Maya reads the questions aloud when voice is enabled in <Link href="/settings#voice-head">Settings</Link>. The first download is about 52 MB.</p>
      {failed && <p role="alert" className="notice">Could not save your round. Check browser storage and try again.</p>}
      <button className="btn btn--primary btn--large" disabled={busy || role.trim().length < 2}>{busy ? "Preparing…" : "Start placement interview"}</button>
    </form>
  </div>;
}

const modes = [["placement", "Placement"], ["defence", "Résumé defence"], ["javascript", "JavaScript"], ["python", "Python"], ["java", "Java"], ["cpp", "C++"], ["sql", "SQL"], ["review", "Review"]];

export function Practice() {
  const params = useSearchParams();
  const mode = modes.find(([key]) => key === params.get("mode"))?.[0] ?? "placement";
  const company = params.get("company")?.toLowerCase() || "";
  const initial = Object.hasOwn(tracks, company) ? company as Track : "general";
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saves, setSaves] = useState<Record<string,boolean | "conflict">>({});
  useEffect(() => {
    let live = true;
    queueMicrotask(() => { if (live) setDrafts(prior => ({...playgroundDrafts(), ...prior})); });
    return () => { live = false; };
  }, []);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const available = [...tasks, ...remoteTasks].filter((t) => t.language === mode);
  const task = available.find((t) => t.id === selected[mode]) ?? available[0];
  const saved = task && (saves[task.id] ?? true);
  function write(code: string, force = false) {
    const expected = drafts[task.id] ?? task.starter;
    const status = saved === "conflict" && !force ? saved : saveSolution(task.id,code,task.starter,force ? undefined : expected);
    setDrafts({...drafts,[task.id]:code});
    setSaves({...saves,[task.id]:status});
  }
  return <>
    <nav aria-label="Practice modes" className="lab-tabs">
      {modes.map(([id, label]) => <Link key={id} href={"/practice?mode=" + id} scroll={false} aria-current={mode === id ? "page" : undefined}>{label}</Link>)}
    </nav>
    {mode === "placement" && <Placement key={initial} initial={initial} />}
    {mode === "defence" && <Defence />}
    {mode === "review" && <ReviewQueue /> }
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
        <p className="field__help">{mode === "sql" ? "Use a single SQLite SELECT or WITH query. Each test gets a fresh database. Column order and row order count." : mode === "javascript" ? "Keep the function name solve. Return the value directly. Each test runs separately in QuickJS." :
          "Keep the solve signature and return the result without printing. All tests run together. " +
          (mode === "java" ? "Hotseat supplies the Main class and java.util imports." : mode === "cpp" ? "Standard library headers and namespace std are included." : "Use Python 3.")}</p>
      </section>
      <section className="lab-panel" aria-label="Playground">
        <LabEditor key={task.id} task={task} source={drafts[task.id] ?? task.starter}
          onChange={write} />
        {saved === "conflict" ? <div className="notice" role="alert">
          <p>This exercise changed in another tab. Your edit is still here. Choose which version to keep before leaving.</p>
          <div className="btn-row">
            <button className="btn" onClick={() => {
              setDrafts({...drafts,[task.id]:playgroundDrafts()[task.id] ?? task.starter});
              setSaves({...saves,[task.id]:true});
            }}>Load saved code</button>
            <button className="btn" onClick={() => write(drafts[task.id],true)}>Replace saved code</button>
          </div>
        </div> : <p className="field__help" role={saved ? undefined : "alert"}>{saved
          ? "Drafts save in this browser. Reset code clears this exercise’s draft."
          : "Draft could not be saved. Copy your code before leaving."}</p>}
      </section>
    </div>}
  </>;
}
