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
    const base = [labelKey(c.role), c.seniority, c.type, c.difficulty, !!c.selfReview, !!c.placement];
    if(row.panel)base.push(row.panel);
    if(row.topics?.length)base.push(JSON.stringify(row.topics));
    if (row.project) base.push("project");
    if (row.defence || row.strict || row.minutes || row.mix) base.push(!!row.defence,!!row.strict,String(row.minutes || 0),row.mix ?? "");
    const id = JSON.stringify(base);
    const entries = groups.get(id) ?? [];
    entries.push(row);
    groups.set(id, entries);
  }
  return [...groups].map(([id, rows]) => {
    const complete = rows.filter(row=>!row.coverage || row.coverage.assessed===row.coverage.total);
    const recent = complete.slice(0,5);
    const axes = new Map<string,number[]>();
    const scores = new Map<string, { label: string; values: number[] }>();
    for (const row of recent) {
      for (const skill of row.skills) {
        const axis = /sql|data structures|algorithms|coding/i.test(skill.label) ? "Coding and SQL" :
          /team|conflict|collaborat|communicat|prioritis|judgement|leadership|learning|mentoring|motivation|resilience/i.test(skill.label) ? "Behaviour and communication" :
          /ownership|project|measuring outcomes|technical choices|debugging/i.test(skill.label) ? "Project discussion" : "Technical topics";
        if (!axes.has(axis)) axes.set(axis,[]);
        axes.get(axis)!.push(skill.score);
        const key = labelKey(skill.label);
        if (!scores.has(key)) scores.set(key, { label: skill.label, values: [] });
        scores.get(key)!.values.push(skill.score);
      }
    }
    const skills = [...scores.values()].map(({ label, values }) => ({
      label, average: mean(values), attempts: values.length,
    })).sort((a, b) => a.average - b.average || b.attempts - a.attempts || a.label.localeCompare(b.label));
    return {
      id, config: rows[0].config, first:rows[0], count: complete.length, partial:rows.length-complete.length,
      average: recent.length ? mean(recent.map((r) => r.overall)) : undefined, recent,
      axes:[...axes].map(([label,values])=>({label,value:mean(values)})),
      latest: recent[0]?.overall, change: recent.length > 1 ? recent[0].overall - recent[1].overall : undefined, skills,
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

export function preparationTasks(skills:{label:string}[], days:number) {
  if (!skills.length) return [];
  const focus = skills.slice(0,4);
  const week = practiceWeek(focus);
  return Array.from({length:days},(_,i) => {
    const skill = focus[i%focus.length].label;
    const other = focus[(i+1)%focus.length].label;
    if (i < week.length) return week[i];
    if (i === days-1) return "Repeat your target interview and compare your scores and skipped questions with day one.";
    if (i === days-2) return "Rehearse the weakest answer on "+skill+" and explain how you verified the result.";
    if (i%7 === 6) return "Run a timed interview. Check how many questions you completed and choose one answer to redo.";
    const drills = [
      "Trace a real example of "+skill+" from input to outcome. Identify one failure point.",
      "Solve a fresh problem involving "+skill+" and test an edge case.",
      "Record a 90-second answer about "+skill+". Cut vague phrases and try it again.",
      "Compare two approaches to "+skill+" and explain when each wins.",
      focus.length > 1 ? "Link "+skill+" to "+other+" in a project you can defend." : "Explain how you used "+skill+" in your most recent project.",
      "Retry a saved question on "+skill+" without hints and compare your evidence.",
      "Explain how you would measure an improvement in "+skill+".",
      "Sketch a small example of "+skill+" and test the assumptions you made.",
      "Explain "+skill+" to a new team member and answer one follow-up.",
    ];
    return drills[(i-7)%drills.length];
  });
}
