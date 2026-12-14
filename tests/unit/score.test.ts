import { describe, expect, it } from "vitest";
import { buildReport, groundJobRequirements, heatStep, scorecard, verdictFor } from "@/lib/score";
import { skillProgress, suggestedFocus } from "@/lib/progress";
import type { LlmReport } from "@/lib/types";
import { LlmReportSchema, PlanSchema } from "@/lib/types";
import { config, question, session, turn } from "./fixtures";

const llm = (scores: Record<string, number>): LlmReport => ({
  summary: "",
  strengths: [],
  improvements: [],
  competencies: [],
  nextSteps: [],
  questions: Object.entries(scores).map(([id, score]) => ({ id, score, whatWorked: "", whatToImprove: "", betterAnswer: "" })),
});

const questions = [question(1), question(2), question(3)];

describe("assessment integrity", () => {
  it("rejects repeated question ids before they can merge answers", () => {
    expect(PlanSchema.safeParse({ greeting: "Welcome", questions: [question(1), question(1)] }).success).toBe(false);
  });

  it("rejects duplicate reviews and malformed marks instead of assigning zero", () => {
    const report = llm({ q1: 80 });
    const item = report.questions[0];
    for (const reviews of [[item, item], [{ ...item, score: "bad" }], [{ ...item, score: null }]]) {
      expect(LlmReportSchema.safeParse({ ...report, questions: reviews }).success).toBe(false);
    }
  });
});

describe("buildReport", () => {
  it("averages question scores itself and ignores any model-side total", () => {
    const report = buildReport(llm({ q1: 80, q2: 60, q3: 70 }), questions, [turn(1), turn(2), turn(3)]);
    expect(report.overall).toBe(70);
    expect(report.verdict).toBe("Solid");
  });

  it("excludes questions the candidate never reached", () => {
    const report = buildReport(llm({ q1: 90, q2: 90, q3: 90 }), questions, [turn(1)]);
    expect(report.overall).toBe(90);
    expect(report.questions.map((q) => q.assessed)).toEqual([true, false, false]);
  });

  it("scores a deliberate skip as zero even if the model scored it", () => {
    const report = buildReport(llm({ q1: 80, q2: 90 }), questions.slice(0, 2), [turn(1), turn(2, { answer: "", skipped: true })]);
    expect(report.questions[1].score).toBe(0);
    expect(report.overall).toBe(40);
  });

  it("takes 5 points for a hint and never goes below zero", () => {
    const report = buildReport(llm({ q1: 80, q2: 2 }), questions.slice(0, 2), [turn(1, { hintUsed: true }), turn(2, { hintUsed: true })]);
    expect(report.questions.map((q) => q.score)).toEqual([75, 0]);
  });

  it("marks an answered question the model omitted as not assessed instead of zero", () => {
    const report = buildReport(llm({ q1: 80 }), questions.slice(0, 2), [turn(1), turn(2)]);
    expect(report.questions[1].assessed).toBe(false);
    expect(report.overall).toBe(80);
  });

  it("scores a code-only answer", () => {
    const report = buildReport(llm({ q1: 80 }), questions.slice(0, 1), [turn(1, { answer: "", code: "fn()" })]);
    expect(report.questions[0].assessed).toBe(true);
  });

  it("returns zero, not NaN, when nothing can be assessed", () => {
    expect(buildReport(llm({}), questions, []).overall).toBe(0);
  });

  it("resolves timestamp feedback from the recording and rejects invalid references", () => {
    const model = llm({ q1: 80 });
    model.questions[0].moments = [
      { turnId: "q1-1", segment: 0, note: "Grounded detail" },
      { turnId: "q1-1", segment: 1, note: "Outside the clip" },
      { turnId: "q2-2", segment: 0, note: "Wrong question" },
    ];
    const spoken = turn(1, {
      transcriptSegments: [{ start: 1.2, text: "An answer." }, { start: 12, text: "Past the end." }],
      metrics: { mode: "voice", seconds: 10, words: 2, wordsPerMinute: 12, fillers: 0, fillerWords: {}, longestPauseSec: 0, silenceRatio: 0 },
    });
    const report = buildReport(model, questions, [spoken, { ...spoken, id: "q2-2", questionId: "q2" }]);
    expect(report.questions[0].moments).toEqual([{ turnId: "q1-1", start: 1.2, note: "Grounded detail" }]);
  });
});

describe("job scorecard", () => {
  it("keeps requirements supported by the posting and shows gaps without scoring them", () => {
    const plan = groundJobRequirements({
      greeting: "Hello there.",
      jobRequirements: ["Build data pipelines", "Monitor batch jobs", "Operate hardware"],
      questions: [
        { ...question(1), jobRequirement: "build data pipelines" },
        { ...question(2), jobRequirement: "Operate hardware" },
      ],
    }, "Build data\npipelines; Monitor batch jobs.");
    expect(plan.questions.map((item) => item.jobRequirement)).toEqual(["Build data pipelines", undefined]);
    const turns = [turn(1)];
    const report = buildReport(llm({ q1: 82 }), plan.questions, turns);
    expect(scorecard(session({ plan, report, turns }), true).map(({ label, score }) => ({ label, score })))
      .toEqual([{ label: "Build data pipelines", score: 82 }, { label: "Monitor batch jobs", score: undefined }]);
  });
});

describe("skill progress", () => {
  it("uses prior scored answers, keeps levels apart, and leaves skips out of the trend", () => {
    const first = session({ turns: [turn(1)], report: buildReport(llm({ q1: 60 }), questions, [turn(1)]) });
    const latest = session({
      ...first,
      id: "s2",
      createdAt: 2,
      config: { ...config, role: "backend engineer" },
      plan: { ...first.plan, questions: questions.map((item) => ({ ...item, competency: "Problem Solving" })) },
      turns: [turn(1), turn(2, { answer: "", skipped: true })],
      report: buildReport(llm({ q1: 85 }), questions, [turn(1), turn(2, { answer: "", skipped: true })]),
    });
    const senior = session({ ...first, id: "s3", config: { ...config, seniority: "senior" } });
    const progress = skillProgress([first, latest, senior]);
    expect(progress).toHaveLength(2);
    expect(progress[0].skills[0].scores.map(({ score }) => score)).toEqual([85, 60]);
    expect(progress[1].skills[0].scores.map(({ score }) => score)).toEqual([60]);
  });
});

describe("suggested focus", () => {
  const attempt = (number: number, score: number, override = config) => session({
    id: "attempt-" + number,
    createdAt: number,
    status: "complete",
    config: override,
    turns: [turn(1)],
    report: buildReport(llm({ q1: score }), questions, [turn(1)]),
  });

  it("suggests a recurring low score in comparable completed interviews", () => {
    const relevant = [attempt(1, 50), attempt(2, 60, { ...config, role: " backend engineer " })];
    const unrelated = [attempt(3, 10, { ...config, difficulty: "easy" }),
      attempt(4, 5, { ...config, selfReview: true })];
    expect(suggestedFocus([...unrelated, ...relevant], config)).toEqual({
      label: "Problem solving", average: 55, count: 2,
    });
  });

  it("waits for a second comparable score and stops suggesting a recovered skill", () => {
    expect(suggestedFocus([attempt(1, 40)], config)).toBeUndefined();
    expect(suggestedFocus([attempt(1, 40), attempt(2, 82)], config)).toBeUndefined();
  });
});

describe("bands", () => {
  it.each([[85, 6], [84, 5], [70, 5], [69, 4], [55, 4], [54, 3], [40, 3], [39, 2], [0, 2]])("heatStep(%i) is %i", (score, step) => {
    expect(heatStep(score)).toBe(step);
  });

  it.each([[80, "Strong"], [79, "Solid"], [65, "Solid"], [64, "Developing"], [45, "Developing"], [44, "Needs work"]])("verdictFor(%i)", (score, verdict) => {
    expect(verdictFor(score)).toBe(verdict);
  });
});
