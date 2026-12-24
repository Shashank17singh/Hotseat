import OpenAI, { APIConnectionError, APIError, toFile } from "openai";
import type { z } from "zod";
import { AI_PROVIDERS, usesBrowserCaptions, type ConnectionResult, type PersonalKey } from "../ai-access";
import { LIMITS } from "../types";
import type { Transcription } from "../types";
import {accountTokens} from "./token-usage";
import { ApiError } from "./errors";
import { mockCompletion, mockTranscript } from "./mock";

export type Task = "retry" | "profile" | "plan" | "turn" | "report" | "course" | "course_review" | "lesson" | "lesson_review" | "check";
type Tier = "fast" | "deep";

type Provider = {
  models: Record<Tier, string>;
} & (
  | { name: "groq" | "gemini" | "local" | "openai"; client: OpenAI }
  | { name: "anthropic"; key: string }
);

const TIMEOUT_MS = 45_000;

export function sharedCloudEnabled() {
  return process.env.HOTSEAT_SHARED_AI?.trim().toLowerCase() !== "false";
}

function providers(visitorKey?: PersonalKey, maxRetries = 1): Provider[] {
  // Personal-only integrations. No server credentials or user-provided endpoints.
  if (visitorKey?.provider === "openai") {
    const model = "gpt-5.4-mini";
    return [{
      name: "openai",
      client: new OpenAI({
        apiKey: visitorKey.key, baseURL: "https://api.openai.com/v1",
        organization: null, project: null, logLevel: "off",
        fetchOptions: { redirect: "error", cache: "no-store" }, maxRetries, timeout: TIMEOUT_MS,
      }),
      models: { fast: model, deep: model },
    }];
  }
  if (visitorKey?.provider === "anthropic") {
    const model = "claude-haiku-5-5";
    return [{ name: "anthropic", key: visitorKey.key, models: { fast: model, deep: model } }];
  }
  const local = process.env.HOTSEAT_LOCAL_MODEL?.trim();
  if (local && !visitorKey) {
    return [{
      name: "local",
      client: new OpenAI({ apiKey: "local", baseURL: "http://127.0.0.1:11434/v1", maxRetries: 0, timeout: TIMEOUT_MS }),
      models: { fast: local, deep: local },
    }];
  }
  const list: Provider[] = [];
  // A personal request must never acquire a second provider or a shared credential.
  const shared = !visitorKey && sharedCloudEnabled();
  const groqKey = visitorKey?.provider === "groq" ? visitorKey.key : shared && process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    list.push({
      name: "groq",
      client: new OpenAI({ apiKey: groqKey, baseURL: "https://api.groq.com/openai/v1", maxRetries, timeout: TIMEOUT_MS }),
      models: {
        fast: process.env.GROQ_MODEL_FAST || "openai/gpt-oss-20b",
        deep: process.env.GROQ_MODEL_DEEP || "openai/gpt-oss-120b",
      },
    });
  }
  const geminiKey = visitorKey?.provider === "gemini" ? visitorKey.key : shared && process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    list.push({
      name: "gemini",
      client: new OpenAI({
        apiKey: geminiKey,
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        maxRetries,
        timeout: TIMEOUT_MS,
      }),
      models: { fast: model, deep: model },
    });
  }
  return list;
}

export function isMock() {
  return process.env.LLM_PROVIDER === "mock";
}

export function hasServerKey() {
  return isMock() || Boolean(process.env.HOTSEAT_LOCAL_MODEL?.trim() ||
    (sharedCloudEnabled() && (process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim())));
}

export function parseJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new SyntaxError("No JSON object in the reply");
  return JSON.parse(raw.slice(start, end + 1));
}

function isRetryableElsewhere(error: unknown) {
  if (error instanceof APIConnectionError) return true;
  return error instanceof APIError && (error.status === 429 || (error.status ?? 0) >= 500);
}

function toApiError(error: unknown): ApiError {
  if (error instanceof APIError && (error.code === "insufficient_quota" || error.status === 402 ||
    (error.status === 400 && /credit balance/i.test(error.message)))) {
    return new ApiError("upstream", "Your API account has insufficient credit. Check billing with your provider.");
  }
  if (error instanceof APIError && error.status === 429) {
    const retryAfter = Number(error.headers?.get("retry-after") ?? 30);
    return new ApiError("rate_limited", "The AI service hit its rate limit.", Number.isFinite(retryAfter) ? retryAfter : 30);
  }
  if (error instanceof APIError && (error.status === 401 || error.status === 403 ||
    (error.status === 400 && /API_KEY_INVALID|API key not valid/i.test(error.message)))) {
    return new ApiError("no_key", "The AI service rejected the API key. Check it in Settings.");
  }
  if (error instanceof APIError && error.status === 404) {
    return new ApiError("upstream", "The configured model is unavailable. Check model access or choose another provider.");
  }
  return new ApiError("upstream", "The AI service did not respond. Try again.");
}

async function callModel(provider: Provider, tier: Tier, system: string, user: string, maxTokens: number, temperature?: number) {
  if (provider.name === "anthropic") {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${provider.key}`,
        "anthropic-version": "2026-10-21",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: provider.models[tier], max_tokens: maxTokens,
        system: `${system}\nReturn only one JSON object, with no Markdown or commentary.`,
        messages: [{ role: "user", content: user }],
        output_config: { effort: "low" },
      }),
    });
    if (!response.ok) {
      // Keep upstream bodies (which can quote the key or interview) out of errors and logs.
      const credit = response.status === 400 && /credit balance/i.test(await response.text());
      throw new APIError(credit ? 402 : response.status, {}, "Claude request failed", response.headers);
    }
    const result: { usage?:{input_tokens:number;output_tokens:number};content: { type: string; text?: string }[] } = await response.json();
    accountTokens(provider.models[tier],result.usage?.input_tokens,result.usage?.output_tokens);
    return result.content.filter((block) => block.type === "text").map((block) => block.text).join("");
  }

  const response = await provider.client.chat.completions.create({
    model: provider.models[tier],
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
    ...(provider.name === "groq" || provider.name === "openai" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
    ...(provider.name === "openai" ? { store: false } : temperature === undefined ? {} : { temperature }),
  });
  accountTokens(provider.models[tier],response.usage?.prompt_tokens,response.usage?.completion_tokens);
  return response.choices[0]?.message?.content ?? "";
}

export async function testConnection(apiKey?: PersonalKey): Promise<ConnectionResult> {
  if (!apiKey) throw new ApiError("no_key", "Enter a personal API key to test.");
  if (isMock()) throw new ApiError("invalid", "This demo uses simulated replies. Live key testing is disabled.");
  const [provider] = providers(apiKey, 0);
  try {
    const raw = await callModel(provider, "deep", "Return only the requested JSON object.", 'Reply with {"ok":true}.', 512);
    const result = parseJson(raw);
    if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) throw new SyntaxError();
    return { provider: apiKey.provider, model: provider.models.deep };
  } catch (error) {
    if (error instanceof SyntaxError) throw new ApiError("upstream", "The model replied without the expected JSON. Try again.");
    throw toApiError(error);
  }
}

export async function completeJson<S extends z.ZodType>(options: {
  task: Task;
  tier: Tier;
  system: string;
  user: string;
  schema: S;
  maxTokens: number;
  temperature?: number;
  apiKey?: PersonalKey;
}): Promise<z.output<S>> {
  const { task, tier, system, user, schema, maxTokens, temperature, apiKey } = options;

  if (isMock()) {
    return schema.parse(mockCompletion(task, user));
  }

  const available = providers(apiKey);
  if (available.length === 0) {
    throw new ApiError("no_key", "No AI key is configured. Add your API key in Settings.");
  }

  let lastError: unknown;
  for (const provider of available) {
    try {
      let prompt = user;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const raw = await callModel(provider, tier, system, prompt, maxTokens, temperature);
        try {
          return schema.parse(parseJson(raw));
        } catch (problem) {
          lastError = problem;
          prompt = `${user}\n\nYour previous reply was not valid. Return only one JSON object in the requested shape.`;
        }
      }
    } catch (error) {
      lastError = error;
      if (!isRetryableElsewhere(error)) throw toApiError(error);
    }
  }
  // Only the kind of failure is logged, because messages can quote resume text back.
  console.warn(`AI ${task} failed:`, lastError instanceof APIError ? lastError.status : lastError instanceof Error ? lastError.name : "unknown");
  throw toApiError(lastError);
}

// Asking Whisper to keep disfluencies matters: without this prompt it tidies away the fillers we measure.
const VERBATIM_PROMPT = "Umm, let me think, uh, I mean, you know, so, hmm, kind of, sort of.";
const NO_SPEECH_LIMIT = 0.6;
// Whisper's stock output for silence. Its no-speech score does not reliably flag these, and none is an answer.
const SILENCE_PHRASES = new Set([
  "thankyou", "thankyouverymuch", "thanks", "thanksforwatching", "thankyouforwatching",
  "you", "bye", "byebye", "ok", "okay", "hmm", "um", "uh", "pleasesubscribe",
]);

const speechKey = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// On silence Whisper tends to invent text, often by repeating its own prompt back.
export function spokenText(result: { text: string; segments?: { text: string; no_speech_prob: number }[] }) {
  const text = result.segments
    ? result.segments.filter((s) => s.no_speech_prob < NO_SPEECH_LIMIT).map((s) => s.text).join("").trim()
    : result.text.trim();
  const key = speechKey(text);
  if (!key || SILENCE_PHRASES.has(key)) return "";
  return key.length >= 8 && speechKey(VERBATIM_PROMPT).includes(key) ? "" : text;
}

export async function transcribe(audio: File, apiKey?: PersonalKey, language:"en"|"hi"|"auto"="en"): Promise<Transcription> {
  if (apiKey && usesBrowserCaptions(apiKey.provider)) {
    throw new ApiError("no_key", `${AI_PROVIDERS[apiKey.provider].name} interviews use browser captions. Review the captions or type your answer.`);
  }
  if (isMock()) return mockTranscript();

  const key = apiKey ? apiKey.key : sharedCloudEnabled() && !process.env.HOTSEAT_LOCAL_MODEL?.trim() && process.env.GROQ_API_KEY?.trim();
  if (!key) {
    throw new ApiError("no_key", "Speech transcription needs a Groq key. Add one in Settings, or type your answer.");
  }
  const client = new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1", maxRetries: 1, timeout: TIMEOUT_MS });
  try {
    const result = await client.audio.transcriptions.create({
      file: await toFile(audio, audio.name || "answer.webm", { type: audio.type }),
      model: process.env.GROQ_MODEL_STT || "whisper-large-v3-turbo",
      ...(language==="en"?{prompt:VERBATIM_PROMPT,language:"en"}:language==="hi"?{language:"hi"}:{}),
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
    });
    const text = spokenText(result);
    if (!text) return { text };
    const segments = result.segments
      ?.filter((segment) => segment.no_speech_prob < NO_SPEECH_LIMIT && Number.isFinite(segment.start) && segment.start >= 0 && segment.text.trim())
      .slice(0, LIMITS.transcriptSegments)
      .map((segment) => ({ start: segment.start, text: segment.text.trim().slice(0, LIMITS.transcriptSegmentChars) }));
    return { text, segments };
  } catch (error) {
    throw toApiError(error);
  }
}
