import { z } from "zod";
import { labelKey } from "./score";
import { ConfigSchema, type Session, type Course } from "./types";

const score = z.number().min(0).max(100);
const base = z.object({ id: z.string().min(1).max(80), date: z.number().int().nonnegative() });
const interview = base.extend({
  kind: z.literal("interview"),
  config: ConfigSchema.pick({ role: true, seniority: true, type: true, placement: true, difficulty: true, selfReview: true }),
  project:z.boolean().optional(),defence:z.boolean().optional(), strict:z.boolean().optional(), minutes:z.number().int().min(0).max(240).optional(),
  panel:z.enum(["hr","manager","discussion"]).optional(),topics:z.array(z.string().max(60)).max(13).optional(),
  mix:z.string().regex(/^[\d,-]{1,80}$/).optional(),
  coverage:z.object({total:z.number().int().positive().max(20), assessed:z.number().int().min(0).max(20),
    answered:z.number().int().min(0).max(20)}).optional(),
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
  const mix = session.practiceSetup?.custom;
  const answered = new Set(session.turns.flatMap(t=>!t.skipped && (t.answer || t.code) ? [t.questionId] : []));
  // Readiness includes deliberate skips. The side-by-side transcript view
  // still compares only questions that actually have an answer.
  const skills = new Map<string,{label:string; values:number[]}>();
  for (const q of session.plan.questions) {
    const mark = session.report.questions.find(item => item.id === q.id);
    if (!mark?.assessed) continue;
    const key = labelKey(q.competency);
    const group = skills.get(key) ?? {label:q.competency.slice(0,100),values:[]};
    group.values.push(mark.score);
    skills.set(key,group);
  }
  return {
    kind: "interview", id: session.id, date: session.createdAt, overall: session.report.overall,
    project:session.projectBrief?true:undefined,defence:session.defence,strict:session.strict,minutes:session.timeLimitMinutes || undefined,
    panel:session.practiceSetup?.panel,
    topics:mix?session.plan.questions.filter(q=>q.answerFormat!=="code").map(q=>q.competency):undefined,
    mix:mix ? [mix.javascript,mix.sql,...mix.topics].join(",") : undefined,
    coverage:{total:session.plan.questions.length,assessed:session.report.questions.filter(q=>q.assessed).length,answered:answered.size},
    config: { role, seniority, type, difficulty, selfReview: Boolean(selfReview), placement: session.config.placement },
    skills: [...skills.values()].map(({label,values}) => ({
      label, score:Math.round(values.reduce((sum,n) => sum+n,0)/values.length),
    })),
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
