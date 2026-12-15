import type { Attempt } from "./review-data";

// Keep the AI, checklist and execution scores on separate scales.
function measure(a: Attempt) {
  if (a.tests) return {kind:"tests",score:a.score};
  if (a.feedback && !a.checked.length) return {kind:"AI",score:a.feedback.score};
  return {kind:"checklist",score:a.score};
}

export function nextReview(attempts: Attempt[]) {
  if (!attempts.length) return 0;
  const last = attempts[0];
  const current = measure(last);
  let streak = 0;
  for (const attempt of attempts) {
    const mark = measure(attempt);
    if (mark.kind !== current.kind || mark.score < 70) break;
    streak++;
  }
  const next = new Date(last.date);
  next.setHours(0,0,0,0);
  next.setDate(next.getDate() + [1,3,7,14][Math.min(streak,3)]);
  return next.getTime();
}

export function retryChange(attempts: Attempt[]) {
  if (attempts.length < 2) return;
  const current = measure(attempts[0]);
  const previous = attempts.slice(1).map(measure).find(a => a.kind === current.kind);
  if (!previous) return;
  const delta = current.score - previous.score;
  return {from:previous.score, to:current.score, delta, kind:current.kind};
}
