import { addMissing } from "./import-rows";
import { account, sameSpace, scoped } from "./identity";
import { clear, createStore, entries, get, update } from "idb-keyval";
import { mergeNote, type Attempt, type PracticeNote, type ReviewRows } from "./review-data";
import type { Session } from "./types";
import { exchangeReviews } from "./sync";

export type { Attempt, PracticeNote } from "./review-data";
const store = createStore(scoped("hotseat-review"), "review");
const preference = scoped("hotseat.review-sync");
export const reviewId = (session: string, question: string) => session + ":" + question;
export const getNote = (id: string) => get<PracticeNote>(id, store);
export const getNotes = () => entries<string, PracticeNote>(store).then((rows) => new Map(rows));
export const clearNotes = async () => { localStorage.removeItem(preference); await clear(store); };
export const reviewsEnabled = () => !!account() && sameSpace() && localStorage.getItem(preference) === "yes";
export function allowReviews(on: boolean) {
  if (on && account() && sameSpace()) localStorage.setItem(preference,"yes");
  else localStorage.removeItem(preference);
  window.dispatchEvent(new Event("hotseat-review-change"));
}
function changed() {
  if (reviewsEnabled()) window.dispatchEvent(new Event("hotseat-review-change"));
}
export async function deleteReview(id: string) {
  await update<PracticeNote>(id, () => ({deleted:Date.now()}), store);
  changed();
}
export async function removeNotes(s: Session) {
  const notes = await getNotes();
  await Promise.all(s.plan.questions.map(q => reviewId(s.id,q.id)).filter(id => notes.has(id))
    .map(id => update<PracticeNote>(id, () => ({deleted:Date.now()}), store)));
  changed();
}
export async function setBookmark(id: string, saved: boolean) {
  await update<PracticeNote>(id, old => ({ ...old, saved, changed:Date.now() }), store);
  changed();
}
export async function addAttempt(id: string, attempt: Attempt) {
  await update<PracticeNote>(id, old => ({ ...old, attempts: [attempt, ...old?.attempts ?? []].slice(0, 5) }), store);
  changed();
}
export const reviewLink = (id: string) => "/practice?mode=review&item=" + encodeURIComponent(id);
export function reviewItems(sessions: Session[], notes: Map<string, PracticeNote>) {
  const local = sessions.flatMap(session => session.plan.questions.flatMap((q, i) => {
    const id = reviewId(session.id, q.id);
    const note = notes.get(id);
    const result = session.report?.questions.find(r => r.id === q.id);
    const weak = !!result?.assessed && result.score < 70;
    if (!weak && !note?.saved && !note?.attempts?.length && !result?.assessed) return [];
    return [{ id, session, q, number: i + 1, result, weak, note }];
  }));
  const localIds = new Set(local.map(item => item.id));
  const remote = [...notes].flatMap(([id,note]) => {
    const card = note.card;
    if (!card || localIds.has(id) || (!note.saved && !note.attempts?.length)) return [];
    return [{ id, note, q:card.question, number:card.number, result:undefined, weak:false,
      session:{ id:"", config:{role:card.role, company:card.company, placement:card.placement, selfReview:false},
        turns:[] as Session["turns"], report:undefined } }];
  });
  return [...local,...remote];
}

export async function synchronizeNotes(sessions: Session[]) {
  if (!reviewsEnabled()) return;
  const notes = await getNotes();
  for (const s of sessions) for (const [i, q] of s.plan.questions.entries()) {
    const note = notes.get(reviewId(s.id, q.id));
    if (!note || (!note.saved && !note.attempts?.length)) continue;
    // Allowlist individual question fields. Never send the full plan, profile or original answer.
    const { id, competency, question, signals, hint, answerFormat } = q;
    note.card = { question:{id, competency, question, signals, hint, answerFormat}, number:i+1,
      role:s.config.role, company:s.config.company, placement:!!s.config.placement };
  }
  const result = await exchangeReviews(remote => {
    const merged = new Map(remote);
    for (const [id,note] of notes) {
      const value = mergeNote(merged.get(id) ?? {}, note);
      if (value.card || value.deleted || merged.has(id)) merged.set(id,value);
    }
    return [...merged].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0) as ReviewRows;
  }, reviewsEnabled);
  if (!reviewsEnabled()) return;
  await Promise.all(result.map(([id, remote]) => update<PracticeNote>(id, current => mergeNote(remote, current ?? remote), store)));
  window.dispatchEvent(new Event("hotseat-reviews-updated"));
}

export const restoreReviews = (rows:ReviewRows) => addMissing(store,rows);
