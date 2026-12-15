"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DIFFICULTIES, INTERVIEW_TYPES, SENIORITIES, labelOf } from "@/lib/catalog";
import { tracks, type Track } from "@/lib/rounds";
import { practiceWeek, readiness } from "@/lib/readiness";
import type { Summary } from "@/lib/summaries";
import type { Session } from "@/lib/types";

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
  const focus = skills[0]?.label;
  const week = practiceWeek(skills);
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
      {groups.map(({ id, config: c }) => <option key={id} value={id}>{c.role} · {labelOf(SENIORITIES, c.seniority)} · {c.placement ? "Placement" : labelOf(INTERVIEW_TYPES, c.type)} · {labelOf(DIFFICULTIES, c.difficulty)} · {c.selfReview ? "Self-rated" : "AI"}</option>)}
    </select>
    <p className="field__help ready-context">{group.config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, group.config.type)} · {labelOf(DIFFICULTIES, group.config.difficulty)} · {group.config.selfReview ? "Self-rated" : "AI-scored"}</p>
    <dl className="ready-numbers">
      <div><dt>Latest</dt><dd>{latest}<small>/100</small></dd></div>
      <div><dt>Average · last {Math.min(5, count)}</dt><dd>{average}</dd></div>
      <div><dt>Change</dt><dd>{change === undefined ? "—" : (change > 0 ? "+" : "") + change}</dd></div>
      <div><dt>Completed</dt><dd>{count}</dd></div>
    </dl>
    {focus ? <div className="ready-focus">
      <div>
        <h3>Focus next</h3><p className="ready-skill">{focus}</p>
        <p className="field__help">Your lowest average in these rounds. Skipped questions score zero.</p>
        {skills[0].attempts === 1 && <p className="field__help">One score so far. Repeat this skill before drawing conclusions.</p>}
        {/sql|databases/i.test(focus) && <Link href="/practice?mode=sql" className="textlink">Open SQL practice</Link>}
        {/algorithms|javascript|data structures/i.test(focus) && <Link href="/practice?mode=javascript" className="textlink">Open coding practice</Link>}
      </div>
      <div>{skills.slice(0, 4).map((skill) => <div className="ready-meter" key={skill.label}>
        <div><span>{skill.label}</span><strong>{skill.average}/100</strong></div>
        <meter aria-label={skill.label + " average"} min={0} max={100} value={skill.average} />
      </div>)}</div>
    </div> : <p className="section__note">Complete a scored answer to see skill recommendations.</p>}
    {!!week.length && <details className="ready-week">
      <summary>Seven-day practice plan</summary>
      <ol className="lab-plan">{week.map((item, i) => <li key={item}><span>Day {i + 1}</span>{item}</li>)}</ol>
    </details>}
  </section>;
}
