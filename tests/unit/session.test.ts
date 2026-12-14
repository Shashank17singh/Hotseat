import { describe, expect, it } from "vitest";
import { buildTurnRequest, canFollowUp, currentTurn, initialState, joinSpoken, reduce } from "@/lib/session";
import type { RoomState } from "@/lib/session";
import { config, session } from "./fixtures";
import { guidedPlan } from "@/lib/practice";

const reply = { nextQuestion: "", nextHint: "", nextSignals: [] };
const next = { ...reply, acknowledgement: "Thanks.", action: "next", followUp: "" } as const;
const follow = { ...reply, acknowledgement: "Thanks.", action: "follow_up", followUp: "Why that approach?" } as const;

function answer(state: RoomState, text = "My answer") {
  const stopped = reduce(state, { type: "answer_stopped", text });
  return reduce(stopped, { type: "submit" });
}

const begun = () => reduce(initialState(session()), { type: "begin" });

it("keeps timestamps only for transcript text preserved in the submitted answer", () => {
  const stopped = reduce(begun(), {
    type: "answer_stopped",
    text: "An answer. Private detail.",
    segments: [{ start: 0, text: "An answer." }, { start: 1, text: "Private detail." }],
  });
  const edited = reduce(stopped, { type: "edit_draft", text: "An answer." });
  const submitted = reduce(edited, { type: "submit" });
  expect(submitted.session.turns[0].transcriptSegments).toEqual([{ start: 0, text: "An answer." }]);
  expect(buildTurnRequest(submitted).exchange[0]).not.toHaveProperty("transcriptSegments");
});

describe("joinSpoken", () => {
  it("closes a sentence the model left open", () => {
    expect(joinSpoken(["Hi, I'm Alex", "Tell me about a project."])).toBe("Hi, I'm Alex. Tell me about a project.");
  });

  it("leaves finished sentences and the last part alone", () => {
    expect(joinSpoken(["Thanks!", "Why that approach"])).toBe("Thanks! Why that approach");
  });

  it("drops empty parts", () => {
    expect(joinSpoken(["", "  ", "Next question?"])).toBe("Next question?");
  });
});

describe("interview flow", () => {
  it("keeps the hard opening task after a personalised introduction", () => {
    const options = { ...config, difficulty: "hard", questionCount: 15, selfReview: true } as const;
    const plan = guidedPlan(options, []);
    const first = answer(reduce(initialState(session({ config: options, plan })), { type: "begin", full: true }), "I built dashboards for SecretCompany.");
    expect(first.spoken).toContain("dashboard");
    expect(first.spoken).toContain(plan.questions[0].question);
    expect(first.spoken).not.toContain("SecretCompany");
  });

  it("rejects a definition in place of a difficult planned decision, including its replacement rubric", () => {
    const options = { ...config, difficulty: "bar_raiser" } as const;
    const plan = guidedPlan(options, []);
    const current = answer(reduce(initialState(session({ config: options, plan })), { type: "begin" }));
    const state = reduce(current, { type: "reply", reply: { ...next, nextQuestion: "What is caching?", nextSignals: ["Definition"] } });
    expect(state.session.plan.questions[1]).toEqual(plan.questions[1]);
    expect(currentTurn(state)?.prompt).toBe(plan.questions[1].question);
  });

  it("uses a safe topic from the introduction to open an extended case without repeating personal details", () => {
    const options = { ...config, role: "Data Analyst", questionCount: 15, selfReview: true };
    const start = reduce(initialState(session({ config: options, plan: guidedPlan(options, []) })), { type: "begin", full: true });
    const first = answer(start, "I built dashboards for a client called SecretCompany.");
    expect(currentTurn(first)?.prompt).toContain("dashboard");
    expect(first.spoken).not.toContain("SecretCompany");
    expect(first.spoken).not.toContain("monthly revenue");
    let state = first;
    for (let i = 0; i < 3; i++) state = reduce(answer(state), { type: "reply", reply: next });
    expect(currentTurn(state)?.prompt).toContain("monthly revenue");
    expect(reduce(initialState(state.session), { type: "begin" }).spoken).toContain("monthly revenue");
  });
  it("preserves the one-minute introduction and candidate questions without adding scored turns", () => {
    const start = reduce(initialState(session()), { type: "begin", full: true });
    expect(currentTurn(start)?.questionId).toBe("intro");
    expect(start.session.turns).toEqual([]);
    const written = reduce(start, { type: "edit_draft", text: "My private pitch" });
    const resumed = reduce(initialState(written.session), { type: "begin" });
    expect(resumed.draft).toBe("My private pitch");
    const first = reduce(resumed, { type: "submit" });
    expect(first.session.conversation?.intro?.answer).toBe("My private pitch");
    expect(currentTurn(first)?.questionId).toBe("q1");
    expect(JSON.stringify(buildTurnRequest(answer(first)))).not.toContain("My private pitch");
    let state = first;
    for (let q = 0; q < 3; q++) state = reduce(answer(state), { type: "reply", reply: next });
    expect(state.session.status).toBe("in_progress");
    expect(currentTurn(state)?.questionId).toBe("candidate");
    const asked = answer(state, "How would you measure success in the first 90 days?");
    expect(asked.spoken).toMatch(/first|month/i);
    expect(asked.session.conversation?.questions).toHaveLength(1);
    const back = reduce(initialState(asked.session), { type: "begin" });
    expect(currentTurn(back)?.id).toBe(currentTurn(asked)?.id);
    expect(back.session.turns).toEqual(state.session.turns);
    const ended = reduce(back, { type: "skip" });
    expect(ended.session.status).toBe("awaiting_report");
    expect(ended.session.turns).toHaveLength(3);
    expect(ended.session.conversation?.pending).toBeUndefined();
  });

  it("keeps a closing question about assumptions out of the clarification flow", () => {
    let round = reduce(initialState(session()), { type: "begin", full: true });
    round = reduce(round, { type: "skip" });
    expect(round.session.turns[0]?.questionId).toBe("q1");
    for (let q = 0; q < 3; q++) round = reduce(round, { type: "skip" });
    const asked = answer(round, "Can I make assumptions?");
    expect(asked.session.conversation?.questions).toHaveLength(1);
    expect(asked.session.clarifications).toBeUndefined();
    const closed = answer(asked, "No more questions, thank you.");
    expect(closed.phase).toBe("finished");
    expect(closed.session.conversation?.questions).toHaveLength(1);
  });

  it("does not interpret a one-word answer of say as a replay request", () => {
    expect(answer(begun(), "Say").phase).toBe("thinking");
  });
  it("treats spoken clarification requests separately from answers and keeps the same question", () => {
    const start = reduce(initialState(session({ config: { ...config, selfReview: true, role: "Data Analyst" } })), { type: "begin" });
    const asked = answer(start, "Maya, what do we know so far?");
    expect(asked.phase).toBe("asking");
    expect(asked.session.turns).toEqual(start.session.turns);
    expect(asked.session.clarifications?.[0].answer).toContain("quarter");
    expect(asked.spoken).toContain("quarter");
    expect(asked.session.answerDraft).toBeUndefined();
    const repeat = answer(asked, "Could you repeat the question please?");
    expect(repeat.spoken).toBe(start.session.turns[0].prompt);
    expect(repeat.session.turns).toHaveLength(1);
    const response = answer(repeat, "What do we know so far? I would check refunds.");
    expect(response.phase).toBe("thinking");
    expect(response.session.turns[0].answer).toContain("refunds");
  });
  it("keeps the planned question when the next prompt repeats an earlier turn", () => {
    const second = reduce(answer(begun()), { type: "reply", reply: {
      ...next, nextQuestion: "QUESTION number 1!", nextHint: "Wrong hint", nextSignals: ["Wrong signal"],
    } });
    expect(second.session.turns.at(-1)?.prompt).toBe("Question number 2?");
    expect(second.session.plan.questions[1]).toMatchObject({ hint: "Use an example.", signals: ["A result"] });
  });
  it("keeps a paid hint across follow-ups and after reload for the same question", () => {
    const hinted = reduce(begun(), { type: "show_hint" });
    const probing = reduce(answer(hinted), { type: "reply", reply: follow });
    expect(probing.hintShown).toBe(true);
    expect(reduce(initialState(probing.session), { type: "begin" }).hintShown).toBe(true);
  });

  it("moves on when a follow-up is just the same question again", () => {
    const repeated = reduce(answer(begun()), { type: "reply", reply: { ...follow, followUp: "Question number 1!" } });
    expect(repeated.questionIndex).toBe(1);
  });
  it("speaks the greeting with the first question", () => {
    const state = begun();
    expect(state.phase).toBe("asking");
    expect(state.spoken).toBe("Hello there. Question number 1?");
    expect(state.session.turns).toHaveLength(1);
  });

  it("moves to answering when speech ends, and ignores a stale end", () => {
    const state = reduce(begun(), { type: "spoken" });
    expect(state.phase).toBe("answering");
    expect(reduce({ ...state, phase: "thinking" }, { type: "spoken" }).phase).toBe("thinking");
  });

  it("refuses an empty answer", () => {
    const state = reduce(reduce(begun(), { type: "answer_stopped", text: "  " }), { type: "submit" });
    expect(state.phase).toBe("reviewing");
    expect(state.error).toBeDefined();
  });

  it("accepts code with no spoken answer", () => {
    let state = reduce(begun(), { type: "edit_code", code: "return 1" });
    state = reduce(state, { type: "answer_stopped", text: "" });
    state = reduce(state, { type: "submit" });
    expect(state.session.turns[0].code).toBe("return 1");
    expect(state.phase).toBe("thinking");
  });

  it("walks every question and then finishes", () => {
    let state = begun();
    for (let i = 0; i < 2; i += 1) {
      state = reduce(answer(state), { type: "reply", reply: next });
      expect(state.questionIndex).toBe(i + 1);
      expect(state.spoken).toBe(`Thanks. Question number ${i + 2}?`);
    }
    state = reduce(answer(state), { type: "reply", reply: next });
    expect(state.phase).toBe("finished");
    expect(state.session.status).toBe("awaiting_report");
  });

  it("clears the draft between questions", () => {
    const state = reduce(answer(reduce(begun(), { type: "edit_code", code: "x" })), { type: "reply", reply: next });
    expect(state.draft).toBe("");
    expect(state.draftCode).toBe("");
  });
});

describe("follow-ups", () => {
  it("asks a follow-up on the same question", () => {
    const state = reduce(answer(begun()), { type: "reply", reply: follow });
    expect(state.questionIndex).toBe(0);
    expect(state.session.turns.at(-1)?.kind).toBe("follow_up");
    expect(state.spoken).toBe("Thanks. Why that approach?");
  });

  it("holds the cap for the difficulty even if the model keeps asking", () => {
    let state = reduce(answer(begun()), { type: "reply", reply: follow });
    state = reduce(answer(state), { type: "reply", reply: follow });
    expect(state.questionIndex).toBe(1);
    expect(state.session.turns.filter((t) => t.kind === "follow_up")).toHaveLength(1);
  });

  it("allows more follow-ups on harder interviews", () => {
    const hard = session({ config: { ...config, difficulty: "bar_raiser" } });
    let state = reduce(initialState(hard), { type: "begin" });
    for (let i = 0; i < 3; i += 1) {
      expect(canFollowUp(state.session, "q1")).toBe(true);
      state = reduce(answer(state), { type: "reply", reply: { ...follow, followUp: `Why did you choose option ${i + 1}?` } });
    }
    expect(canFollowUp(state.session, "q1")).toBe(false);
  });

  it("treats a follow-up with no text as moving on", () => {
    const state = reduce(answer(begun()), { type: "reply", reply: { ...follow, followUp: " " } });
    expect(state.questionIndex).toBe(1);
  });

  it("tells the server when no follow-up is allowed", () => {
    const state = reduce(answer(begun()), { type: "reply", reply: follow });
    expect(buildTurnRequest(answer(state)).allowFollowUp).toBe(false);
  });
});

describe("questions that build on the conversation", () => {
  it("keeps an easy planned question when an AI rewrite introduces multiple design trade-offs", () => {
    const start = reduce(initialState(session({ config: { ...config, difficulty: "easy" } })), { type: "begin" });
    const rewrite = "How would you decide between synchronous and asynchronous inventory checks, and how would you handle a complete outage?";
    const state = reduce(answer(start), { type: "reply", reply: { ...next, nextQuestion: rewrite } });
    expect(currentTurn(state)?.prompt).toBe(start.session.plan.questions[1].question);
  });

  it("keeps a later planned question out of follow-ups and rewrites", () => {
    const current = answer(begun());
    for (const reply of [{ ...next, nextQuestion: "Question NUMBER 3!" }, { ...follow, followUp: "Question NUMBER 3!" }]) {
      const state = reduce(current, { type: "reply", reply });
      expect(currentTurn(state)?.prompt).toBe("Question number 2?");
    }
  });

  it("keeps the base plan in history when the intro adds a personal callback", () => {
    const options = { ...config, questionCount: 15, selfReview: true };
    const plan = guidedPlan(options, []);
    const first = answer(reduce(initialState(session({ config: options, plan })), { type: "begin", full: true }), "I build dashboards.");
    expect(first.session.plan.questions[0]).toEqual(plan.questions[0]);
    expect(currentTurn(first)?.prompt).toContain(plan.questions[0].question);
    expect(currentTurn(first)?.prompt).toContain("dashboards");
  });

  const adapted = { ...next, nextQuestion: "You mentioned caching. How did you invalidate it?", nextHint: "Think about staleness.", nextSignals: ["Names a strategy"] };

  it("asks the rewritten question and stores it for the report", () => {
    const state = reduce(answer(begun()), { type: "reply", reply: adapted });
    expect(state.spoken).toBe("Thanks. You mentioned caching. How did you invalidate it?");
    expect(state.session.turns.at(-1)?.prompt).toBe(adapted.nextQuestion);
    expect(state.session.plan.questions[1]).toMatchObject({ id: "q2", question: adapted.nextQuestion, hint: "Think about staleness.", signals: ["Names a strategy"] });
  });

  it("keeps the planned question when no rewrite comes back", () => {
    const state = reduce(answer(begun()), { type: "reply", reply: next });
    expect(state.session.plan.questions[1].question).toBe("Question number 2?");
  });

  it("never rewrites a coding exercise", () => {
    const plan = session().plan;
    const coding = session({ plan: { ...plan, questions: plan.questions.map((q, i) => (i === 1 ? { ...q, answerFormat: "code" as const } : q)) } });
    const state = reduce(answer(reduce(initialState(coding), { type: "begin" })), { type: "reply", reply: adapted });
    expect(state.session.plan.questions[1].question).toBe("Question number 2?");
    expect(buildTurnRequest(answer(reduce(initialState(coding), { type: "begin" }))).adaptNext).toBe(false);
  });

  it("sends earlier answers, but not the current question's, as context", () => {
    const moved = reduce(answer(begun(), "I built a cache"), { type: "reply", reply: next });
    const request = buildTurnRequest(answer(moved, "Second answer"));
    expect(request.earlier).toEqual([{ question: "Question number 1?", answer: "I built a cache" }]);
    expect(request.adaptNext).toBe(true);
  });

  it("carries earlier code-only answers into later interview context", () => {
    const code = "const result = 42;";
    const codeSent = reduce(reduce(begun(), { type: "edit_code", code }), { type: "submit" });
    const later = answer(reduce(codeSent, { type: "reply", reply: next }), "I tested the edge cases.");
    expect(buildTurnRequest(later).earlier).toEqual([{ question: "Question number 1?", answer: "", code }]);
  });

  it("does not ask for a next question at the end", () => {
    let state = begun();
    for (let i = 0; i < 2; i += 1) state = reduce(answer(state), { type: "reply", reply: next });
    expect(buildTurnRequest(answer(state)).nextQuestion).toBeUndefined();
  });
});

describe("skips, hints and ending early", () => {
  it("moves straight on after a skip, with nothing for the model to react to", () => {
    const state = reduce(reduce(begun(), { type: "spoken" }), { type: "skip" });
    expect(state.session.turns[0].skipped).toBe(true);
    expect(state.phase).toBe("asking");
    expect(state.questionIndex).toBe(1);
    expect(state.spoken).toBe("That's fine, let's move on. Question number 2?");
  });

  it("finishes when the last question is skipped", () => {
    let state = begun();
    for (let i = 0; i < 3; i += 1) state = reduce(state, { type: "skip" });
    expect(state.phase).toBe("finished");
  });

  it("marks hint use on the turn", () => {
    expect(reduce(begun(), { type: "show_hint" }).session.turns[0].hintUsed).toBe(true);
  });

  it("drops the unanswered turn when ending early", () => {
    let state = reduce(answer(begun()), { type: "reply", reply: next });
    state = reduce(state, { type: "end" });
    expect(state.session.turns).toHaveLength(1);
    expect(state.phase).toBe("finished");
  });

  it("keeps an error until retry", () => {
    const failed = reduce(answer(begun()), { type: "fail", message: "Nope" });
    expect(failed.error).toBe("Nope");
    expect(reduce(failed, { type: "retry" }).error).toBeUndefined();
  });
});

describe("resuming after a reload", () => {
  it("keeps a purchased hint visible after resume", () => {
    const saved = reduce(begun(), { type: "show_hint" }).session;
    const asking = reduce(initialState(saved), { type: "begin" });
    expect(reduce(asking, { type: "spoken" }).hintShown).toBe(true);
  });

  it("recovers only the draft for the current unanswered turn", () => {
    let state = reduce(begun(), { type: "spoken" });
    state = reduce(state, { type: "edit_draft", text: "An unsent explanation" });
    state = reduce(state, { type: "edit_code", code: "const sample = 42;" });
    expect(state.session.turns[0]).toMatchObject({ answer: "" });
    const resumed = initialState(state.session);
    expect(resumed).toMatchObject({ draft: "An unsent explanation", draftCode: "const sample = 42;" });
    const stale = { ...state.session, answerDraft: { turnId: "different", text: "Old", code: "Old" } };
    expect(initialState(stale)).toMatchObject({ draft: "", draftCode: "" });
    expect(reduce(state, { type: "submit" }).session.answerDraft).toBeUndefined();
    expect(reduce(state, { type: "skip" }).session.answerDraft).toBeUndefined();
    expect(reduce(state, { type: "end" }).session.answerDraft).toBeUndefined();
  });

  it("re-reads the unanswered question without adding a turn", () => {
    const saved = begun().session;
    const resumed = initialState(saved);
    expect(resumed.phase).toBe("ready");
    const state = reduce(resumed, { type: "begin" });
    expect(state.session.turns).toHaveLength(1);
    expect(state.spoken).toBe("Question number 1?");
  });

  it("asks for the reply when the last answer was already sent", () => {
    const saved = answer(begun()).session;
    expect(initialState(saved).phase).toBe("thinking");
  });

  it("asks for the reply after reloading with a code-only answer", () => {
    const onCode = reduce(answer(begun()), { type: "reply", reply: next });
    const withCode = reduce(onCode, { type: "edit_code", code: "const answer = 42;" });
    const submitted = reduce(withCode, { type: "submit" });
    const resumed = initialState(submitted.session);
    expect(resumed.phase).toBe("thinking");
    expect(buildTurnRequest(resumed).exchange[0]).toMatchObject({ answer: "", code: "const answer = 42;" });
  });

  it("returns to the right question", () => {
    const saved = reduce(answer(begun()), { type: "reply", reply: next }).session;
    expect(initialState(saved).questionIndex).toBe(1);
  });

  it("does not reopen a finished session", () => {
    expect(initialState(session({ status: "complete" })).phase).toBe("finished");
  });
});
