import { expect, it } from "vitest";
import { PlanSchema } from "@/lib/types";
import { placementPlan } from "@/lib/placement";
import { taskForQuestion } from "@/lib/lab";
import { practiceWeek, readiness } from "@/lib/readiness";
import type { InterviewSummary } from "@/lib/summaries";

it("rotates coding sets and keeps fifteen unique questions in every placement round", () => {
  const plans = [0, 1, 2, 3].map((i) => PlanSchema.parse(placementPlan("Hotseat", i)));
  for (const { questions } of plans) {
    expect(questions).toHaveLength(15);
    expect(taskForQuestion(questions[0].id)?.language).toBe("javascript");
    expect(taskForQuestion(questions[1].id)?.language).toBe("sql");
    expect(questions[2].question).toContain("Hotseat");
    expect(questions.filter((q) => q.answerFormat === "code")).toHaveLength(2);
    expect(questions.every((q) => q.signals.length === 4)).toBe(true);
  }
  expect(new Set(plans.map((p) => p.questions[0].id)).size).toBe(4);
  expect(plans[3].questions[1].id).not.toEqual(plans[0].questions[1].id);
});

function row(n: number, overall: number): InterviewSummary {
  return { id: String(n), date: n, kind: "interview", overall, skills: [{ label: "SQL", score: overall }],
    config: { role: "Engineer", difficulty: "medium", seniority: "student", type: "mixed", selfReview: true, placement: true } };
}

it("deduplicates scores, averages the recent five and separates formats and reviewers", () => {
  const items = Array.from({ length: 6 }, (_, i) => row(i, 10 * i));
  const base = row(0, 80);
  const groups = readiness([], [...items, items[5], { ...base, id: "guided", config: { ...base.config, placement: false } },
    { ...base, id: "ai", config: { ...base.config, placement: false, selfReview: false } }]);
  expect(groups).toHaveLength(3);
  expect(groups[0]).toMatchObject({ count: 6, latest: 50, change: 10, average: 30, skills: [{ label: "SQL", attempts: 5, average: 30 }] });
  expect(practiceWeek(groups[0].skills)).toHaveLength(7);
  expect(practiceWeek([])).toEqual([]);
});
