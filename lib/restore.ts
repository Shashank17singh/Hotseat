"use client";

import {templateSchema} from "./studio";
import JSZip from "jszip";
import { z } from "zod";
import { restoreAnswerDrafts, validDraftKeys } from "./answer-drafts";
import { sameSpace } from "./identity";
import { tasks } from "./lab";
import { remoteTasks } from "./remote-lab";
import { playgroundDrafts, saveSolution } from "./lab-drafts";
import { restoreRounds } from "./offline-draft";
import { getNotes, restoreReviews } from "./review";
import { reviewsSchema } from "./review-data";
import { listSessions, restoreInterviews, restoreCourses, restoreRecordings } from "./storage";
import { ConfigSchema, CourseRequestSchema, LessonSchema, LIMITS, LlmReportSchema, OutlineSchema,
  PlanSchema, ProfileSchema, SkillSchema, TurnSchema } from "./types";

const id = z.string().regex(/^[\w-]{1,80}$/).refine(s=>!Object.hasOwn(Object.prototype,s));
const timestamp = z.number().int().nonnegative().max(8640000000000000);
const score = z.number().min(0).max(100);
const ticks = z.array(z.number().int().min(0).max(5)).max(6);
const ratings = z.record(id,z.union([ticks,z.tuple([z.literal(-1)])]));
const answer = z.string().max(LIMITS.codeChars);
const report = LlmReportSchema.extend({
  overall:score, verdict:z.string().max(500),
  nextSteps:z.array(z.string().max(600)).max(8),
  questions:z.array(z.object({
    id,score,assessed:z.boolean(),whatWorked:answer,whatToImprove:answer,betterAnswer:answer,
    moments:z.array(z.object({turnId:id,start:z.number().nonnegative(),note:answer})).max(3).optional(),
  })).max(20),
});
const session = z.object({
  id,createdAt:timestamp,updatedAt:timestamp,
  config:ConfigSchema.extend({questionCount:z.number().int().min(1).max(20)}),
  projectBrief:z.object({name:z.string().max(80),stack:z.string().max(140),feature:z.string().max(180)}).optional(),
  practiceSetup:z.object({panel:z.enum(["hr","manager","discussion"]).optional(),fullBank:z.boolean().optional(),project:z.string().max(80),variant:z.number().int().min(0).max(100000),
    custom:z.object({javascript:z.number().int().min(0).max(10),sql:z.number().int().min(0).max(10),
      topics:z.array(z.number().int().min(2).max(14)).max(13)}).optional()}).optional(),
  profile:ProfileSchema.optional(),
  plan:PlanSchema,turns:z.array(TurnSchema).max(120),report:report.optional(),
  status:z.enum(["in_progress","awaiting_report","complete"]),
  courseId:id.optional(),deviceMode:z.enum(["typed","camera","microphone"]).optional(),
  audioOnly:z.boolean().optional(),defence:z.boolean().optional(),strict:z.boolean().optional(),
  timeLimitMinutes:z.number().int().min(0).max(240).optional(),deadline:timestamp.optional(),timedOut:z.boolean().optional(),
  answerDraft:z.object({turnId:id,text:answer,code:answer}).optional(),
  practiceActivity:z.object({headTurned:timestamp,faceMissing:timestamp,multipleFaces:timestamp,tabHidden:timestamp,
    cameraChecked:z.boolean()}).partial().optional(),
  clarifications:z.array(z.object({turnId:id,ask:answer,answer})).max(120).optional(),
  conversation:z.object({pending:TurnSchema.optional(),intro:TurnSchema.optional(),
    questions:z.array(z.object({turn:TurnSchema,reply:answer})).max(100)}).optional(),
  reopened:z.array(z.string().max(160)).max(20).optional(),
}).refine(s=>{
  const ids = new Set(s.plan.questions.map(q=>q.id));
  return s.plan.questions.every(q=>id.safeParse(q.id).success) &&
    s.turns.every(t=>ids.has(t.questionId) && id.safeParse(t.id).success) &&
    (s.status==="complete")===!!s.report &&
    (!s.report || s.report.questions.every(q=>ids.has(q.id)));
});
const course = OutlineSchema.extend({
  id,createdAt:timestamp,updatedAt:timestamp,request:CourseRequestSchema,quizzedAt:timestamp.optional(),
  skills:z.array(SkillSchema.extend({id})).min(1).max(12),
  lessons:z.record(id,LessonSchema),
  progress:z.record(id,z.object({
    level:timestamp,weak:z.boolean(),attempts:timestamp,quiz:z.enum(["correct","wrong","unsure"]).optional(),
    dueAt:timestamp.optional(),lastScore:score.optional(),reopenedBy:id.optional(),
  })),
});
const offline = z.object({
  session,index:z.number().int().min(0),answers:z.array(answer).max(20),
  hints:z.array(z.boolean().nullable().transform(Boolean)).max(20),ratings,stage:z.enum(["answer","review"]),
}).refine(r=>r.session.status==="in_progress" && r.session.config.placement && r.session.config.selfReview &&
  r.answers.length===r.session.plan.questions.length && r.index<r.answers.length);
const plan = z.object({
  start:timestamp,days:z.union([z.literal(7),z.literal(14),z.literal(30)]),
  skills:z.array(z.object({label:z.string().max(160)})).min(1).max(4),
  done:z.array(z.number().int().min(0).max(29)).max(30),
});
const draft = z.union([
  z.tuple([z.string().regex(/^template\/[\da-f-]{36}$/i),templateSchema]),
  z.tuple([z.string().regex(/^daily\/\d{1,7}$/),z.literal(true)]),
  z.tuple([z.literal("target-date"),z.iso.date()]),
  z.tuple([z.string().regex(/^plan\/.{1,1024}$/u),plan]),
  z.tuple([z.string().regex(/^retry\/[\w-]+:[\w-]+$/),z.object({text:answer,ticks})]),
  z.tuple([z.string().regex(/^review\/[\w-]+$/),ratings]),
]);
const recording = z.object({
  turn:z.string().regex(/^[\w-]+\/[\w-]+$/),file:z.string().regex(/^recordings\/\d+\.(webm|mp4|ogg)$/),
  type:z.string().max(120).regex(/^(?:(?:video|audio)\/(?:webm|mp4|ogg)(?:;[a-z0-9= ,."_-]+)?)?$/i),
});
const archive = z.object({
  version:z.literal(1),sessions:z.array(session).max(2000),courses:z.array(course).max(1000),
  reviews:reviewsSchema.max(10000),recordings:z.array(recording).max(1000).default([]),
  offlineDrafts:z.array(offline).max(200).optional(),offlineDraft:offline.nullish(),
  playgroundDrafts:z.record(id,answer).default({}),answerDrafts:z.array(draft).max(4000).default([]),
});

// Count actual inflated bytes, independent of the size declared in a ZIP header.
// JSZip exposes internalStream at runtime but omits it from JSZipObject's types.
function boundedFile(zip:JSZip,path:string,limit:number,type="application/json") {
  const file = zip.file(path) as (JSZip.JSZipObject & {
    internalStream(format:"uint8array"):JSZip.JSZipStreamHelper<Uint8Array>;
  }) | null;
  if (!file || file.dir || file.unsafeOriginalName !== path) throw Error("Missing backup entry.");
  return new Promise<Blob>((resolve,reject)=>{
    const chunks:BlobPart[] = [];
    let remaining = limit;
    const stream = file.internalStream("uint8array");
    stream.on("error",reject).on("data",chunk=>{
      remaining-=chunk.byteLength;
      if (remaining<0) {
        stream.pause();
        reject(Error("Backup exceeds the restore limit."));
      } else chunks.push(new Uint8Array(chunk));
    }).on("end",()=>resolve(new Blob(chunks,{type}))).resume();
  });
}

const mb = 1024*1024;
export async function previewBackup(file:File) {
  if (!sameSpace() || !file.size || file.size>64*mb) throw Error("Check file size.");
  const zip = await JSZip.loadAsync(file);
  if (Object.keys(zip.files).length>1010) throw Error("Too many entries.");
  const data = archive.parse(JSON.parse(await (await boundedFile(zip,"hotseat.json",12*mb)).text()));
  const offline = data.offlineDrafts ?? (data.offlineDraft ? [data.offlineDraft] : []);
  const code = [...tasks,...remoteTasks].filter(t=>Object.hasOwn(data.playgroundDrafts,t.id));
  const turns = new Set(data.sessions.flatMap(s=>[...s.turns,s.conversation?.intro,s.conversation?.pending,
    ...s.conversation?.questions.map(q=>q.turn) ?? []].flatMap(t=>t?[s.id+"/"+t.id]:[])));
  const clips:[string,Blob][] = [];
  let remaining = 64*mb;
  for (const entry of data.recordings) {
    if (!turns.has(entry.turn)) continue;
    const blob = await boundedFile(zip,entry.file,remaining,entry.type || "audio/webm");
    remaining -= blob.size;
    clips.push([entry.turn,blob]);
  }
  const count = (n:number,label:string)=>n+" "+label+(n===1?"":"s");
  const counts = [
    count(data.sessions.length,"interview"),count(data.courses.length,"course"),count(data.reviews.length,"review"),
    count(offline.length,"offline round"),count(code.length,"coding draft"),count(data.answerDrafts.length,"plan or answer draft"),
    count(clips.length,"recording"),
  ].join(" · ");
  return {counts,async restore() {
    if (!sameSpace()) throw Error("Profile changed.");
    const inserted = await restoreInterviews(data.sessions);
    const all = new Map((await listSessions()).map(s=>[s.id,s]));
    let n = inserted.size;
    n += (await restoreCourses(data.courses)).size;
    n += (await restoreRounds(offline.filter(r=>!all.has(r.session.id)))).size;
    n += (await restoreReviews(data.reviews)).size;
    // A retry after a storage failure can fill in clips for an identical session.
    const matching = new Set(data.sessions.filter(s=>all.get(s.id)?.updatedAt===s.updatedAt).map(s=>s.id));
    n += (await restoreRecordings(clips.filter(([key])=>matching.has(key.split("/")[0])))).size;
    const keepDraft = validDraftKeys([...all.values()],await getNotes());
    n += restoreAnswerDrafts(data.answerDrafts.filter(([key])=>keepDraft(key)));
    for (const task of code) {
      if (Object.hasOwn(playgroundDrafts(),task.id)) continue;
      const source = data.playgroundDrafts[task.id];
      if (source===task.starter) continue;
      const result = saveSolution(task.id,source,task.starter,task.starter);
      if (!result) throw Error("Could not save code.");
      if (result===true) n++;
    }
    return n;
  }};
}
