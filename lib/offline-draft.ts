import { createStore, del, get, set } from "idb-keyval";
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
};
const store = createStore(scoped("hotseat-offline-round"), "round");
export const readRound = () => get<Draft>("draft", store);
export const forgetRound = () => del("draft", store);
export function writeRound(round: Draft) {
  if (!sameSpace()) return Promise.reject(Error("Profile changed."));
  return set("draft", round, store);
}
