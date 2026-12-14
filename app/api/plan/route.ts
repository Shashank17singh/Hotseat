import { completeJson } from "@/lib/server/llm";
import { planPrompt } from "@/lib/server/prompts";
import { aiRoute } from "@/lib/server/route";
import { calibrateQuestion, questionKey } from "@/lib/difficulty";
import { groundJobRequirements, labelKey } from "@/lib/score";
import { PlanRequestSchema, PlanSchema } from "@/lib/types";

export const maxDuration = 60;

export const POST = aiRoute(async (request, { apiKey }) => {
  const { config, profile, avoid, focus, knownSkills } = PlanRequestSchema.parse(await request.json());
  const plan = await completeJson({
    task: "plan",
    tier: "deep",
    ...planPrompt(config, profile, avoid, focus, knownSkills),
    schema: PlanSchema.refine((value) => value.questions.length === config.questionCount &&
      value.questions.every((q) => !config.focusSkill || labelKey(q.competency) === labelKey(config.focusSkill))),
    maxTokens: Math.max(4000, config.questionCount * 400),
    // Higher than the model default, so two interviews for the same role do not read alike.
    temperature: 0.9,
    apiKey,
  });
  const allowed = new Set(focus.map((skill) => skill.id));
  const recent = new Set(avoid.map(questionKey));
  const used = new Set<string>();
  const questions = plan.questions
    .slice(0, config.questionCount)
    .map((question, index) => {
      const calibrated = calibrateQuestion(config, question, index, used, recent);
      used.add(questionKey(calibrated.question));
      return { ...calibrated, skillId: question.skillId && allowed.has(question.skillId) ? question.skillId : undefined };
    });
  return groundJobRequirements({ ...plan, questions }, config.jobDescription);
});
