"use client";

import {noteUsage} from "./usage";
import { readPersonalKey } from "./storage";
import { AI_PROVIDERS, keyProblem, PROVIDER_HEADER } from "./ai-access";
import type { ConnectionResult } from "./ai-access";
import type {
  ApiErrorBody, CheckRequest, CheckResult, CourseOutline, CourseRequest, InterviewConfig, InterviewPlan, Lesson, LessonRequest, Report, ReportRequest,
  ResumeProfile, RetryRequest, RetryFeedback, Transcription, TurnReply, TurnRequest,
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

  // Failed submissions are always retried explicitly so paid calls are not replayed.
  const timeout = AbortSignal.timeout(path === "/api/connection" ? 25_000 : 135_000);
  const cancel = signal ? (typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal) : timeout;
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers, body, signal: cancel, redirect: "error" });
  } catch {
    if (timeout.aborted) throw new RequestError("The service took too long. Check the connection before retrying.", "upstream");
    throw new RequestError("Could not reach the server. Check your connection and try again.", "offline");
  }
  const data = await response.json().catch(() => null);
  if (response.ok) {
    if(personal)noteUsage(personal.provider,response.headers?.get?.("x-hotseat-usage")??null);
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new RequestError("The service returned an unreadable response. Please try again.", "upstream");
    return data;
  }
  const error: Partial<ApiErrorBody> = data && typeof data === "object" ? data : {};
  const retry = Number(error.retryAfterSec ?? response.headers.get("retry-after"));
  const wait = Number.isFinite(retry) && retry > 0 ? Math.ceil(retry) : undefined;
  const fallback = response.status === 429 ? "Too many requests. Try again shortly."
    : response.status === 413 ? "The upload is too large. Try a smaller file."
    : response.status >= 500 ? "The service is temporarily unavailable. Please try again."
    : "The request failed. Try again.";
  const code = response.status === 429 ? "rate_limited" : response.status >= 500 ? "upstream" : "unknown";
  throw new RequestError(typeof error.message === "string" && error.message ? error.message : fallback,
    error.code ?? code, wait);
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

export function transcribeAudio(blob: Blob, signal?: AbortSignal, language="en") {
  const form = new FormData();
  const suffix = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm";
  form.set("audio", new File([blob], `answer.${suffix}`, { type: blob.type || "audio/webm" }));
  form.set("language",language);
  return request<Transcription>("/api/transcribe", form, false, signal);
}

export const reviewRetry = (input: RetryRequest) =>
  request<RetryFeedback>("/api/retry", JSON.stringify(input));
