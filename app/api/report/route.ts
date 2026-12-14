import { completeJson } from "@/lib/server/llm";
import { reportPrompt } from "@/lib/server/prompts";
import { aiRoute } from "@/lib/server/route";
import { buildReport } from "@/lib/score";
import { LlmReportSchema, ReportRequestSchema } from "@/lib/types";

export const maxDuration = 120;

export const POST = aiRoute(async (request, { apiKey }) => {
  const body = ReportRequestSchema.parse(await request.json());
  const answered = body.turns.filter((turn) => turn.kind === "main" && !turn.skipped && (turn.answer || turn.code));
  const llm = await completeJson({
    task: "report",
    tier: "deep",
    ...reportPrompt(body),
    schema: LlmReportSchema.refine((value) => answered.every((turn) =>
      value.questions.some((review) => review.id === turn.questionId),
    )),
    maxTokens: Math.max(5500, body.questions.length * 520),
    apiKey,
  });
  return buildReport(llm, body.questions, body.turns);
});
