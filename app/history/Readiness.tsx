"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DIFFICULTIES, INTERVIEW_TYPES, SENIORITIES, labelOf } from "@/lib/catalog";
import { tracks, type Track } from "@/lib/rounds";
import {panels} from "@/lib/studio";
import { Radar } from "./Preparation";
import { Roadmap } from "./Roadmap";
import { readiness } from "@/lib/readiness";
import type { InterviewSummary, Summary } from "@/lib/summaries";
import type { Session } from "@/lib/types";

function format(row:InterviewSummary) {
  const [js,sql,...indexes]=row.mix?.split(",").map(Number)??[];
  const parts=[js&&js+" JS",sql&&sql+" SQL",...(row.topics??indexes.map(n=>"Topic "+(n-1)))].filter(Boolean);
  const mode = row.panel?panels[row.panel]:row.project ? "Project deep dive" : row.defence ? "Resume defence" : row.mix ? "Custom · "+parts.join(" + ") :
    row.config.placement ? "Placement" : labelOf(INTERVIEW_TYPES,row.config.type);
  return mode+(row.strict?" · Strict":"")+(row.minutes?" · "+row.minutes+" min":"");
}

export function Readiness({ sessions, synced }: { sessions: Session[]; synced: Summary[] }) {
  const [filter, setFilter] = useState("");
  // Company names are deliberately absent from the synced summary.
  const available = (Object.keys(tracks) as Track[]).filter(id => sessions.some(s =>
    s.config.placement && s.report && s.config.company === (id === "general" ? undefined : tracks[id][0])));
  const active = available.find(id => id === filter);
  const local = useMemo(() => active ? sessions.filter(s => s.config.placement &&
    s.config.company === (active === "general" ? undefined : tracks[active][0])) : sessions, [active,sessions]);
  const groups = useMemo(() => readiness(local, active ? [] : synced), [local,active,synced]);
  const [selected, setSelected] = useState("");
  const group = groups.find((g) => g.id === selected) ?? groups[0];
  if (!group) return null;
  const { count, average, latest, change, skills } = group;
  const focus = skills[0]?.average < 100 ? skills[0].label : undefined;
  const source = local.find(s=>s.id===(group.recent[0] ?? group.first).id);
  const repeat = source && (source.defence || source.config.placement) ? "/practice?mode="+(source.defence?"defence":"placement")+"&repeat="+encodeURIComponent(source.id) :
    group.first.defence ? "/practice?mode=defence" : group.config.placement ? active ? "/practice?company="+active : "/practice" : "/setup";
  const drill = group.recent.flatMap(row=>{
    const session = local.find(s=>s.id===row.id);
    return session?.plan.questions.flatMap(q=>{
      const mark = session.report?.questions.find(m=>m.id===q.id);
      return q.competency===focus && mark?.assessed && mark.score<100 ? [{id:session.id+":"+q.id,score:mark.score}] : [];
    }) ?? [];
  }).sort((a,b)=>a.score-b.score)[0];
  const scope = JSON.stringify([active,group.id]);
  return <section className="section readiness" aria-labelledby="readiness-title">
    <div className="lab-heading">
      <h2 id="readiness-title">Interview readiness</h2>
      <Link className="textlink" href={active ? "/practice?company="+active : "/practice"}>{active ? "Practise this track" : "Open practice lab"}</Link>
    </div>
    <p className="section__note">Compare recent rounds with the same role, level, format, difficulty and scoring method.</p>
    {!!available.length && <label className="field"><span className="field__label">Company breakdown</span>
      <select className="input" value={active ?? ""} onChange={e => { setFilter(e.target.value); setSelected(""); }}>
        <option value="">All interviews and synced summaries</option>
        {available.map(id => <option key={id} value={id}>{tracks[id][0]}</option>)}
      </select>
      {active && <span className="field__help">{tracks[active][0]} rounds on this device. Company names stay out of synced score summaries.</span>}
    </label>}
    <select aria-label="Readiness group" className="input" value={group.id} onChange={(e) => setSelected(e.target.value)}>
      {groups.map(({ id, config: c, first }) => <option key={id} value={id}>{c.role} · {labelOf(SENIORITIES, c.seniority)} · {format(first)} · {labelOf(DIFFICULTIES, c.difficulty)} · {c.selfReview ? "Self-rated" : "AI"}</option>)}
    </select>
    <p className="field__help ready-context">{format(group.first)} · {labelOf(DIFFICULTIES, group.config.difficulty)} · {group.config.selfReview ? "Self-rated" : "AI-scored"}</p>
    {group.partial>0 && <p className="field__help">{group.partial} partial {group.partial===1?"round is":"rounds are"} saved in History and excluded from readiness comparisons.</p>}
    {count>0 && <dl className="ready-numbers">
      <div><dt>Latest</dt><dd>{latest}<small>/100</small></dd></div>
      <div><dt>Average · last {Math.min(5, count)}</dt><dd>{average}</dd></div>
      <div><dt>Change</dt><dd>{change === undefined ? " - " : (change > 0 ? "+" : "") + change}</dd></div>
      <div><dt>Completed</dt><dd>{count}</dd></div>
    </dl>}
    {group.recent.length>0 && <details className="readiness-breakdown">
      <summary>Score trends and topic averages</summary>
      <p className="field__help">Up to five fully scored rounds, newest first. Topic averages use the skill scores in these rounds.</p>
      {group.recent.map(r=><p key={r.id}>{new Date(r.date).toLocaleDateString()} · {r.overall}/100
        {r.coverage && " · "+r.coverage.answered+" of "+r.coverage.total+" answered"}</p>)}
      <Radar axes={group.axes}/>
      {group.axes.map((axis,i)=><div className="topic-meter" key={axis.label}><div><span>{group.axes.length>=3?(i+1)+". ":""}{axis.label}</span><strong>{axis.value}/100</strong></div>
        <meter min={0} max={100} value={axis.value} aria-label={axis.label}/></div>)}
    </details>}
    {focus ? <div className="ready-focus">
      <div>
        <h3>Focus next</h3><p className="ready-skill">{focus}</p>
        <p className="field__help">Your lowest average in these rounds. Skipped questions score zero.</p>
        {skills[0].attempts === 1 && <p className="field__help">One score so far. Repeat this skill before drawing conclusions.</p>}
        {drill && <Link className="textlink" href={"/practice?mode=review&item="+encodeURIComponent(drill.id)}>Retry this weak question</Link>}
        {!drill && /sql|databases/i.test(focus) && <Link href="/practice?mode=sql" className="textlink">Open SQL practice</Link>}
        {!drill && /algorithms|javascript|data structures/i.test(focus) && <Link href="/practice?mode=javascript" className="textlink">Open coding practice</Link>}
      </div>
      <div>{skills.slice(0, 4).map((skill) => <div className="ready-meter" key={skill.label}>
        <div><span>{skill.label}</span><strong>{skill.average}/100</strong></div>
        <meter aria-label={skill.label + " average"} min={0} max={100} value={skill.average} />
      </div>)}</div>
    </div> : <p className="section__note">{skills.length?"All measured skills are at 100. Try a harder round.":"Finish a full round to see recommendations."}</p>}
    {!!skills.length && <Roadmap key={scope} scope={scope} skills={skills}
      href={repeat} />}
  </section>;
}
