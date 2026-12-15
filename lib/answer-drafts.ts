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
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix) && (!id || key === prefix+checklistKey(id) || key.startsWith(prefix+retryKey(id+":"))))
      localStorage.removeItem(key);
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
