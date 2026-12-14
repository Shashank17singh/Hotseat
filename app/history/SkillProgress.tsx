"use client";

import { useState } from "react";
import Link from "next/link";
import { HeatCurve } from "@/components/HeatCurve";
import { SkillPractice } from "@/components/SkillPractice";
import { DIFFICULTIES, INTERVIEW_TYPES, labelOf, SENIORITIES } from "@/lib/catalog";
import { comparableAnswers, skillProgress } from "@/lib/progress";
import type { Session } from "@/lib/types";

const shortDate = (time: number) => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const fullDate = (time: number) => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

type Attempt = ReturnType<typeof comparableAnswers>[number];

function AnswerComparison({ items }: { items: Attempt[] }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const recent = items.find((item) => item.key === second) ?? items[0];
  const older = items.filter((item) => item.sessionId !== recent?.sessionId && item.date <= recent.date);
  const earlier = older.find((item) => item.key === first) ?? older[0];
  if (!earlier || !recent) return null;
  const change = recent.review.score - earlier.review.score;

  function panel(label: string, current: Attempt, options: Attempt[], select: (key: string) => void) {
    return (
      <article className="comparison__answer">
        <label className="field">
          <span className="field__label">{label}</span>
          <select className="input" value={current.key} onChange={(event) => select(event.target.value)}>
            {options.map((item) => <option key={item.key} value={item.key}>
              {new Date(item.date).toLocaleString()} · Q{item.number} · {item.review.score}/100{item.company && ` · ${item.company}`}
            </option>)}
          </select>
        </label>
        <strong>{current.question.question}</strong>
        {current.turns.map((turn) => (
          <div key={turn.id}>
            {turn.kind === "follow_up" && <p className="review__label">{turn.prompt}</p>}
            {turn.answer && <p>{turn.answer}</p>}
            {turn.code && <pre className="code"><code>{turn.code}</code></pre>}
          </div>
        ))}
        {current.review.whatWorked && <p><strong>What worked</strong> · {current.review.whatWorked}</p>}
        {current.review.whatToImprove && <p><strong>Next time</strong> · {current.review.whatToImprove}</p>}
      </article>
    );
  }

  const later = items.filter((item) => item.sessionId !== items.at(-1)?.sessionId);
  return (
    <section aria-label="Compare answers" className="comparison">
      <h3>Compare answers</h3>
      <p className="section__note" role="status">Question score change · {change > 0 ? "+" : ""}{change} points. Each score includes follow-ups.</p>
      <div className="grid-2">
        {panel("Earlier answer", earlier, older, setFirst)}
        {panel("Later answer", recent, later, (value) => { setFirst(""); setSecond(value); })}
      </div>
    </section>
  );
}

export function SkillProgress({ sessions }: { sessions: Session[] }) {
  const [groupKey, setGroupKey] = useState("");
  const [skillKey, setSkillKey] = useState("");
  const groups = skillProgress(sessions);
  const group = groups.find((item) => item.key === groupKey) ?? groups[0];
  if (!group) return null;

  const skill = group.skills.find((item) => item.key === skillKey) ?? group.skills[0];
  const [latest, previous] = skill.scores;
  const source = sessions.find((item) => item.id === latest.sessionId);
  const change = previous ? latest.score - previous.score : undefined;
  const points = [...skill.scores].reverse().map((point) => ({ label: shortDate(point.date), score: point.score }));

  return (
    <section className="section" aria-labelledby="skill-progress-head">
      <h2 id="skill-progress-head">Progress by skill</h2>
      <p className="section__note">Compare the same role, format, level and difficulty. Skills appear in order of lowest recent score first.</p>
      <div className="grid-2">
        <div className="field">
          <label className="field__label" htmlFor="progress-group">Interview group</label>
          <select id="progress-group" className="input" value={group.key} onChange={(event) => { setGroupKey(event.target.value); setSkillKey(""); }}>
            {groups.map(({ key, config }) => (
              <option key={key} value={key}>{config.role}, {labelOf(SENIORITIES, config.seniority)}, {labelOf(DIFFICULTIES, config.difficulty)} · {config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, config.type)} · {config.selfReview ? "Self-rated" : "AI"}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="progress-skill">Skill</label>
          <select id="progress-skill" className="input" value={skill.key} onChange={(event) => setSkillKey(event.target.value)}>
            {group.skills.map((item) => <option value={item.key} key={item.key}>{item.label}</option>)}
          </select>
        </div>
      </div>
      <dl className="stats" style={{ marginTop: "var(--space-md)" }}>
        <div><dt>Latest score</dt><dd><span className="figure">{latest.score}</span> <small>out of 100</small></dd></div>
        <div><dt>Change since last score</dt><dd>{change === undefined ? "First score" : <span className="figure">{change > 0 ? "+" : ""}{change}</span>}</dd></div>
        <div><dt>Interviews scored</dt><dd className="figure">{skill.scores.length}</dd></div>
      </dl>
      {points.length > 1 && (
        <HeatCurve points={points} caption={`${skill.label} scores over time: ${points.map((point) => `${point.label}, ${point.score}`).join("; ")}`} />
      )}
      {latest.practice && <p className="section__note"><strong>Practise next</strong> {latest.practice}</p>}
      {source && <div className="btn-row"><SkillPractice session={source} skill={skill.label} /></div>}
      {previous ? <AnswerComparison key={group.key + skill.key} items={comparableAnswers(sessions, skill)} />
        : <p className="practice-context">Complete another interview on this skill to compare your answers side by side.</p>}
      <table className="rows">
        <thead><tr><th scope="col">Interview date</th><th scope="col">Score</th><th scope="col">Report</th></tr></thead>
        <tbody>
          {skill.scores.map((item, index) => (
            <tr key={item.sessionId}>
              <td>{fullDate(item.date)}</td>
              <td className="figure">{item.score}</td>
              <td><Link href={`/report/${item.sessionId}`} aria-label={`Open report for ${fullDate(item.date)}, result ${index + 1}`}>Open report</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
