import { sameSpace, scoped } from "./identity";

const prefix = scoped("hotseat.answer-drafts") + "/";
export const retryKey = (id: string) => "retry/"+id;
export const checklistKey = (id: string) => "review/"+id;

export function readAnswerDraft<T>(key: string, fallback: T): T {
  try {
    const raw = sameSpace() && localStorage.getItem(prefix + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

export function writeAnswerDraft(key: string, value?: unknown) {
  try {
    if (!sameSpace()) return false;
    if (value === undefined) localStorage.removeItem(prefix+key);
    else localStorage.setItem(prefix+key,JSON.stringify(value));
    return true;
  } catch { return false; }
}

export function clearAnswerDrafts(id?: string) {
  if (!sameSpace()) return;
  if (!id) for (const k of Object.keys(localStorage)) if (k.startsWith(generation+"/")) localStorage.removeItem(k);
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix) && (!id || key === prefix+checklistKey(id) || key.startsWith(prefix+retryKey(id+":"))))
      localStorage.removeItem(key);
  }
  if (id) localStorage.setItem(generation+"/"+id,crypto.randomUUID());
  else {
    // A transient storage event invalidates editors in other tabs. A full
    // device wipe must not leave a persistent identifier or any draft keys.
    wipeEpoch++;
    localStorage.setItem(generation,"cleared");
    localStorage.removeItem(generation);
  }
}

export function answerDrafts(): [string,unknown][] {
  if (!sameSpace()) throw Error("Profile changed.");
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
    .map(k=>[k.slice(prefix.length),JSON.parse(localStorage.getItem(k) ?? "null")]);
}

export function restoreAnswerDrafts(rows:[string,unknown][]) {
  let added = 0;
  for (const [key,value] of rows) {
    if (localStorage.getItem(prefix+key) !== null) continue;
    if (!writeAnswerDraft(key,value)) throw Error("Could not save draft.");
    added++;
  }
  return added;
}

// A deletion must invalidate even an editor which first opened a blank draft.
const generation = scoped("hotseat.draft-generation");
let wipeEpoch = 0;
if (typeof window!=="undefined") window.addEventListener("storage",event=>{
  if (!event.key || event.key===generation && event.newValue==="cleared") wipeEpoch++;
});
export function draftEditor(key:string,session:string) {
  const version = () => [wipeEpoch,localStorage.getItem(generation+"/"+session)].join("|");
  let expected:string|null = null, opened = "";
  try {
    opened = version();
    expected = localStorage.getItem(prefix+key);
  } catch { /* Unavailable storage is reported on edit. */ }
  function current() {
    try { return sameSpace() && version()===opened && localStorage.getItem(prefix+key)===expected; }
    catch { return false; }
  }
  return {current,write(value?:unknown) {
    if (!current() || !writeAnswerDraft(key,value)) return false;
    expected = value === undefined ? null : JSON.stringify(value);
    return true;
  }};
}

export function watchDraft(key:string,notify:()=>void) {
  const change = (e:StorageEvent) => {
    if (e.key === prefix+key || !e.key || e.key === generation) notify();
  };
  window.addEventListener("storage",change);
  return ()=>window.removeEventListener("storage",change);
}

export function validDraftKeys(sessions:import("./types").Session[],notes:Map<string,import("./review-data").PracticeNote>) {
  const valid = new Set<string>();
  for (const s of sessions) {
    if (s.status==="awaiting_report" && s.config.selfReview) valid.add(checklistKey(s.id));
    for (const q of s.plan.questions) valid.add(retryKey(s.id+":"+q.id));
  }
  for (const [id,note] of notes) if (note.card && (note.saved || note.attempts?.length)) valid.add(retryKey(id));
  return (key:string)=>key.startsWith("plan/") || key.startsWith("daily/") || key.startsWith("template/") || key==="target-date" || valid.has(key);
}
