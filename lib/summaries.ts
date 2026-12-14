import { z } from "zod";
import { scorecard } from "./score";
import { ConfigSchema, type Session, type Course } from "./types";

const score = z.number().min(0).max(100);
const base = z.object({ id: z.string().min(1).max(80), date: z.number().int().nonnegative() });
const interview = base.extend({
  kind: z.literal("interview"),
  config: ConfigSchema.pick({ role: true, seniority: true, type: true, placement: true, difficulty: true, selfReview: true }),
  overall: score, skills: z.array(z.object({ label: z.string().max(100), score })).max(20),
});
const course = base.extend({
  kind: z.literal("course"), title: z.string().max(120),
  ready: z.number().int().nonnegative(), total: z.number().int().nonnegative(),
});
export const summariesSchema = z.array(z.discriminatedUnion("kind", [interview, course])).max(80);
export type Summary = z.infer<typeof summariesSchema>[number];
export type InterviewSummary = z.infer<typeof interview>;

// Use an explicit allowlist. A full session contains the profile, company,
// questions, answers, code, notes and conversation, none of which belong here.
export function interviewSummary(session: Session): InterviewSummary | undefined {
  if (session.status !== "complete" || !session.report) return;
  const { role, seniority, type, difficulty, selfReview } = session.config;
  return {
    kind: "interview", id: session.id, date: session.createdAt, overall: session.report.overall,
    config: { role, seniority, type, difficulty, selfReview: Boolean(selfReview), placement: session.config.placement },
    skills: scorecard(session).flatMap(({ label, score }) =>
      score === undefined ? [] : [{ label: label.slice(0, 100), score }]),
  };
}

export function courseSummary(course: Course): Summary {
  return {
    kind: "course", id: course.id, date: course.updatedAt, title: course.title,
    ready: course.skills.filter(({ id }) => {
      const state = course.progress[id];
      return state && state.level > 0 && !state.weak;
    }).length,
    total: course.skills.length,
  };
}

export function recentSummaries(rows: Summary[]) {
  const unique = new Map<string, Summary>();
  for (const row of rows) {
    const old = unique.get(row.id);
    if (!old || old.date <= row.date) unique.set(row.id, row);
  }
  let interviews = 0;
  let courses = 0;
  return [...unique.values()].sort((a, b) => b.date - a.date)
    .filter((row) => row.kind === "course" ? ++courses <= 20 : ++interviews <= 60);
}
