import { expect,it } from "vitest";
import { nextReview, retryChange } from "@/lib/revision";
import type { Attempt } from "@/lib/review-data";

const date = new Date(2026,11,15,10).getTime();
const attempt = (score:number):Attempt => ({text:"example",checked:[],score,date});
it("spaces successful reviews and resets after a weak retry", () => {
  const good = attempt(85), weak = attempt(45);
  expect(nextReview([])).toBe(0);
  expect(nextReview([good])).toBe(new Date(2026,11,18).getTime());
  expect(nextReview([good,good])).toBe(new Date(2026,11,22).getTime());
  expect(nextReview([good,good,good])).toBe(new Date(2026,11,29).getTime());
  expect(nextReview([weak,good,good])).toBe(new Date(2026,11,16).getTime());
});
it("compares retries only when measured by the same method", () => {
  const first = {...attempt(40),tests:{passed:2,total:5}};
  const last = {...attempt(80),tests:{passed:4,total:5}};
  expect(retryChange([last,attempt(20)])).toBeUndefined();
  expect(retryChange([last,attempt(20),first])).toEqual({kind:"tests",from:40,to:80,delta:40});
});
