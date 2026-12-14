import { labelKey } from "./score";
import { interviewSummary, type InterviewSummary, type Summary } from "./summaries";
import type { Session } from "./types";

function mean(scores: number[]) {
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

// Compare like with like. Local records take precedence over their synced copies.
export function readiness(sessions: Session[], remote: Summary[]) {
  const unique = new Map<string, InterviewSummary>();
  for (const row of remote) if (row.kind === "interview") unique.set(row.id, row);
  for (const session of sessions) {
    const row = interviewSummary(session);
    if (row) unique.set(row.id, row);
  }
  const groups = new Map<string, InterviewSummary[]>();
  for (const row of [...unique.values()].sort((a, b) => b.date - a.date)) {
    const c = row.config;
    const id = JSON.stringify([labelKey(c.role), c.seniority, c.type, c.difficulty, !!c.selfReview, !!c.placement]);
    const entries = groups.get(id) ?? [];
    entries.push(row);
    groups.set(id, entries);
  }
  return [...groups].map(([id, rows]) => {
    const recent = rows.slice(0, 5);
    const scores = new Map<string, { label: string; values: number[] }>();
    for (const row of recent) {
      for (const skill of row.skills) {
        const key = labelKey(skill.label);
        if (!scores.has(key)) scores.set(key, { label: skill.label, values: [] });
        scores.get(key)!.values.push(skill.score);
      }
    }
    const skills = [...scores.values()].map(({ label, values }) => ({
      label, average: mean(values), attempts: values.length,
    })).sort((a, b) => a.average - b.average || b.attempts - a.attempts || a.label.localeCompare(b.label));
    return {
      id, config: rows[0].config, count: rows.length, average: mean(recent.map((r) => r.overall)),
      latest: rows[0].overall, change: rows.length > 1 ? rows[0].overall - rows[1].overall : undefined, skills,
    };
  });
}

export function practiceWeek(skills: { label: string }[]) {
  const first = skills[0]?.label;
  if (!first) return [];
  const second = skills[1]?.label ?? first;
  return [
    "Explain " + first + " in 90 seconds. Write down where you hesitated.",
    "Work through a concrete example of " + first + ". Include one edge case.",
    "Explain a decision involving " + second + " and one alternative you rejected.",
    "Repeat the first explanation without notes. Compare it with your first attempt.",
    "Answer a follow-up about " + second + " under a new constraint.",
    "Practise three questions on " + first + " and write down one improvement.",
    "Repeat a comparable interview and check how your score changed.",
  ];
}
