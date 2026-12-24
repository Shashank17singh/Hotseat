import { expect, it } from "vitest";
import { voiceChunks } from "@/lib/india-voice";
import { placementPlan } from "@/lib/placement";
import { tracks, type Track } from "@/lib/rounds";
import { mergeNote, packProgress, unpackProgress, type PracticeNote } from "@/lib/review-data";
import { PlanSchema } from "@/lib/types";

it("cycles through distinct company scenarios before repeating a set", () => {
  const bank = new Set<string>();
  for (const track of Object.keys(tracks) as Track[]) {
    if (track === "general") continue;
    for (let n=0;n<3;n++) {
      const plan = PlanSchema.parse(placementPlan("",n,track));
      expect(plan.questions).toHaveLength(15);
      plan.questions.slice(6,10).forEach(q => bank.add(q.question));
    }
    expect(placementPlan("",0,track).questions.slice(2)).toEqual(placementPlan("",3,track).questions.slice(2));
  }
  expect(bank.size).toBe(12*(Object.keys(tracks).length-1));
});

it("keeps summary-only devices compatible and rejects malformed review archives", async () => {
  const bytes = await packProgress([],[]);
  expect(new TextDecoder().decode(bytes)).toBe("[]");
  expect(await unpackProgress(bytes.buffer)).toEqual({rows:[],reviews:[]});
  const note = { changed:10,saved:true,attempts:[{text:"example",date:11,score:50,checked:[0]}] };
  const archive = await packProgress([],[["session:q",note]]);
  expect((await unpackProgress(archive.buffer)).reviews).toEqual([["session:q",note]]);
  await expect(unpackProgress(archive.slice(0,8).buffer)).rejects.toThrow();
});

it("merges independent retries, propagates unbookmark and prevents deleted content reappearing", () => {
  const a: PracticeNote = {saved:true,changed:1,attempts:[{text:"first",date:2,score:50,checked:[0]}]};
  const b: PracticeNote = {saved:false,changed:3,attempts:[{text:"second",date:4,score:100,checked:[0,1]}]};
  const both = mergeNote(a,b);
  expect(both.saved).toBe(false);
  expect(both.attempts?.map(t => t.text)).toEqual(["second","first"]);
  expect(mergeNote(both,b)).toEqual(both);
  const removed = mergeNote(both,{deleted:5});
  expect(mergeNote(a,removed).attempts).toEqual([]);
  expect(mergeNote(removed,a).saved).toBe(false);
});
it("reads software terms, decimal digits and measurement units in order", () => {
  const words = voiceChunks("HCLTech uses Node.js on EC2. Compare O(n log n), 3.05 GB and 20 ms.").join(" ");
  expect(words).toContain("H C L Tech uses Node J S on E C two");
  expect(words).toContain("big O of n log n");
  expect(words).toContain("three point zero five gigabytes");
  expect(words).toContain("twenty milliseconds");
});
