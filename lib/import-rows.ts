import type { UseStore } from "idb-keyval";
import { sameSpace } from "./identity";

// One read/write transaction per store, including the existence checks. Other
// tabs can finish their writes before or after this transaction, never inside it.
export function addMissing<T>(store:UseStore, rows:[string,T][]) {
  if (!sameSpace()) throw Error("Profile changed.");
  return store("readwrite", db => new Promise<Set<string>>((resolve,reject) => {
    const added = new Set<string>();
    const tx = db.transaction;
    tx.oncomplete = () => resolve(added);
    tx.onabort = () => reject(tx.error ?? Error("Profile changed."));
    for (const [key,value] of new Map(rows)) {
      const check = db.getKey(key);
      check.onsuccess = () => {
        if (!sameSpace()) return tx.abort();
        if (check.result === undefined) {
          db.add(value,key);
          added.add(key);
        }
      };
    }
  }));
}
