"use client";

import { checklistKey, draftEditor, readAnswerDraft } from "@/lib/answer-drafts";
import { taskForQuestion } from "@/lib/lab";
import { useState } from "react";
import type { SelfRatings } from "@/lib/practice";
import type { Session } from "@/lib/types";

export function SelfReview({ session, onFinish }: { session: Session; onFinish: (ratings: SelfRatings) => void }) {
  const key = checklistKey(session.id);
  const [editor] = useState(()=>draftEditor(key,session.id));
  const [ratings, setRatings] = useState<SelfRatings>(() => readAnswerDraft(key,{}));
  const [stored, setStored] = useState(true);
  const answered = session.plan.questions.filter((q) =>
    session.turns.some((t) => t.questionId === q.id && !t.skipped && (t.answer || t.code)),
  );
  const tested = (id: string) => session.config.placement && taskForQuestion(id);
  const pending = answered.filter((question) => !tested(question.id) && !ratings[question.id]?.length).length;

  function toggle(id: string, point: number) {
    const selected = ratings[id] ?? [];
    const next = selected.includes(point) ? selected.filter((i) => i !== point) :
      point === -1 ? [-1] : [...selected.filter((i) => i !== -1), point];
    const updated = {...ratings,[id]:next};
    setRatings(updated);
    setStored(editor.write(updated));
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (!pending && stored && editor.current()) onFinish(ratings); else if (!pending) setStored(false); }}>
      <h1>Review your answers</h1>
      {!stored && <p role="alert">This checklist changed or could not be saved. Reload before submitting.</p>}
      <p className="page__sub">Check only points you can find in your answer. Each counts equally. Skipped questions score zero.</p>
      {session.timedOut && <p role="status">Time is up. Your last draft was submitted and unanswered questions count as skips.</p>}
      {answered.map((question) => (
        <section className="section" key={question.id}>
          <h2>{session.plan.questions.indexOf(question) + 1}. {question.competency}</h2>
          {session.turns.filter((t) => t.questionId === question.id).map((item) => (
            <div className="practice-context" key={item.id}>
              <p><strong>{item.prompt}</strong></p>
              <p>{item.skipped ? "Skipped" : item.answer}</p>
              {item.code && <pre className="code">{item.code}</pre>}
            </div>
          ))}
          {tested(question.id) ? <p className="section__note">Hotseat will run your code locally with extra cases beyond the examples. Scores use the percentage of tests passed. Repeating one output when different answers are required earns zero.</p> : <fieldset className="self-check">
            <legend>What did you cover?</legend>
            {[...question.signals, "None of these"].map((signal, i) => {
              const point = i === question.signals.length ? -1 : i;
              return (
                <label key={i}>
                  <input type="checkbox" checked={ratings[question.id]?.includes(point) ?? false} onChange={() => toggle(question.id, point)} />
                  {signal}
                </label>
              );
            })}
          </fieldset>}
        </section>
      ))}
      <div className="summary-bar">
        <p role="status">{pending ? `${pending} left to review` : "Ready to save your self-assessment"}</p>
        <button className="btn btn--primary" type="submit" disabled={pending > 0}>Save self-assessment</button>
      </div>
    </form>
  );
}
