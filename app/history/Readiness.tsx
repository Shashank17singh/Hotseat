"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DIFFICULTIES, INTERVIEW_TYPES, SENIORITIES, labelOf } from "@/lib/catalog";
import { practiceWeek, readiness } from "@/lib/readiness";
import type { Summary } from "@/lib/summaries";
import type { Session } from "@/lib/types";

export function Readiness({ sessions, synced }: { sessions: Session[]; synced: Summary[] }) {
  const groups = useMemo(() => readiness(sessions, synced), [sessions, synced]);
  const [selected, setSelected] = useState("");
  const group = groups.find((g) => g.id === selected) ?? groups[0];
  if (!group) return null;
  const { count, average, latest, change, skills } = group;
  const focus = skills[0]?.label;
  const week = practiceWeek(skills);
  return <section className="section readiness" aria-labelledby="readiness-title">
    <div className="lab-heading">
      <h2 id="readiness-title">Interview readiness</h2>
      <Link className="textlink" href="/practice">Open practice lab</Link>
    </div>
    <p className="section__note">Compare recent rounds with the same role, level, format, difficulty and scoring method.</p>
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
        <p className="field__help">Your lowest average among assessed skills in these recent rounds.</p>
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
