import { difficultyOf } from "./catalog";
import { advanced, exceedsLevel, questionKey, tooBasic } from "./difficulty";
import { clarificationOptions, practiceScenario } from "./practice";
import { closingReply, conversationTurn, introduction, openingCallback, QUESTION_LIMIT, wantsToFinish } from "./conversation";
import { LIMITS } from "./types";
import type { AnswerMetrics, PlannedQuestion, PracticeActivity, Session, TranscriptSegment, Turn, TurnReply, TurnRequest } from "./types";

export type Phase =
  | "ready" // waiting for the candidate to start
  | "asking" // the interviewer is speaking
  | "answering" // the candidate is recording or typing
  | "reviewing" // the candidate checks the transcript before sending
  | "thinking" // waiting for the interviewer's reply
  | "finished";

const EARLIER_TURNS = 8;
const SKIP_REPLY: TurnReply = {
  acknowledgement: "That's fine, let's move on.",
  action: "next",
  followUp: "",
  nextQuestion: "",
  nextHint: "",
  nextSignals: [],
};

export type RoomState = {
  session: Session;
  phase: Phase;
  questionIndex: number;
  // What the interviewer is saying now. Differs from the turn prompt when an acknowledgement leads in.
  spoken: string;
  draft: string;
  draftCode: string;
  draftMetrics?: AnswerMetrics;
  draftSegments?: TranscriptSegment[];
  hintShown: boolean;
  error?: string;
};

export type RoomAction =
  | { type: "begin"; full?: boolean }
  | { type: "spoken" }
  | { type: "practice_activity"; cue: keyof PracticeActivity }
  | { type: "answer_stopped"; text: string; metrics?: AnswerMetrics; segments?: TranscriptSegment[] }
  | { type: "start_answer" }
  | { type: "edit_draft"; text: string }
  | { type: "edit_code"; code: string }
  | { type: "show_hint" }
  | { type: "clarify"; ask: string; answer: string }
  | { type: "submit"; metrics?: AnswerMetrics }
  | { type: "skip" }
  | { type: "reply"; reply: TurnReply }
  | { type: "end" }
  | { type: "timeout" }
  | { type: "retry" }
  | { type: "fail"; message: string };

function isResolved(turn: Turn) {
  return Boolean(turn.answer || turn.code || turn.skipped);
}

export function initialState(session: Session): RoomState {
  const scored = session.turns.at(-1);
  const last = session.conversation?.pending ?? scored;
  // A reload mid-interview returns to the unanswered turn instead of losing the session.
  const questionIndex = scored
    ? Math.max(0, session.plan.questions.findIndex((q) => q.id === scored.questionId))
    : 0;
  const base = { session, questionIndex, draft: "", draftCode: "", hintShown: false };

  if (session.status !== "in_progress") return { ...base, phase: "finished", spoken: "" };
  if (!last) return { ...base, phase: "ready", spoken: session.plan.greeting };
  if (!isResolved(last)) {
    const saved = session.answerDraft;
    const draft = saved?.turnId === last.id ? { draft: saved.text, draftCode: saved.code } : {};
    return { ...base, ...draft, phase: "ready", spoken: last.prompt };
  }
  return { ...base, phase: "thinking", spoken: "" };
}

export function currentQuestion(state: RoomState): PlannedQuestion {
  return state.session.plan.questions[state.questionIndex];
}

export function currentTurn(state: RoomState): Turn | undefined {
  return state.session.conversation?.pending ?? state.session.turns.at(-1);
}

// Only a standalone request interrupts a turn. A longer answer can contain the same phrase.
export function candidateRequest(state: RoomState) {
  if (state.draftCode.trim() || !currentTurn(state) || state.draft.length > 100) return;
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const text = clean(state.draft).replace(/^(?:maya |please )+/g, "").replace(/ please$/, "");
  if (/^(?:(?:can|could|would) you )?(?:repeat(?: the question| that| it| the last question)?|say (?:that|it|the question) again)(?: again)?$/.test(text)) {
    return { ask: "Could you repeat the question?", answer: "" };
  }
  if (state.session.conversation?.pending || state.session.strict) return;
  const options = clarificationOptions(state.session.config, currentQuestion(state).answerFormat === "code");
  if (/^(?:(?:can|could|would) you )?(?:give me (?:some |more )?context|clarify (?:the question|that))$/.test(text)) return options[0];
  return options.find(({ ask }) => clean(ask) === text);
}

export function followUpsUsed(session: Session, questionId: string) {
  return session.turns.filter((t) => t.questionId === questionId && t.kind === "follow_up").length;
}

export function canFollowUp(session: Session, questionId: string) {
  return followUpsUsed(session, questionId) < difficultyOf(session.config.difficulty).maxFollowUps;
}

export function buildTurnRequest(state: RoomState): TurnRequest {
  const { session, questionIndex } = state;
  const question = session.plan.questions[questionIndex];
  const next = session.plan.questions[questionIndex + 1];
  return {
    config: session.config,
    question: question.question,
    signals: question.signals,
    exchange: session.turns.filter((t) => t.questionId === question.id).map((turn) => {
      const exchange = { ...turn };
      delete exchange.transcriptSegments;
      return exchange;
    }),
    nextQuestion: next?.question,
    adaptNext: next?.answerFormat === "spoken",
    earlier: session.turns
      .filter((t) => t.questionId !== question.id && (t.answer || t.code))
      .slice(-EARLIER_TURNS)
      .map((t) => ({
        question: t.prompt,
        answer: t.answer.slice(0, LIMITS.priorAnswerChars),
        ...(t.code ? { code: t.code.slice(0, LIMITS.priorAnswerChars) } : {}),
      })),
    allowFollowUp: canFollowUp(session, question.id),
  };
}

function makeTurn(session: Session, question: PlannedQuestion, kind: Turn["kind"], prompt: string): Turn {
  return {
    id: `${question.id}-${session.turns.length + 1}`,
    questionId: question.id,
    kind,
    prompt,
    answer: "",
    skipped: false,
    hintUsed: false,
  };
}

function patchLastTurn(session: Session, patch: Partial<Turn>): Session {
  const turns = session.turns.slice();
  turns[turns.length - 1] = { ...turns[turns.length - 1], ...patch };
  return { ...session, turns, updatedAt: Date.now() };
}

// Model text often has no closing punctuation, which runs the voice and subtitles into the next sentence.
export function joinSpoken(parts: string[]) {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, i, all) => (i < all.length - 1 && !/[.!?]$/.test(part) ? `${part}.` : part))
    .join(" ");
}

function clearDraft() {
  return { draft: "", draftCode: "", draftMetrics: undefined, draftSegments: undefined, hintShown: false };
}

function storeDraft(state: RoomState): RoomState {
  const turn = currentTurn(state);
  if (!turn || isResolved(turn)) return state;
  const answerDraft = state.draft || state.draftCode
    ? { turnId: turn.id, text: state.draft, code: state.draftCode }
    : undefined;
  return { ...state, session: { ...state.session, answerDraft } };
}

function completeConversationTurn(state: RoomState, turn?: Turn): RoomState {
  const { session } = state;
  const conversation = session.conversation;
  const pending = conversation?.pending;
  if (!conversation || !pending) return state;
  const base = { ...state, ...clearDraft(), error: undefined };
  const updated = { ...session, updatedAt: Date.now(), answerDraft: undefined };
  if (pending.questionId === "intro") {
    return reduce({
      ...base, phase: "ready",
      session: { ...updated, conversation: { ...conversation, pending: undefined, intro: turn } },
    }, { type: "begin" });
  }
  if (!turn || wantsToFinish(turn.answer)) {
    return { ...base, phase: "finished", spoken: "Thanks for your time today. That concludes our interview.",
      session: { ...updated, status: "awaiting_report", conversation: { ...conversation, pending: undefined } } };
  }
  if (conversation.questions.length >= QUESTION_LIMIT) return state;
  const reply = closingReply(session.config, turn.answer);
  const questions = [...conversation.questions, { turn, reply }];
  const prompt = joinSpoken([reply, questions.length < QUESTION_LIMIT ? "What else would you like to know?" : "Thank you for your time today."]);
  return { ...base, phase: "asking", spoken: prompt, session: { ...updated,
    conversation: { ...conversation, questions, pending: conversationTurn("candidate", prompt, questions.length) },
  } };
}

export function reduce(state: RoomState, action: RoomAction): RoomState {
  const { session } = state;

  if (session.strict && (action.type === "show_hint" || action.type === "clarify")) return state;
  if (session.timeLimitMinutes && session.config.placement) {
    if (state.phase === "finished") return state;
    const expired = action.type === "timeout" || !!(session.deadline && Date.now() >= session.deadline);
    if (expired || (action.type === "end" && session.deadline)) {
      const turns = session.plan.questions.map(q => {
        const turn = session.turns.find(t => t.questionId === q.id) ?? makeTurn(session,q,"main",q.question);
        if (isResolved(turn)) return turn;
        const current = currentTurn(state)?.id === turn.id;
        const answer = current ? state.draft.trim() : "";
        const code = current ? state.draftCode.trim() || undefined : undefined;
        return {...turn, answer, code, skipped:!answer && !code};
      });
      return {...state,...clearDraft(),phase:"finished",spoken:"",error:undefined,
        session:{...session,turns,timedOut:expired,status:"awaiting_report",updatedAt:Date.now(),answerDraft:undefined}};
    }
    if (action.type === "begin" && !session.deadline && state.phase === "ready") {
      return reduce({...state,session:{...session,deadline:Date.now()+session.timeLimitMinutes*60000}},action);
    }
  }
  switch (action.type) {
    case "timeout": return state;
    case "begin": {
      if (state.phase !== "ready") return state;
      if (session.conversation?.pending) {
        return { ...state, phase: "asking", spoken: session.conversation.pending.prompt };
      }
      if (action.full && !session.turns.length && !session.conversation) {
        const pending = conversationTurn("intro", introduction(session.config));
        const welcome = session.config.selfReview
          ? "Hi, I’m Maya. Thanks for joining me to discuss the " + session.config.role + " role."
          : session.plan.greeting;
        return { ...state, phase: "asking", spoken: joinSpoken([welcome, pending.prompt]),
          session: { ...session, updatedAt: Date.now(), conversation: { pending, questions: [] } } };
      }
      const question = session.plan.questions[state.questionIndex];
      // Resuming: the unanswered turn already exists, so only re-read it aloud.
      const last = session.turns.at(-1);
      if (last && !isResolved(last)) {
        return { ...state, phase: "asking", spoken: last.prompt, hintShown: session.turns.some((t) => t.questionId === last.questionId && t.hintUsed), error: undefined };
      }
      // Keep the planned text stable for repeat detection. Only the spoken turn needs the callback.
      const intro = session.conversation?.intro;
      const callback = intro && !session.turns.length && session.config.selfReview && session.config.questionCount >= 10 && !session.config.focusSkill
        ? openingCallback(intro.answer) : undefined;
      const turn = makeTurn(session, question, "main", callback ? callback + " " + question.question : question.question);
      let opening = session.plan.greeting;
      if (session.conversation) {
        opening = session.config.selfReview && session.config.questionCount < 10
          ? "Let’s work through a situation. " + practiceScenario(session.config)
          : session.conversation.intro ? "Thanks for that background." : "Let’s get started.";
      }
      return {
        ...state,
        phase: "asking",
        spoken: joinSpoken([opening, turn.prompt]),
        session: { ...session, turns: [...session.turns, turn], updatedAt: Date.now() },
        error: undefined,
      };
    }

    case "spoken":
      return state.phase === "asking" ? { ...state, phase: "answering" } : state;

    case "practice_activity": {
      const activity = session.practiceActivity;
      if (!activity || state.phase === "ready" || state.phase === "finished") return state;
      const { cue } = action;
      if (cue === "cameraChecked" && activity.cameraChecked) return state;
      const practiceActivity = cue === "cameraChecked"
        ? { ...activity, cameraChecked: true }
        : { ...activity, [cue]: (activity[cue] ?? 0) + 1 };
      return { ...state, session: { ...session, practiceActivity } };
    }

    case "start_answer":
      return storeDraft({ ...state, phase: "answering", draft: "", draftMetrics: undefined, draftSegments: undefined, error: undefined });

    case "answer_stopped":
      return storeDraft({ ...state, phase: "reviewing", draft: action.text, draftMetrics: action.metrics, draftSegments: action.segments });

    case "edit_draft":
      return storeDraft({ ...state, draft: action.text, error: undefined });

    case "edit_code":
      return storeDraft({ ...state, draftCode: action.code, error: undefined });

    case "clarify": {
      const turn = currentTurn(state);
      if (!turn || (state.phase !== "answering" && state.phase !== "reviewing")) return state;
      const earlier = (session.clarifications ?? []).filter((c) => c.turnId !== turn.id || c.ask !== action.ask);
      return { ...state, session: { ...session, updatedAt: Date.now(),
        clarifications: [...earlier, { turnId: turn.id, ask: action.ask, answer: action.answer }],
      } };
    }

    case "show_hint":
      if (session.conversation?.pending) return state;
      return {
        ...state,
        hintShown: true,
        session: patchLastTurn(session, { hintUsed: true }),
      };

    case "submit": {
      const answer = state.draft.trim();
      const request = candidateRequest(state);
      if (request && (state.phase === "answering" || state.phase === "reviewing")) {
        const clarified = request.answer ? reduce(state, { type: "clarify", ...request }) : state;
        const prompt = currentTurn(state)!.prompt;
        return {
          ...clarified, ...clearDraft(), phase: "asking", hintShown: state.hintShown, error: undefined,
          spoken: joinSpoken([request.answer, prompt]),
          session: { ...clarified.session, answerDraft: undefined },
        };
      }
      if (!answer && !state.draftCode.trim()) {
        if (session.conversation?.pending) {
          return { ...state, error: session.conversation.pending.questionId === "intro"
            ? "Introduce yourself or skip the introduction." : "Ask a question or finish the interview." };
        }
        return { ...state, error: "There is no answer to send yet. Record or type one, or skip the question." };
      }
      if (session.conversation?.pending) {
        return completeConversationTurn(state, { ...session.conversation.pending, answer, metrics: action.metrics ?? state.draftMetrics });
      }
      return {
        ...state,
        phase: "thinking",
        session: patchLastTurn({ ...session, answerDraft: undefined }, {
          answer,
          code: state.draftCode.trim() || undefined,
          metrics: action.metrics ?? state.draftMetrics,
          transcriptSegments: state.draftSegments?.filter((segment) => answer.includes(segment.text)),
        }),
        error: undefined,
      };
    }

    // A skip has no answer to react to, so it moves on without asking the model to respond to nothing.
    case "skip":
      if (session.conversation?.pending) return completeConversationTurn(state);
      return applyReply({ ...state, session: patchLastTurn({ ...session, answerDraft: undefined }, { skipped: true }) }, SKIP_REPLY);

    case "reply":
      return applyReply(state, action.reply);

    case "end":
      return {
        ...state,
        ...clearDraft(),
        phase: "finished",
        spoken: "",
        session: {
          ...session,
          status: "awaiting_report",
          turns: session.turns.filter(isResolved),
          conversation: session.conversation && { ...session.conversation, pending: undefined },
          answerDraft: undefined,
          updatedAt: Date.now(),
        },
        error: undefined,
      };

    case "retry":
      return { ...state, error: undefined };

    case "fail":
      return { ...state, error: action.message };
  }
}

function applyReply(state: RoomState, reply: TurnReply): RoomState {
  const { session, questionIndex } = state;
  const question = session.plan.questions[questionIndex];
  const followUp = reply.followUp.trim();

  // The client holds the follow-up cap, so a model that ignores the instruction cannot run the interview long.
  const reserved = new Set([
    ...session.turns.map(item => questionKey(item.prompt)),
    ...session.plan.questions.map(item => questionKey(item.question)),
  ]);
  const fresh = followUp && !reserved.has(questionKey(followUp)) && !exceedsLevel(session.config, followUp);
  if (reply.action === "follow_up" && fresh && canFollowUp(session, question.id)) {
    const turn = makeTurn(session, question, "follow_up", followUp);
    return {
      ...state,
      ...clearDraft(),
      hintShown: state.hintShown,
      phase: "asking",
      spoken: joinSpoken([reply.acknowledgement, followUp]),
      session: { ...session, turns: [...session.turns, turn], updatedAt: Date.now() },
      error: undefined,
    };
  }

  const next = session.plan.questions[questionIndex + 1];
  if (!next) {
    if (session.conversation) {
      const pending = conversationTurn("candidate", "Before we wrap up, what questions do you have for me about the role or the team?");
      return { ...state, ...clearDraft(), phase: "asking", spoken: pending.prompt, error: undefined,
        session: { ...session, updatedAt: Date.now(), conversation: { ...session.conversation, pending } } };
    }
    return {
      ...state,
      ...clearDraft(),
      phase: "finished",
      spoken: session.config.selfReview
        ? "Thanks for your time. That concludes our interview. Let’s review your answers."
        : "Thanks for walking me through your experience. That concludes our interview. Your feedback will be ready shortly.",
      session: { ...session, status: "awaiting_report", updatedAt: Date.now() },
      error: undefined,
    };
  }

  const duplicate = reserved.has(questionKey(reply.nextQuestion));
  const wrongLevel = advanced(session.config) ? tooBasic(reply.nextQuestion) : exceedsLevel(session.config, reply.nextQuestion);
  const asked = duplicate || wrongLevel ? next : adaptQuestion(next, reply);
  const questions = session.plan.questions.map((q) => (q.id === asked.id ? asked : q));
  const startCase = session.config.selfReview && session.config.questionCount >= 10 && asked.id === "q1";
  const prompt = startCase ? joinSpoken(["Let’s try a situation you might face in this role.", practiceScenario(session.config), asked.question]) : asked.question;
  const turn = makeTurn(session, asked, "main", prompt);
  return {
    ...state,
    ...clearDraft(),
    phase: "asking",
    questionIndex: questionIndex + 1,
    spoken: joinSpoken([startCase ? "" : reply.acknowledgement, prompt]),
    session: {
      ...session,
      plan: { ...session.plan, questions },
      turns: [...session.turns, turn],
      updatedAt: Date.now(),
    },
    error: undefined,
  };
}

function adaptQuestion(planned: PlannedQuestion, reply: TurnReply): PlannedQuestion {
  const question = reply.nextQuestion.trim();
  if (planned.answerFormat !== "spoken" || question.length < 5) return planned;
  return {
    ...planned,
    question,
    hint: reply.nextHint.trim() || planned.hint,
    signals: reply.nextSignals.length ? reply.nextSignals : planned.signals,
  };
}
