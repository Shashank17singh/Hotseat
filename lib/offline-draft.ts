import { addMissing } from "./import-rows";
import { clear, createStore, entries } from "idb-keyval";
import { sameSpace, scoped } from "./identity";
import type { SelfRatings } from "./practice";
import type { Session } from "./types";

export type Draft = {
  session: Session;
  index: number;
  answers: string[];
  hints: boolean[];
  ratings: SelfRatings;
  stage: "answer" | "review";
  revision?: string;
  legacy?: boolean;
};
const store = createStore(scoped("hotseat-offline-round"), "round");
export async function readRounds() {
  const rows = await entries<string,Draft>(store);
  // Previous releases had a single record under "draft".
  return rows.map(([key,round]) => key === "draft" ? {...round, legacy:true} : round)
    .sort((a,b) => b.session.updatedAt - a.session.updatedAt);
}
export const clearRounds = () => clear(store);
export class StaleDraft extends Error {}

// Compare and write inside a single transaction across tabs. A stale tab cannot
// replace a more recent edit or bring a discarded interview back to life.
export function changeRound(before: Draft | undefined, next?: Draft) {
  const key = before?.legacy ? "draft" : (before ?? next)?.session.id;
  if (!sameSpace() || !key) return Promise.reject(Error("Profile changed."));
  return store("readwrite", db => new Promise<void>((resolve,reject) => {
    const tx = db.transaction;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new StaleDraft());
    const request = db.get(key);
    request.onsuccess = () => {
      const current: Draft | undefined = request.result;
      if (!sameSpace() || current?.session.id !== before?.session.id || current?.revision !== before?.revision) {
        tx.abort();
        return;
      }
      if (next) db.put(next,key);
      else db.delete(key);
    };
  }));
}

export async function restoreRounds(rows:Draft[]) {
  const existing = new Set((await readRounds()).map(row=>row.session.id));
  return addMissing<Draft>(store,rows.filter(row=>!existing.has(row.session.id))
    .map(row=>[row.session.id,{...row,revision:crypto.randomUUID(),legacy:false}]));
}
