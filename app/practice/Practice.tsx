"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { playgroundDrafts, saveSolution } from "@/lib/lab-drafts";
import { useEffect, useState } from "react";
import { LabEditor } from "@/components/LabEditor";
import { remoteTasks } from "@/lib/remote-lab";
import { GradeSolution } from "./GradeSolution";
import {guidance,levelOf} from "@/lib/training";
import { tasks } from "@/lib/lab";
import { Workshop } from "./Workshop";
import {fromJob,panels,panelPlan,remap,topicName,type Panel,type Template} from "@/lib/studio";
import { CustomRound } from "./CustomRound";
import { Defence } from "./Defence";
import { ReviewQueue } from "./ReviewQueue";
import { tracks, type Track } from "@/lib/rounds";
import { DeviceCheck, SpeakerTest } from "../setup/DeviceCheck";
import { RoundOptions } from "@/components/RoundOptions";
import { customPlan, placementPlan, repeatSetup, roundLevel, type Mix, type Level } from "@/lib/placement";
import { loadSession, listSessions, saveSession } from "@/lib/storage";
import type { DeviceMode, InterviewConfig, Session } from "@/lib/types";

const schedule = [
  ["01", "Algorithms", "Solve an array, string or stack problem in JavaScript."],
  ["02", "SQL", "Query a sample database and check the results."],
  ["03–05", "Resume discussion", "Explain your project, architecture and debugging decisions."],
  ["06–12", "Technical fundamentals", "Discuss databases, software design, networking, operating systems, cloud, APIs and deployment."],
  ["13–15", "Behavioural", "Describe how you work with people, set priorities and learn."],
];

function Placement({initial,prior}: {initial:Track;prior?:Session}) {
  const original = prior ? (Object.keys(tracks) as Track[]).find(t=>tracks[t][0]===prior.config.company) ?? "general" : initial;
  const setup = prior && repeatSetup(prior,original);
  const [track, setTrack] = useState(original);
  const [setNumber, chooseSet] = useState(setup ? String(setup.variant) : "auto");
  const [level,setLevel] = useState<Level>(prior ? prior.config.difficulty==="hard"?"hard":prior.config.difficulty==="easy"?"easy":"medium":"adaptive");
  const [strict,setStrict] = useState(!!prior?.strict);
  const [minutes,setMinutes] = useState(prior?.timeLimitMinutes ?? 0);
  const [custom,customize] = useState(!!setup?.custom);
  const [mix,setMix] = useState<Mix>(setup?.custom ?? {javascript:1,sql:1,topics:[2,3,4]});
  const [panel,setPanel]=useState<Panel|"">(setup?.panel??"");
  const [notice,notify]=useState("");
  const total = panel?5:custom ? mix.javascript+mix.sql+mix.topics.length : 15;
  const [checking, setChecking] = useState(false);
  const [name, focus] = tracks[track];
  const router = useRouter();
  const [role, setRole] = useState(prior?.config.role ?? "Software Engineer");
  const [project, setProject] = useState(setup?.project ?? "");
  const [device, setDevice] = useState<DeviceMode>(prior?.deviceMode ?? "typed");
  const [busy, setBusy] = useState(false);
  const [rotation,setRotation] = useState<Record<string,number>>({});
  useEffect(()=>{
    listSessions().then(rows=>{
      const counts:Record<string,number> = {};
      for (const key of Object.keys(tracks) as Track[]) counts[key] = rows.filter(s=>s.config.placement && !s.practiceSetup?.panel && s.config.company===(key==="general"?undefined:tracks[key][0])).length;
      setRotation(counts);
    }).catch(()=>{});
  },[]);
  const variant = setNumber==="auto" ? rotation[track] ?? 0 : Number(setNumber);
  const options = placementPlan(project,variant,track);
  const [failed, setFailed] = useState(false);
  function switchQuestions(nextTrack:Track,set:string) {
    const next=set==="auto"?rotation[nextTrack]??0:Number(set);
    const changed=remap(options.questions,placementPlan(project,next,nextTrack).questions,mix);
    if(custom){
      setMix(changed.mix);
      notify(changed.missing.length?"Unavailable in this set and deselected · "+changed.missing.join(", "):"Kept the selected topics available in this set.");
    }
    setTrack(nextTrack);chooseSet(set);
  }
  function loadTemplate(t:Template) {
    setPanel(t.panel);setTrack(t.track);chooseSet(String(t.variant));setLevel(t.level);
    setDevice(t.device);setMinutes(t.minutes);setStrict(t.strict);setRole(t.role);
    setProject(t.project);customize(t.custom);setMix(t.mix);notify("");
  }
  function generate(text:string) {
    const suggested=fromJob(text,options.questions);
    if(!suggested.javascript&&!suggested.sql&&!suggested.topics.length){
      notify("No matching topics in this set. Try another set or choose topics manually.");return;
    }
    setPanel("");customize(true);setMix(suggested);
    notify("Suggested a custom round. Check the selected topics and edit them below.");
  }
  async function start(now:number) {
    if (busy || role.trim().length < 2 || total<1 || total>20) return;
    setBusy(true);
    setFailed(false);
    try {
      const history = await listSessions();
      const company=track==="general"||panel ? undefined : name;
      const chosen=custom&&!panel?mix:undefined;
      const difficulty = roundLevel(level,history,company,role,chosen,chosen?.topics.map(i=>options.questions[i].competency),panel||undefined);
      const config: InterviewConfig = {
        placement: true, company, type: panel==="hr"?"screening":panel?"behavioral":"mixed", role: role.trim(), seniority: "student", persona: "neutral",
        questionCount: total, difficulty, selfReview: true,
      };
      const plan = panel ? panelPlan(panel,role,difficulty) : custom ? customPlan(project,variant,track,difficulty,mix) : placementPlan(project,variant,track,difficulty);
      const id = crypto.randomUUID();

      await saveSession({ id, config, plan, practiceSetup:{variant,project:panel?"":project,custom:chosen,panel:panel||undefined,fullBank:true}, strict:strict && device === "typed", timeLimitMinutes: device === "typed" ? minutes : 0, createdAt: now, updatedAt: now, turns: [], deviceMode: device, status: "in_progress" });
      router.push("/interview?id=" + id);
    } catch { setFailed(true); setBusy(false); }
  }

  return <div className="lab-grid">
    <section aria-labelledby="round-title">
      <div className="lab-eyebrow">{total} questions · Fresher · {level}</div>
      <h2 id="round-title">{panel?panels[panel]:track === "general" ? "Software placement round" : name + " practice round"}</h2>
      {panel?<div className="lab-example"><p>{panel==="discussion"?"Respond to simulated candidates, challenge an argument and summarise a discussion about AI at work.":"Practise five workplace questions and review your answers against a checklist."}</p></div>:custom ? <div className="lab-example"><strong>Your selection</strong>
        <p>{mix.javascript} JavaScript · {mix.sql} SQL · {mix.topics.length} discussion</p>
        <p>{mix.topics.map(i=>topicName(options.questions,i)).join(" · ")}</p>
        <p>New rounds rotate exercises. Strict mode keeps the same time limit across the whole selection.</p></div> :
      <ol className="lab-plan">{schedule.map(([number, title, note]) =>
        <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{number === "06–12" && track !== "general" ? focus + ", plus core software concepts." : note}</p></div></li>)}</ol>}
    </section>
    <form className="lab-panel" onSubmit={(e) => { e.preventDefault(); void start(Date.now()); }}>
      <h2>Set up your round</h2>
      <p className="section__note">No API key needed. Local tests score submitted code using sample and hidden cases. Use a checklist to review other answers.</p>
      <label className="field">Interview format
        <select className="input" value={panel} onChange={e=>{setPanel(e.target.value as Panel|"");notify("");}}>
          <option value="">Software placement</option>
          {Object.entries(panels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <Workshop current={{track,variant,level,role,project:panel?"":project,strict,minutes,device,panel,custom,mix}}
        apply={loadTemplate} generate={generate} valid={total>0&&total<=20&&role.trim().length>=2}/>
      {notice&&<p role="status" className="notice">{notice}</p>}
      {!panel&&<>
      <div className="field">
        <label className="field__label" htmlFor="track">Company practice</label>
        <select id="track" className="input" value={track} onChange={(e) => switchQuestions(e.target.value as Track,setNumber)}>
          {Object.entries(tracks).map(([id, [title]]) => <option key={id} value={id}>{title}</option>)}
        </select>
        <p className="field__help">Independent practice scenarios. Companies do not supply or endorse these questions.</p>
      </div>
      <label className="field"><span className="field__label">Question set</span>
        <select className="input" value={setNumber} onChange={e => switchQuestions(track,e.target.value)}>
          <option value="auto">Rotate automatically</option>
          {Number(setNumber)>2 && <option value={setNumber}>Saved rotation {Number(setNumber)+1}</option>}
          {[0,1,2].map(n => <option key={n} value={n}>Set {n+1}</option>)}
        </select>
        <span className="field__help">{track === "general" ? "Each set changes the coding exercises." : "Each set changes both coding exercises and four company scenarios."}</span>
      </label>
      <label className="tick strict-choice"><input type="checkbox" checked={custom} onChange={e=>customize(e.target.checked)}/>
        <span>Custom round<small>Pick coding counts and individual topics for a shorter drill or a full simulation.</small></span>
      </label>
      {custom && <CustomRound mix={mix} update={setMix} questions={options.questions}/>}</>}
      <label className="field"><span className="field__label">Target role</span>
        <input className="input" value={role} maxLength={120} required minLength={2} onChange={(e) => setRole(e.target.value)} /></label>
      {!panel&&<label className="field"><span className="field__label">Project from your resume (optional)</span>
        <input className="input" value={project} maxLength={80} placeholder="Project name" onChange={(e) => setProject(e.target.value)} /></label>}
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
      <button className="btn btn--primary btn--large" disabled={busy || total<1 || total>20 || role.trim().length < 2}>{busy ? "Preparing…" : panel?"Start "+panels[panel].toLowerCase():"Start placement interview"}</button>
    </form>
  </div>;
}

const modes = [["placement", "Placement"], ["defence", "Resume defence"], ["review", "Review"]];
const playgroundTasks = [...tasks, ...remoteTasks];

export function Practice() {
  const params = useSearchParams();
  const requestedMode = params.get("mode") ?? "placement";
  const isPracticeMode = modes.some(([id]) => id === requestedMode);
  const isPlaygroundMode = playgroundTasks.some((task) => task.language === requestedMode);
  const mode = isPracticeMode || isPlaygroundMode ? requestedMode : "placement";
  const repeat = params.get("repeat");
  const [loaded,setLoaded] = useState<{id:string;row?:Session}>();
  useEffect(()=>{
    if (!repeat) return;
    let active = true;
    loadSession(repeat).then(row=>{if(active)setLoaded({id:repeat,row});},()=>{if(active)setLoaded({id:repeat});});
    return ()=>{active=false;};
  },[repeat]);
  const prior = repeat && loaded?.id===repeat ? loaded.row : undefined;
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
  const available = playgroundTasks.filter((task) => task.language === mode);
  const [filters,setFilters] = useState<Record<string,string>>({});
  const search = filters[mode] ?? "";
  const [facets,setFacets]=useState<Record<string,{topic:string;level:string}>>({});
  const {topic,level}=facets[mode]??{topic:"",level:""};
  const matches = available.filter(t=>(!topic||t.topic===topic)&&(!level||levelOf(t)===level)&&(t.title+" "+t.topic+" "+t.prompt).toLowerCase().includes(search.toLowerCase().trim()));
  const exercise = params.get("exercise") ?? "";
  const selectionKey = mode+"/"+exercise;
  const task = matches.find((t) => t.id === (selected[selectionKey] ?? exercise)) ?? matches[0];
  function filter(query:string,nextTopic:string,nextLevel:string){
    setFacets({...facets,[mode]:{topic:nextTopic,level:nextLevel}});
    setFilters({...filters,[mode]:query});
    const candidates=available.filter(t=>(!nextTopic||t.topic===nextTopic)&&(!nextLevel||levelOf(t)===nextLevel)&&
      (t.title+" "+t.topic+" "+t.prompt).toLowerCase().includes(query.trim().toLowerCase()));
    const current=task?.id??selected[selectionKey]??exercise;
    const preferred=candidates.find(t=>t.id===current)??candidates[0];
    if(preferred)setSelected({...selected,[selectionKey]:preferred.id});
  }
  const browse = <div className="exercise-filters">
    <label className="field"><span className="field__label">Find an exercise · {matches.length} of {available.length}</span>
      <input type="search" className="input" value={search} placeholder={mode==="sql"?"Try joins or ranking":"Try arrays or strings"}
        onChange={e=>filter(e.target.value,topic,level)}/></label>
    <div className="lab-pair">
      <label className="field">Topic<select className="input" value={topic} onChange={e=>filter(search,e.target.value,level)}>
        <option value="">All topics</option>
        {[...new Set(available.map(t=>t.topic))].sort().map(t=><option key={t}>{t}</option>)}
      </select></label>
      <label className="field">Difficulty<select className="input" value={level} onChange={e=>filter(search,topic,e.target.value)}>
        <option value="">All levels</option>
        {["Easy","Medium","Hard"].map(t=><option key={t}>{t}</option>)}
      </select></label>
    </div>
    {(search||topic||level)&&<button type="button" className="textlink" onClick={()=>filter("","","")}>Clear filters</button>}
  </div>;
  const saved = task && (saves[task.id] ?? true);
  function write(code: string, force = false) {
    if (!task) return;
    const expected = drafts[task.id] ?? task.starter;
    const status = saved === "conflict" && !force ? saved : saveSolution(task.id,code,task.starter,force ? undefined : expected);
    setDrafts({...drafts,[task.id]:code});
    setSaves({...saves,[task.id]:status});
  }
  return <>
    <nav aria-label="Practice modes" className="lab-tabs">
      {modes.map(([id, label]) => <Link key={id} href={"/practice?mode=" + id} scroll={false} aria-current={mode === id ? "page" : undefined}>{label}</Link>)}
    </nav>
    {repeat && loaded?.id!==repeat ? <p role="status">Loading previous settings…</p> : <>
      {repeat && !prior && <p role="status">This interview is unavailable on this device. You can start a fresh round.</p>}
      {mode === "placement" && <Placement key={initial+repeat} initial={initial} prior={prior?.config.placement?prior:undefined} />}
      {mode === "defence" && <Defence key={String(repeat)+params.get("project")} project={params.get("project")==="1"} prior={prior?.defence?prior:undefined}/>}
    </>}
    {mode === "review" && <ReviewQueue /> }
    {!!available.length && <div className="lab-grid">
      <section aria-labelledby={task ? "task-title" : undefined}>
        {browse}
        {!task ? <p role="status">No matching exercises. Try another topic.</p> : <>
        <label className="field"><span className="field__label">Exercise</span>
          <select className="input" value={task.id} onChange={(e) => setSelected({ ...selected, [selectionKey]: e.target.value })}>
            {matches.map((t, i) => <option value={t.id} key={t.id}>{i + 1}. {t.title}</option>)}
          </select>
        </label>
        <div className="lab-eyebrow">{levelOf(task)} · {task.topic} · {task.cases.length} tests</div>
        <h2 id="task-title">{task.title}</h2>
        <p>{task.prompt}</p>
        <details className="lab-example" key={task.id}><summary>Show hint</summary><p>{task.hint}</p><p>{guidance(task)}</p></details>
        <p className="field__help">{mode === "sql" ? "Use a single SQLite SELECT or WITH query. Each test gets a fresh database. Column order and row order count." : mode === "javascript" ? "Keep the function name solve. Return the value directly. Each test runs separately in QuickJS." :
          "Keep the solve signature and return the result without printing. All tests run together. " +
          (mode === "java" ? "Hotseat supplies the Main class and java.util imports." : mode === "cpp" ? "Standard library headers and namespace std are included." : "Use Python 3.")}</p>
        </>}
      </section>
      {task && <section className="lab-panel" aria-label="Playground">
        <LabEditor key={task.id} task={task} source={drafts[task.id] ?? task.starter}
          onChange={write} />
        {!["python","java","cpp"].includes(mode) && <GradeSolution key={"grade-"+task.id} task={task} code={drafts[task.id] ?? task.starter}/>}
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
      </section>}
    </div>}
  </>;
}
