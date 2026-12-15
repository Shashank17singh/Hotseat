import { z } from "zod";
import { QuestionSchema, RetryFeedbackSchema } from "./types";
import { summariesSchema, type Summary } from "./summaries";

const timestamp = z.number().int().nonnegative();
const attempt = z.object({
  text: z.string().max(8000), checked: z.array(z.number().int().min(0).max(5)).max(6),
  tests: z.object({passed:z.number().int().nonnegative(), total:z.number().int().positive()}).optional(),
  date: timestamp, score: z.number().int().min(0).max(100), feedback: RetryFeedbackSchema.optional(),
});
const card = z.object({
  question: QuestionSchema, number: z.number().int().positive(), role: z.string().max(120),
  company: z.string().max(160).optional(), placement: z.boolean(),
});
const note = z.object({
  saved: z.boolean().optional(), changed: timestamp.optional(), deleted: timestamp.optional(),
  attempts: z.array(attempt).max(5).optional(), card: card.optional(),
});
export type Attempt = z.infer<typeof attempt>;
export type PracticeNote = z.infer<typeof note>;
export type ReviewRows = [string, PracticeNote][];
export const reviewsSchema = z.array(z.tuple([z.string().min(1).max(160), note]));
const packed = z.object({ format: z.literal(2), rows: summariesSchema, reviews: reviewsSchema });

export function mergeNote(left: PracticeNote, right: PracticeNote): PracticeNote {
  const deleted = Math.max(left.deleted ?? 0, right.deleted ?? 0);
  const latest = (left.changed ?? 0) > (right.changed ?? 0)
    || (!left.changed && !right.changed && left.saved && !right.saved) ? left : right;
  const changed = latest.changed ?? 0;
  const saved = !!latest.saved && (!deleted || changed > deleted);
  const attempts = [...new Map([...(left.attempts ?? []), ...(right.attempts ?? [])]
    .filter(a => a.date > deleted).map(a => [a.date + ":" + a.text, a])).values()]
    .sort((a,b) => b.date - a.date || a.text.localeCompare(b.text)).slice(0,5);
  return { saved, changed, deleted, attempts,
    card: saved || attempts.length ? left.card ?? right.card : undefined };
}

// Summary-only clients keep the original array format. The optional review archive
// uses a compressed, authenticated envelope within the same encrypted row and quota.
const encoder = new TextEncoder();
export async function packProgress(rows: Summary[], reviews: ReviewRows) {
  if (!reviews.length) return encoder.encode(JSON.stringify(summariesSchema.parse(rows)));
  const data = encoder.encode(JSON.stringify(packed.parse({ format:2, rows, reviews })));
  if (data.length > 1024 * 1024) throw Error("Review sync is full. Export your data and remove older reviews to continue.");
  const compressed = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  if (compressed.byteLength > 98000) throw Error("Review sync is full. Remove older reviews or pause review sync.");
  return new Uint8Array(compressed);
}

export async function unpackProgress(bytes: ArrayBuffer) {
  if (new Uint8Array(bytes)[0] !== 31) {
    return { rows: summariesSchema.parse(JSON.parse(new TextDecoder().decode(bytes))), reviews: [] as ReviewRows };
  }
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if ((length += value.byteLength) > 1024 * 1024) { await reader.cancel(); throw Error("Invalid sync size."); }
    text += decoder.decode(value, {stream:true});
  }
  return packed.parse(JSON.parse(text + decoder.decode()));
}
