"use client";

import { useState } from "react";
import type { SelfRatings } from "@/lib/practice";
import type { Session } from "@/lib/types";

export function SelfReview({ session, onFinish }: { session: Session; onFinish: (ratings: SelfRatings) => void }) {
  const [ratings, setRatings] = useState<SelfRatings>({});
  const answered = session.plan.questions.filter((q) =>
    session.turns.some((t) => t.questionId === q.id && !t.skipped && (t.answer || t.code)),
  );
  const pending = answered.filter((question) => !ratings[question.id]?.length).length;

  function toggle(id: string, point: number) {
    setRatings((current) => {
      const selected = current[id] ?? [];
      const next = selected.includes(point) ? selected.filter((i) => i !== point) :
        point === -1 ? [-1] : [...selected.filter((i) => i !== -1), point];
      return { ...current, [id]: next };
    });
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (!pending) onFinish(ratings); }}>
      <h1>Review your answers</h1>
      <p className="page__sub">Check only points you can find in your answer. Each counts equally. Skipped questions score zero.</p>
      {answered.map((question, index) => (
        <section className="section" key={question.id}>
          <h2>{index + 1}. {question.competency}</h2>
          {session.turns.filter((t) => t.questionId === question.id).map((item) => (
            <div className="practice-context" key={item.id}>
              <p><strong>{item.prompt}</strong></p>
              <p>{item.skipped ? "Skipped" : item.answer}</p>
              {item.code && <pre className="code">{item.code}</pre>}
            </div>
          ))}
          <fieldset className="self-check">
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
          </fieldset>
        </section>
      ))}
      <div className="summary-bar">
        <p role="status">{pending ? `${pending} left to review` : "Ready to save your self-assessment"}</p>
        <button className="btn btn--primary" type="submit" disabled={pending > 0}>Save self-assessment</button>
      </div>
    </form>
  );
}
