import { describe, expect, it } from "vitest";
import { ROLE_GROUPS } from "@/lib/catalog";
import { companyScenario, guidedPlan, guidedReply, guidedReport, practiceDraft, practiceScenario, SIMULATIONS } from "@/lib/practice";
import { comparableAnswers, skillProgress } from "@/lib/progress";
import { reportHtml } from "@/lib/report-export";
import { planPrompt } from "@/lib/server/prompts";
import { ConfigSchema, LlmReportSchema, PlanSchema, ReportRequestSchema } from "@/lib/types";
import { config, session, turn } from "./fixtures";

const settings = { ...config, selfReview: true, company: "Stripe", focusSkill: "Ownership" };
const plan = guidedPlan(settings, []);
function attempt(id: string, selfReview: boolean, createdAt: number) {
  const item = session({
    id, config: { ...settings, selfReview }, createdAt, plan,
    turns: [turn(1, { answer: "Private answer" }), turn(2, { answer: "", skipped: true })],
  });
  return { ...item, report: guidedReport(item, { q1: [0, 2] }) };
}

describe("practice", () => {
  it("supports long rounds with unique prompts, targeted probes and enough report capacity", () => {
    for (const questionCount of [10, 15, 20]) {
      for (const type of ["mixed", "behavioral", "technical", "system_design", "screening"]) {
        const options = ConfigSchema.parse({ ...config, type, questionCount, difficulty: "hard" });
        const long = PlanSchema.parse(guidedPlan(options, []));
        const probes = long.questions.map((q, i) => guidedReply({
          config: options, question: q.question, signals: q.signals, exchange: [turn(i + 1)],
          earlier: [], adaptNext: false, allowFollowUp: true,
        }).followUp);
        expect(new Set(probes).size).toBe(questionCount);
        expect(new Set(long.questions.map(q => q.question)).size).toBe(questionCount);
        expect(long.questions.every((q) => q.signals.length === 4)).toBe(true);
        const turns = long.questions.flatMap((q, i) => Array.from({ length: 4 }, (_, j) => turn(i + 1, {
          id: q.id + "-" + j, questionId: q.id, kind: j ? "follow_up" : "main",
        })));
        expect(ReportRequestSchema.parse({ questions: long.questions, turns, config: options }).turns).toHaveLength(questionCount * 4);
        expect(LlmReportSchema.parse({ questions: long.questions.map(({ id }) => ({ id, score: 85 })) }).questions).toHaveLength(questionCount);
      }
    }
    expect(ConfigSchema.safeParse({ ...config, questionCount: 21 }).success).toBe(false);
  });

  it("leaves room for a conversation without a follow-up after every medium question", () => {
    const options = { ...config, questionCount: 15 };
    const plan = guidedPlan(options, []);
    const probes = plan.questions.filter((q, i) => guidedReply({
      config: options, question: q.question, signals: q.signals, exchange: [turn(i + 1)],
      earlier: [], adaptNext: false, allowFollowUp: true,
    }).action === "follow_up");
    expect(probes.length).toBeGreaterThan(0);
    expect(probes.length).toBeLessThan(15);
  });
  it("asks about the actual outcome without assuming a setback in an ownership example", () => {
    const options = { ...config, questionCount: 15, role: "Data Analyst" };
    const main = guidedPlan(options, []).questions[0];
    const reply = guidedReply({
      config: options, question: main.question, signals: main.signals, earlier: [],
      exchange: [turn(1, { answer: "I built a dashboard that showed our busiest stores were running out of stock." })],
      adaptNext: false, allowFollowUp: true,
    });
    expect(reply.followUp).not.toContain("off track");
    expect(reply.followUp).toContain("dashboard");
  });

  it("uses role-specific opening questions and interviewer manner in guided rounds", () => {
    const roles = ROLE_GROUPS.flatMap((group) => [...group.roles]);
    const openings = roles.map((role) => PlanSchema.parse(guidedPlan({ ...config, role }, [])).questions[0].question);
    expect(new Set(openings).size).toBe(roles.length);
    const greets = (["friendly", "neutral", "tough"] as const).map((persona) => guidedPlan({ ...config, persona }, []).greeting);
    expect(new Set(greets).size).toBe(3);
  });

  it("asks about the actual decision and avoids parroting personal information", () => {
    const respond = (answer: string) => guidedReply({
      config, question: "How would you investigate?", signals: plan.questions[0].signals,
      exchange: [turn(1, { answer })], earlier: [], adaptNext: false, allowFollowUp: true,
    });
    const refund = respond("I would compare refunds against original invoices for alex@example.com.");
    const logs = respond("I would look at our logs for examples.");
    expect(refund.followUp).toMatch(/refund/i);
    expect(refund.followUp).not.toContain("alex");
    expect(logs.followUp).toMatch(/log/i);
    expect(respond("I don't know.").followUp).toMatch(/first|start/i);
  });

  it("keeps case context in bounds for long custom inputs", () => {
    const custom = guidedPlan({ ...config, companyContext: "detail ".repeat(70), role: "A".repeat(120) }, []);
    expect(PlanSchema.safeParse(custom).success).toBe(true);
  });
  it("uses distinct workplace scenarios for every role preset", () => {
    const roles = ROLE_GROUPS.flatMap((group) => [...group.roles]);
    const cases = roles.map((role) => practiceScenario({ ...config, role }));
    roles.forEach((role, index) => expect(guidedPlan({ ...config, role }, []).greeting).toContain(cases[index]));
    expect(new Set(cases).size).toBe(roles.length);
    expect(cases.every((scenario) => scenario.length > 20)).toBe(true);
  });
  it("changes the follow-up when two answers contain numbers but address different topics", () => {
    const follow = (i: number) => guidedReply({
      config: settings, question: plan.questions[i].question, signals: plan.questions[i].signals,
      exchange: [turn(i + 1, { answer: "We cut churn by 10 percent." })], earlier: [], adaptNext: false, allowFollowUp: true,
    }).followUp;
    expect(follow(0)).not.toBe(follow(1));
  });
  it("moves on after a supported result, and uses a fresh constraint on a tough round", () => {
    const first = turn(1, { answer: "We cut churn by 10 percent because we fixed the signup flow." });
    const request = {
      config, question: "How would you investigate?", signals: plan.questions[0].signals,
      exchange: [first], earlier: [], adaptNext: false, allowFollowUp: true,
    };
    expect(guidedReply(request).action).toBe("next");
    const tough = { ...request, config: { ...config, difficulty: "hard", persona: "tough" } } as const;
    const firstReply = guidedReply(tough);
    expect(firstReply.action).toBe("follow_up");
    const again = { ...tough, exchange: [first, turn(1, { kind: "follow_up", prompt: firstReply.followUp })] };
    const next = guidedReply(again);
    expect(next.action).toBe("follow_up");
    expect(next.followUp).not.toBe(firstReply.followUp);
    expect(guidedReply({ ...again, allowFollowUp: false }).action).toBe("next");
    expect(guidedReply({ ...request, config: { ...config, difficulty: "easy" } }).action).toBe("next");
  });

  it("offers different exercises in the same drill and rotates recent questions", () => {
    expect(PlanSchema.parse(plan).questions).toHaveLength(3);
    expect(plan.greeting).toContain("Merchants");
    expect(plan.questions.every((q) => q.competency === "Ownership")).toBe(true);
    const prior = plan.questions.map((item) => item.question);
    expect(guidedPlan(settings, prior).questions.every((q) => !prior.includes(q.question))).toBe(true);
    expect(guidedPlan({ ...settings, questionCount: 8 }, []).questions).toHaveLength(8);
  });

  it("uses company and custom context as illustrative practice with a focused competency", () => {
    for (const preset of SIMULATIONS) {
      expect(companyScenario(preset.name.toLowerCase())).toBe(preset.scenario);
      expect(planPrompt({ ...config, company: preset.name }).user).toContain(preset.scenario);
    }
    const prompt = planPrompt({ ...settings, companyContext: "Custom scenario" }).user;
    expect(prompt).toContain("Custom scenario");
    expect(prompt).not.toContain("Merchants");
    expect(prompt).toContain("Never claim access");
    expect(prompt).toContain('<data name="focus_skill">\nOwnership');
  });

  it("retains context but does not opt a new interview into movement tracking", () => {
    const previous = session({ config: { ...config, company: "Acme", companyContext: "Example" }, deviceMode: "typed", practiceActivity: {} });
    expect(practiceDraft(previous, "Negotiation")).toMatchObject({
      company: "Acme", companyContext: "Example", trackActivity: false, questionCount: 3,
      deviceMode: "typed", focusSkill: "Negotiation", difficulty: config.difficulty,
    });
  });

  it("separates self-assessments and AI scores, ignores skips and keeps follow-ups", () => {
    const first = attempt("first", true, 1);
    const last = attempt("last", true, 3);
    last.turns.push(turn(1, { id: "follow", kind: "follow_up", answer: "More detail" }));
    const sessions = [first, last, attempt("ai", false, 2)];
    const groups = skillProgress(sessions);
    expect(groups).toHaveLength(2);
    const skill = groups[0].skills[0];
    const items = comparableAnswers(sessions, skill);
    expect(items.map((item) => item.sessionId)).toEqual(["last", "first"]);
    expect(items[0].turns).toHaveLength(2);
    expect(skill.scores[0].score).toBe(50);
    expect(last.report.overall).toBe(25);
  });

  it("escapes user and model text and omits private data from the portable report", () => {
    const item = attempt("report", true, 1);
    item.config = { ...item.config, role: "<script>alert(1)</script>", jobDescription: "private job posting" };
    item.report.summary = '<img src="https://example.com/x">';
    item.report.questions[0].whatWorked = "<strong>Quoted</strong>";
    const html = reportHtml(item);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;strong&gt;Quoted");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script|<img|private job posting|Private answer/);
    expect(html).toContain("25/100");
  });
});
