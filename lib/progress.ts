import { labelKey, scorecard } from "./score";
import type { InterviewConfig, Session } from "./types";

type SkillScore = {
  sessionId: string;
  date: number;
  score: number;
  practice?: string;
};

export type SkillProgress = {
  key: string;
  label: string;
  scores: SkillScore[];
};

export function comparableAnswers(sessions: Session[], skill: SkillProgress) {
  const byId = new Map(sessions.map((session) => [session.id, session]));
  return skill.scores.flatMap(({ sessionId }) => {
    const session = byId.get(sessionId);
    if (!session?.report) return [];
    return session.plan.questions.flatMap((question, index) => {
      if (labelKey(question.competency) !== skill.key) return [];
      const review = session.report?.questions.find((item) => item.id === question.id);
      const turns = session.turns.filter((turn) => turn.questionId === question.id && !turn.skipped && (turn.answer || turn.code));
      if (!review?.assessed || !turns.length) return [];
      return [{ key: `${sessionId}/${question.id}`, sessionId, date: session.createdAt, company: session.config.company,
        number: index + 1, question, review, turns }];
    });
  });
}

type SkillGroup = {
  key: string;
  config: InterviewConfig;
  skills: Map<string, SkillProgress>;
};

export function skillProgress(sessions: Session[]) {
  const groups = new Map<string, SkillGroup>();
  const newestFirst = [...sessions].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  for (const session of newestFirst) {
    if (!session.report) continue;
    const { config } = session;
    const rows = scorecard(session).filter((row) => row.score !== undefined);
    if (!rows.length) continue;
    const key = JSON.stringify([labelKey(config.role), config.seniority, config.difficulty, Boolean(config.selfReview)]);
    const group: SkillGroup = groups.get(key) ?? { key, config, skills: new Map() };
    for (const row of rows) {
      if (row.score === undefined) continue;
      const skill: SkillProgress = group.skills.get(row.key) ?? { key: row.key, label: row.label, scores: [] };
      const practice = row.questions
        .filter((question) => question.score !== undefined && question.feedback)
        .sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity))[0]?.feedback;
      skill.scores.push({ sessionId: session.id, date: session.createdAt, score: row.score, practice });
      group.skills.set(row.key, skill);
    }
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    skills: [...group.skills.values()].sort((a, b) => a.scores[0].score - b.scores[0].score || a.label.localeCompare(b.label)),
  }));
}
