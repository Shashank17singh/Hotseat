"use client";

import { readPersonalKey } from "./storage";
import { AI_PROVIDERS, keyProblem, PROVIDER_HEADER } from "./ai-access";
import type { ConnectionResult } from "./ai-access";
import type {
  ApiErrorBody, CheckRequest, CheckResult, CourseOutline, CourseRequest, InterviewConfig, InterviewPlan, Lesson, LessonRequest, Report, ReportRequest,
  ResumeProfile, Transcription, TurnReply, TurnRequest,
} from "./types";

export class RequestError extends Error {
  constructor(
    message: string,
    readonly code: ApiErrorBody["code"] | "offline",
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, body: BodyInit, json = true, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (json) headers["content-type"] = "application/json";
  const personal = readPersonalKey();
  headers[PROVIDER_HEADER] = personal?.provider ?? "shared";
  if (personal) {
    const problem = keyProblem(personal);
    if (problem) throw new RequestError(problem + " Check Settings.", "no_key");
    headers[AI_PROVIDERS[personal.provider].header] = personal.key;
  }

  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers, body, signal, redirect: "error" });
  } catch {
    throw new RequestError("Could not reach the server. Check your connection and try again.", "offline");
  }
  if (response.ok) return response.json();

  const error: Partial<ApiErrorBody> = await response.json().catch(() => ({}));
  throw new RequestError(error.message ?? "The request failed. Try again.", error.code ?? "unknown", error.retryAfterSec);
}

export const checkConnection = () => request<ConnectionResult>("/api/connection", "{}");

export function uploadResume(input: File | string) {
  const form = new FormData();
  if (typeof input === "string") form.set("text", input);
  else form.set("file", input);
  return request<{ profile: ResumeProfile; truncated: boolean }>("/api/resume", form, false);
}

export const createPlan = (
  config: InterviewConfig,
  profile: ResumeProfile | undefined,
  history: { avoid: string[]; knownSkills: string[] },
  focus: { id: string; name: string }[] = [],
) => request<InterviewPlan>("/api/plan", JSON.stringify({ config, profile, ...history, focus }));

export const createOutline = (body: CourseRequest) => request<CourseOutline>("/api/learn/course", JSON.stringify(body));

export const createLesson = (body: LessonRequest) => request<Lesson>("/api/learn/lesson", JSON.stringify(body));

export const checkExplanation = (body: CheckRequest) => request<CheckResult>("/api/learn/check", JSON.stringify(body));

export const nextTurn = (body: TurnRequest) => request<TurnReply>("/api/turn", JSON.stringify(body));

export const createReport = (body: ReportRequest) => request<Report>("/api/report", JSON.stringify(body));

export function transcribeAudio(blob: Blob, signal?: AbortSignal) {
  const form = new FormData();
  const suffix = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm";
  form.set("audio", new File([blob], `answer.${suffix}`, { type: blob.type || "audio/webm" }));
  return request<Transcription>("/api/transcribe", form, false, signal);
}
