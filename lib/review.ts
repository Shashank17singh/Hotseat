import { scoped } from "./identity";
import { clear, createStore, delMany, entries, get, update } from "idb-keyval";
import type { Session, RetryFeedback } from "./types";

const store = createStore(scoped("hotseat-review"), "review");
export type Attempt = { text: string; checked: number[]; date: number; score: number; feedback?: RetryFeedback };
export type PracticeNote = { saved?: boolean; attempts?: Attempt[] };
export const reviewId = (session: string, question: string) => session + ":" + question;
export const getNote = (id: string) => get<PracticeNote>(id, store);
export const getNotes = () => entries<string, PracticeNote>(store).then((rows) => new Map(rows));
export const clearNotes = () => clear(store);
export const removeNotes = (s: Session) => delMany(s.plan.questions.map((q) => reviewId(s.id, q.id)), store);
export const setBookmark = (id: string, saved: boolean) =>
  update<PracticeNote>(id, (old) => ({ ...old, saved }), store);
export const addAttempt = (id: string, attempt: Attempt) =>
  update<PracticeNote>(id, (old) => ({ ...old, attempts: [attempt, ...old?.attempts ?? []].slice(0, 5) }), store);
export const reviewLink = (id: string) => "/practice?mode=review&item=" + encodeURIComponent(id);
export function reviewItems(sessions: Session[], notes: Map<string, PracticeNote>) {
  return sessions.flatMap((session) => session.plan.questions.flatMap((q, i) => {
    const id = reviewId(session.id, q.id);
    const note = notes.get(id);
    const result = session.report?.questions.find((r) => r.id === q.id);
    const weak = !!result?.assessed && result.score < 70;
    if (!weak && !note?.saved && !note?.attempts?.length && !result?.assessed) return [];
    return [{ id, session, q, number: i + 1, result, weak, note }];
  }));
}
