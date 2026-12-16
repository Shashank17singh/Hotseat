import type { FeedbackMoment, InterviewPlan, LlmReport, PlannedQuestion, Report, Session, Turn } from "./types";

const HINT_PENALTY = 5;

export const labelKey = (label: string) => label.trim().replace(/\s+/g, " ").toLowerCase();

export function groundJobRequirements(plan: InterviewPlan, description?: string) {
  const posting = labelKey(description ?? "");
  const requirements = new Map<string, string>();
  for (const requirement of plan.jobRequirements ?? []) {
    const key = labelKey(requirement);
    if (key.length >= 4 && posting.includes(key) && !requirements.has(key)) requirements.set(key, requirement);
  }
  return {
    ...plan,
    jobRequirements: [...requirements.values()],
    questions: plan.questions.map((question) => ({
      ...question,
      jobRequirement: requirements.get(labelKey(question.jobRequirement ?? "")),
    })),
  };
}

export function verdictFor(score: number) {
  if (score >= 80) return "Strong";
  if (score >= 65) return "Solid";
  if (score >= 45) return "Developing";
  return "Needs work";
}

// Maps a score to a step of the theme's heat ramp. Step 1 is skipped: it is too dark to read on the ground.
export function heatStep(score: number) {
  if (score >= 85) return 6;
  if (score >= 70) return 5;
  if (score >= 55) return 4;
  if (score >= 40) return 3;
  return 2;
}

// The overall score is computed here, not taken from the model, so it always agrees with the per-question scores.
export function buildReport(llm: LlmReport, questions: PlannedQuestion[], turns: Turn[]): Report {
  const reviews = questions.map((question) => {
    const main = turns.find((t) => t.questionId === question.id && t.kind === "main");
    const review = llm.questions.find((q) => q.id === question.id);
    // Ending early leaves later questions unreached; those are excluded, while a deliberate skip scores zero.
    if (!main || (!main.answer && !main.code && !main.skipped)) {
      return { id: question.id, score: 0, whatWorked: "", whatToImprove: "", betterAnswer: "", assessed: false };
    }
    if (main.skipped) {
      return { id: question.id, score: 0, whatWorked: "", whatToImprove: "You skipped this question.", betterAnswer: review?.betterAnswer ?? "", assessed: true };
    }
    if (!review) {
      return { id: question.id, score: 0, whatWorked: "", whatToImprove: "", betterAnswer: "", assessed: false };
    }
    const hintUsed = turns.some((t) => t.questionId === question.id && t.hintUsed);
    const score = clampScore(review.score - (hintUsed ? HINT_PENALTY : 0));
    const { moments, ...feedback } = review;
    const resolved = new Map<string, FeedbackMoment>();
    for (const moment of moments ?? []) {
      const turn = turns.find((item) => item.id === moment.turnId && item.questionId === question.id && item.answer && !item.skipped);
      const segment = turn?.transcriptSegments?.[moment.segment];
      if (!turn || !segment || turn.metrics?.mode !== "voice" || segment.start >= turn.metrics.seconds) continue;
      resolved.set(`${turn.id}:${segment.start}`, { turnId: turn.id, start: segment.start, note: moment.note });
    }
    return { ...feedback, score, assessed: true, ...(resolved.size ? { moments: [...resolved.values()] } : {}) };
  });

  const assessed = reviews.filter((r) => r.assessed);
  const overall = assessed.length
    ? Math.round(assessed.reduce((sum, r) => sum + r.score, 0) / assessed.length)
    : 0;

  return { ...llm, overall, verdict: verdictFor(overall), questions: reviews };
}

export function scorecard(session: Session, byRequirement = false, includeSkips = true) {
  const { plan, report, turns } = session;
  const groups = new Map<string, {
    label: string;
    questions: { id: string; number: number; score?: number; feedback?: string }[];
  }>();
  for (const requirement of byRequirement ? plan.jobRequirements ?? [] : []) {
    groups.set(labelKey(requirement), { label: requirement, questions: [] });
  }
  plan.questions.forEach((question, index) => {
    const label = byRequirement ? question.jobRequirement : question.competency;
    if (!label) return;
    const key = labelKey(label);
    const group = groups.get(key) ?? { label, questions: [] };
    const review = report?.questions.find((item) => item.id === question.id);
    const answered = turns.some((turn) => turn.questionId === question.id && ((includeSkips && turn.skipped) || turn.answer || turn.code));
    group.questions.push({
      id: question.id,
      number: index + 1,
      score: answered && review?.assessed ? review.score : undefined,
      feedback: answered && review?.assessed ? review.whatToImprove : undefined,
    });
    groups.set(key, group);
  });
  return [...groups.entries()].map(([key, group]) => {
    const scores = group.questions.flatMap((question) => question.score === undefined ? [] : [question.score]);
    return {
      key,
      ...group,
      score: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : undefined,
    };
  });
}

function clampScore(value: number) {
  return Math.min(100, Math.max(0, Math.round(value)));
}
