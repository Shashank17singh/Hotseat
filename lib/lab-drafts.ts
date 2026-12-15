import { sameSpace, scoped } from "./identity";
import { LIMITS } from "./types";

const key = scoped("hotseat.playground");
export function playgroundDrafts(): Record<string,string> {
  if (!sameSpace()) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return Object.fromEntries(Object.entries(saved).filter(([id, value]) =>
      /^[a-z0-9-]+$/.test(id) && typeof value === "string" && value.length <= LIMITS.codeChars)) as Record<string,string>;
  } catch { return {}; }
}

export function saveSolution(id: string, source: string, starter: string) {
  try {
    if (!sameSpace()) return false;
    const all = playgroundDrafts();
    if (source === starter) delete all[id];
    else all[id] = source;
    localStorage.setItem(key, JSON.stringify(all));
    return true;
  } catch { return false; }
}
export const clearSolutions = () => localStorage.removeItem(key);
