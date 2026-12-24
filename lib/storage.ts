"use client";

import { addMissing } from "./import-rows";
import {clearUsage} from "./usage";
import { clearSolutions } from "./lab-drafts";
import { clearRounds } from "./offline-draft";
import { clearAnswerDrafts } from "./answer-drafts";
import { sameSpace, scoped } from "./identity";
import { clearNotes, removeNotes } from "./review";
import { clear, createStore, del, entries, get, set, update } from "idb-keyval";
import { currentCode, disconnect, eraseCloud, flushProgress, scheduleSync } from "./sync";
import { interviewSummary, courseSummary, recentSummaries } from "./summaries";
import { clearVoice } from "./india-voice";
import { applyInterview } from "./learn";
import { isAIProvider, type PersonalKey } from "./ai-access";
import type { Course, Session } from "./types";

const sessions = createStore(scoped("hotseat-sessions"), "sessions");
const clips = createStore(scoped("hotseat-clips"), "clips");
const courses = createStore(scoped("hotseat-courses"), "courses");

const SETUP_KEY = scoped("hotseat.setup");
const SETTINGS_KEY = scoped("hotseat.settings");
const PROVIDER_KEY = scoped("hotseat.provider");
const PERSONAL_KEY = scoped("hotseat.apiKey");

// Remember only the provider across visits. An expired personal session must ask
// for the key again instead of quietly switching to the site's shared account.
export function readPersonalKey(): PersonalKey | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = sessionStorage.getItem(PERSONAL_KEY);
    if (saved) {
      const entry = JSON.parse(saved);
      if (isAIProvider(entry.provider) && typeof entry.key === "string") return entry;
      throw new Error("Invalid personal key");
    }
    const provider = localStorage.getItem(PROVIDER_KEY);
    if (isAIProvider(provider)) return { provider, key: "" };
    if (provider !== null) throw new Error("Unknown personal provider");
    const legacy = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    if (typeof legacy?.groqKey === "string" && legacy.groqKey.trim()) {
      const personal: PersonalKey = { provider: "groq", key: legacy.groqKey.trim() };
      if (!writePersonalKey(personal)) throw new Error("Storage unavailable");
      delete legacy.groqKey;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(legacy));
      return personal;
    }
    return null;
  } catch {
    // Do not use shared quota when we cannot determine the visitor's choice.
    return { provider: "groq", key: "" };
  }
}

export function writePersonalKey(personal: PersonalKey | null) {
  try {
    sessionStorage.removeItem(PERSONAL_KEY);
    if (personal) {
      localStorage.setItem(PROVIDER_KEY, personal.provider);
      sessionStorage.setItem(PERSONAL_KEY, JSON.stringify(personal));
    } else {
      localStorage.removeItem(PROVIDER_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export type Settings = {
  answerLanguage?:"en"|"hi"|"auto";
  voiceURI: string;
  speechRate: number;
  speakQuestions: boolean;
  showSubtitles: boolean;
  recordVideo: boolean;
  cameraPresence: boolean;
  suggestFocusSkills: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  answerLanguage:"en",
  voiceURI: "",
  speechRate: 1,
  speakQuestions: true,
  showSubtitles: true,
  recordVideo: true,
  cameraPresence: false,
  suggestFocusSkills: false,
};

export function readSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    delete stored.groqKey;
    return { ...DEFAULT_SETTINGS, ...stored };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeSettings(settings: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // A blocked store only costs the visitor their preferences.
  }
}

export function readSetupDraft<T>(): Partial<T> {
  try {
    return JSON.parse(sessionStorage.getItem(SETUP_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function writeSetupDraft(value: unknown) {
  try {
    sessionStorage.setItem(SETUP_KEY, JSON.stringify(value));
  } catch {
    // Losing a form draft is harmless.
  }
}

const AVOID_LIMIT = 30;

// Questions this browser has already been asked for a role, so a new interview can steer away from them.
export async function pastInterviewContext(role: string, selfReview = false) {
  try {
    const past = (await listSessions()).filter((session) => Boolean(session.config.selfReview) === selfReview && session.config.role.toLowerCase() === role.toLowerCase());
    const avoid = past.flatMap((session) => session.plan.questions.map((q) => q.question)).slice(0, AVOID_LIMIT);
    const knownSkills = [...new Set(past.flatMap((session) =>
      session.report ? session.plan.questions.map((q) => q.competency) : [],
    ))].slice(0, 16);
    return { avoid, knownSkills };
  } catch {
    return { avoid: [], knownSkills: [] };
  }
}

export class SessionConflict extends Error {}

// A create expects no row. An edit expects exactly the version that was read.
// The check and put run in one IndexedDB transaction, including across tabs.
export async function saveSession(session: Session, expected = session.localRevision) {
  const revision = crypto.randomUUID();
  await update<Session>(session.id, current => {
    if (!sameSpace() || (current ? current.localRevision ?? "legacy" : undefined) !== expected ||
        (current && current.status === "complete" && session.status !== "complete"))
      throw new SessionConflict("Interview changed or was deleted in another tab.");
    return {...session,localRevision:revision};
  },sessions);
  if (currentCode() && session.status === "complete" && session.report) scheduleSync(session.id, "interview");
  return revision;
}

// Queue this editor's own saves so rapid keystrokes never race one another.
export function sessionWriter(initial: Session) {
  let expected = initial.localRevision;
  let queue = Promise.resolve();
  return (next: Session) => {
    const saving = queue.then(async () => { expected = await saveSession(next,expected); });
    queue = saving.catch(() => undefined);
    return saving;
  };
}

export async function loadSession(id: string) {
  const row = await get<Session>(id,sessions);
  return row ? {...row,localRevision:row.localRevision ?? "legacy"} : undefined;
}

export async function listSessions() {
  const all = await entries<string, Session>(sessions);
  return all.map(([, session]) => session).sort((a, b) => b.createdAt - a.createdAt);
}

const clipKey = (sessionId: string, turnId: string) => `${sessionId}/${turnId}`;

export const saveClip = (sessionId: string, turnId: string, blob: Blob) =>
  set(clipKey(sessionId, turnId), blob, clips);

export const loadClip = (sessionId: string, turnId: string) =>
  get<Blob>(clipKey(sessionId, turnId), clips);

export async function recordingUsage() {
  const stored = await entries<string, Blob>(clips);
  return { count: stored.length, bytes: stored.reduce((sum, [, blob]) => sum + blob.size, 0) };
}

export const clearRecordings = () => clear(clips);

export async function deleteSession(session: Session) {
  await sessions("readwrite", db => new Promise<void>((resolve,reject) => {
    const tx = db.transaction;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new SessionConflict());
    const request = db.get(session.id);
    request.onsuccess = () => {
      if (!sameSpace() || request.result?.localRevision !== session.localRevision) return tx.abort();
      db.delete(session.id);
    };
  }));
  clearAnswerDrafts(session.id);
  await removeNotes(session);
  if (session.report) scheduleSync(session.id, "delete");
  const turns = [...session.turns];
  if (session.conversation) {
    const { intro, questions, pending } = session.conversation;
    if (intro) turns.push(intro);
    if (pending) turns.push(pending);
    turns.push(...questions.map(({ turn }) => turn));
  }
  await Promise.all(turns.map((turn) => del(clipKey(session.id, turn.id), clips)));
}

export async function saveCourse(course: Course) {
  await set(course.id, course, courses);
  scheduleSync(course.id, "course");
}
export const loadCourse = (id: string) => get<Course>(id, courses);
export async function deleteCourse(id: string) {
  await del(id, courses);
  scheduleSync(id, "delete");
}

export function retryProgress() {
  return flushProgress(async (id, kind) => {
    if (kind === "course") {
      const course = await loadCourse(id);
      return course && courseSummary(course);
    }
    const session = await loadSession(id);
    return session && interviewSummary(session);
  });
}

export async function deviceSummaries() {
  const [interviews, lessons] = await Promise.all([listSessions(), listCourses()]);
  return recentSummaries([
    ...interviews.flatMap((session) => interviewSummary(session) ?? []),
    ...lessons.map(courseSummary),
  ]);
}

export async function listCourses() {
  const all = await entries<string, Course>(courses);
  return all.map(([, course]) => course).sort((a, b) => b.updatedAt - a.updatedAt);
}

// Sends a finished interview's weak answers back to the course it came from, and names the skills affected.
export async function feedCourse(session: Session) {
  if (!session.courseId) return [];
  try {
    const course = await loadCourse(session.courseId);
    if (!course) return [];
    const result = applyInterview(course, session, Date.now());
    await saveCourse(result.course);
    return result.reopened;
  } catch {
    // The report is what the visitor is waiting for, and it must not fail over this.
    return [];
  }
}

export async function deleteEverything(localOnly = false) {
  // Preserve the access code if the server is unreachable so deletion can be retried.
  if (!localOnly) await eraseCloud();
  disconnect();
  const results = await Promise.allSettled([
    clear(sessions), clear(clips), clear(courses), clearNotes(), clearVoice(), clearRounds(),
    Promise.resolve().then(() => {
      clearUsage();
      clearSolutions();
      clearAnswerDrafts();
      localStorage.removeItem(SETTINGS_KEY);
      localStorage.removeItem(PROVIDER_KEY);
      sessionStorage.removeItem(PERSONAL_KEY);
    }),
    Promise.resolve().then(() => sessionStorage.removeItem(SETUP_KEY)),
  ]);
  if (results.some((result) => result.status === "rejected")) {
    throw new Error("Some Hotseat data could not be deleted.");
  }
}

export const recordedClips = () => entries<string, Blob>(clips);

// Import locally. Normal save methods also enqueue cloud writes.
export const restoreInterviews = (rows:Session[]) =>
  addMissing<Session>(sessions,rows.map(s=>[s.id,{...s,localRevision:crypto.randomUUID()}]));
export const restoreCourses = (rows:Course[]) => addMissing<Course>(courses,rows.map(c=>[c.id,c]));
export const restoreRecordings = (rows:[string,Blob][]) => addMissing(clips,rows);
