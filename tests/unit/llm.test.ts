import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJson, parseJson, spokenText, transcribe } from "@/lib/server/llm";
import { GET as health } from "@/app/api/health/route";
import { POST as connect } from "@/app/api/connection/route";
import { POST as plan } from "@/app/api/plan/route";
import { config, question } from "./fixtures";
import type { PersonalKey } from "@/lib/ai-access";

const schema = z.object({ answer: z.string() });
const call = (apiKey?: PersonalKey) =>
  completeJson({ task: "turn", tier: "fast", system: "s", user: "u", schema, maxTokens: 10, apiKey });

function completion(content: string) {
  return new Response(
    JSON.stringify({ id: "1", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

const failure = (status: number) => new Response(JSON.stringify({ error: { message: "no" } }), { status, headers: { "content-type": "application/json", "retry-after": "0" } });

const fetchMock = vi.fn<typeof fetch>();
const hosts = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("LLM_PROVIDER", "");
  vi.stubEnv("HOTSEAT_LOCAL_MODEL", "");
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("HOTSEAT_SHARED_AI", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ["groq", "easy", "Our background worker records each order and sends a confirmation. How would you design it to handle failures and ensure each order is processed exactly once?"],
  ["gemini", "medium", "How would you design this worker queue to ensure that every confirmation is sent exactly once, even if the worker crashes midway through a task?"],
] as const)("scopes a %s %s delivery guarantee down to the selected level", async (provider, difficulty, prompt) => {
  const first = { ...question(1), question: prompt, competency: "Order processing", signals: ["Guarantees exactly-once processing"] };
  const routine = { ...question(2), question: "What status would you check on an order before sending its confirmation?" };
  fetchMock.mockImplementation(async () => completion(JSON.stringify({
    greeting: "Welcome to the interview.", questions: [first, routine, question(3)],
  })));
  const result = await plan(new Request("http://test/api/plan", {
    method: "POST", headers: { ["x-" + provider + "-key"]: "personal" },
    body: JSON.stringify({ config: { ...config, difficulty, type: "technical" } }),
  }));
  expect(result.status).toBe(200);
  const { questions } = await result.json();
  expect(questions[0]).toMatchObject({ id: first.id, competency: first.competency });
  expect(questions[0].question).not.toBe(prompt);
  expect(questions[0].signals).not.toEqual(first.signals);
  expect(questions[1]).toEqual(routine);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(["groq", "gemini"])("raises shallow %s questions in one call while retaining concrete cases and code", async provider => {
  const hard = { ...question(2), question: "A worker dies after writing a receipt but before acknowledging the job. How would you prevent double billing on replay?" };
  const code = { ...question(3), answerFormat: "code", question: "Implement a bounded queue with constant-time reads and writes." };
  fetchMock.mockImplementation(async () => completion(JSON.stringify({
    greeting: "Welcome to your interview.",
    questions: [{ ...question(1), competency: "API design", question: "What is idempotency?", signals: ["Definition"] }, hard, code],
  })));
  const result = await plan(new Request("http://test/api/plan", {
    method: "POST", headers: { ["x-" + provider + "-key"]: "personal" },
    body: JSON.stringify({ config: { ...config, difficulty: "bar_raiser", seniority: "lead", type: "technical" } }),
  }));
  expect(result.status).toBe(200);
  const { questions } = await result.json();
  expect(questions[0].question).not.toBe("What is idempotency?");
  expect(questions[0].question).toMatch(/idempotency/i);
  expect(questions[0].signals).not.toContain("Definition");
  expect(questions.slice(1)).toEqual([hard, code]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(["easy", "medium", "hard", "bar_raiser"])("keeps repeated AI prompts distinct on %s in one request per round", async difficulty => {
  const focusSkill = "Query planning";
  fetchMock.mockImplementation(async () => completion(JSON.stringify({
    greeting: "Welcome to your interview.",
    questions: Array.from({ length: 20 }, (_, i) => ({ ...question(i + 1), competency: focusSkill, question: "What is indexing?" })),
  })));
  let avoid: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await plan(new Request("http://test/api/plan", {
      method: "POST", headers: { "x-groq-key": "personal" },
      body: JSON.stringify({ config: { ...config, difficulty, focusSkill, questionCount: 20 }, avoid }),
    }));
    expect(result.status).toBe(200);
    const { questions } = await result.json();
    avoid = questions.map((q: { question: string }) => q.question);
    expect(new Set(avoid).size).toBe(20);
    expect(fetchMock).toHaveBeenCalledTimes(attempt);
  }
});

describe("connection test", () => {
  const probe = (headers: Record<string, string>) => connect(new Request("http://test/api/connection", {
    method: "POST", headers, body: "untrusted content",
  }));

  it.each(["groq", "gemini"])("uses one %s planning call and returns only the provider and model", async (provider) => {
    vi.stubEnv("GROQ_MODEL_DEEP", "deep");
    vi.stubEnv("GEMINI_MODEL", "flash");
    fetchMock.mockImplementation(async () => completion('{"ok":true,"extra":"do not echo"}'));
    const result = await probe({ [`x-${provider}-key`]: "personal" });
    expect(await result.json()).toEqual({ provider, model: provider === "gemini" ? "flash" : "deep" });
    expect(hosts()).toEqual([provider === "gemini" ? "generativelanguage.googleapis.com" : "api.groq.com"]);
    const init = fetchMock.mock.calls[0][1];
    expect(String(init?.body)).not.toContain("untrusted content");
    expect(String(init?.body)).not.toContain("personal");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer personal");
  });

  it("defaults Gemini to the model verified for interview access", async () => {
    vi.stubEnv("GEMINI_MODEL", "");
    fetchMock.mockImplementation(async () => completion('{"ok":true}'));
    const response = await probe({ "x-hotseat-provider": "gemini", "x-gemini-key": "visitor" });
    expect(await response.json()).toEqual({ provider: "gemini", model: "gemini-3.5-flash-lite" });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).model).toBe("gemini-3.5-flash-lite");
  });

  it("rejects missing personal credentials and never reports a mock as connected", async () => {
    vi.stubEnv("GROQ_API_KEY", "shared");
    expect((await probe({})).ok).toBe(false);
    vi.stubEnv("LLM_PROVIDER", "mock");
    expect((await probe({ "x-groq-key": "personal" })).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("redacts a failed Google key check and does not fall back to shared credentials", async () => {
    vi.stubEnv("GROQ_API_KEY", "shared");
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: { message: "API key not valid: secretvalue" } }),
      { status: 400, headers: { "content-type": "application/json" } }));
    const response = await probe({ "x-gemini-key": "secretvalue" });
    const data = await response.json();
    expect(data.code).toBe("no_key");
    expect(JSON.stringify(data)).not.toContain("secretvalue");
    expect(hosts()).toEqual(["generativelanguage.googleapis.com"]);
  });
});

for (const [provider, model, url, key] of [
  ["openai", "gpt-5.4-mini", "https://api.openai.com/v1/chat/completions", "sk-proj-test"],
  ["anthropic", "claude-haiku-5-5", "https://api.anthropic.com/v1/messages", "sk-ant-api03-test"],
] as const) {
  const headers = { "x-hotseat-provider": provider, [`x-${provider}-key`]: key };
  const probe = () => connect(new Request("http://test/api/connection", { method: "POST", headers, body: "private input" }));
  const reply = (text: string) => provider === "openai" ? completion(text) :
    Response.json({ content: [{ type: "thinking", thinking: "private" }, { type: "text", text }] });

  describe(`personal ${provider}`, () => {
    beforeEach(() => {
      vi.stubEnv("GROQ_API_KEY", "shared");
      vi.stubEnv("GEMINI_API_KEY", "shared-google");
      vi.stubEnv("HOTSEAT_LOCAL_MODEL", "local-test");
      vi.stubEnv("OPENAI_BASE_URL", "https://example.invalid");
      vi.stubEnv("OPENAI_PROJECT_ID", "owner");
    });

    it("tests one request on the chosen model and returns only its identity", async () => {
      fetchMock.mockResolvedValueOnce(reply('{"ok":true,"extra":"secret"}'));
      expect(await (await probe()).json()).toEqual({ provider, model });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [target, init] = fetchMock.mock.calls[0];
      expect(String(target)).toBe(url);
      expect(init?.redirect).toBe("error");
      expect(init?.cache).toBe("no-store");
      const outgoing = new Headers(init?.headers);
      expect(outgoing.get("authorization")).toBe("Bearer " + key);
      expect(outgoing.has("openai-project")).toBe(false);
      expect(String(init?.body)).not.toContain(key);
      expect(String(init?.body)).not.toContain("private input");
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe(model);
      if (provider === "anthropic") {
        expect(outgoing.get("anthropic-version")).toBe("2026-10-21");
        expect(body.system).toContain("JSON");
        expect(body.messages).toEqual([{ role: "user", content: 'Reply with {"ok":true}.' }]);
        expect(body.max_tokens).toBe(512);
      } else {
        expect(body).toMatchObject({ store: false, max_completion_tokens: 512, response_format: { type: "json_object" } });
      }
    });

    it("plans an interview and repairs invalid responses without changing providers", async () => {
      fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ greeting: "Welcome to your interview.", questions: [question(1), question(2), question(3)] })))
        .mockResolvedValueOnce(reply('{"wrong":"shape"}')).mockResolvedValueOnce(reply('{"answer":"ok"}'));
      const response = await plan(new Request("http://test/api/plan", { method: "POST", headers, body: JSON.stringify({ config }) }));
      expect(response.status).toBe(200);
      expect((await response.json()).questions).toHaveLength(3);
      await expect(call({ provider, key })).resolves.toEqual({ answer: "ok" });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      for (const [target, init] of fetchMock.mock.calls) {
        expect(String(target)).toBe(url);
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + key);
        expect(JSON.parse(String(init?.body))).not.toHaveProperty("temperature");
      }
    });

    it.each([[401, "no_key"], [429, "rate_limited"], [503, "upstream"]] as const)("redacts HTTP %i and does not try a shared key", async (status, code) => {
      fetchMock.mockResolvedValueOnce(Response.json({ error: { message: key } }, { status }));
      const data = await (await probe()).json();
      expect(data.code).toBe(code);
      expect(JSON.stringify(data)).not.toContain(key);
      expect(hosts()).toEqual([new URL(url).hostname]);
    });

    it("never forwards a recording or key to a transcription service", async () => {
      await expect(transcribe(new File(["audio"], "answer.webm"), { provider, key })).rejects.toMatchObject({ code: "no_key" });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
}

describe("parseJson", () => {
  it("reads JSON wrapped in a code fence", () => {
    expect(parseJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it("throws when there is no object", () => {
    expect(() => parseJson("sorry")).toThrow();
  });
});

describe("completeJson", () => {
  it("uses only the local endpoint when configured even if other keys exist", async () => {
    vi.stubEnv("HOTSEAT_LOCAL_MODEL", "local-test");
    vi.stubEnv("GROQ_API_KEY", "unused");
    fetchMock.mockResolvedValueOnce(completion('{"answer":"local"}'));
    expect(await call()).toEqual({ answer: "local" });
    expect(hosts()).toEqual(["127.0.0.1"]);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).model).toBe("local-test");
  });
  it("passes temperature through only when one is set", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    fetchMock.mockImplementation(async () => completion('{"answer":"ok"}'));
    await completeJson({ task: "plan", tier: "deep", system: "s", user: "u", schema, maxTokens: 10, temperature: 0.9 });
    await call();
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0].temperature).toBe(0.9);
    expect(bodies[1].temperature).toBeUndefined();
  });

  it("reports a missing key clearly", async () => {
    await expect(call()).rejects.toMatchObject({ code: "no_key", status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls Groq with the visitor's key", async () => {
    fetchMock.mockImplementation(async () => completion('{"answer":"ok"}'));
    await expect(call({ provider: "groq", key: "gsk_visitor" })).resolves.toEqual({ answer: "ok" });
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer gsk_visitor");
    expect(hosts()).toEqual(["api.groq.com"]);
  });

  it("asks again when the reply does not match the schema", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    fetchMock.mockResolvedValueOnce(completion('{"wrong":1}')).mockResolvedValueOnce(completion('{"answer":"fixed"}'));
    await expect(call()).resolves.toEqual({ answer: "fixed" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up with an upstream error after a second bad reply", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    fetchMock.mockImplementation(async () => completion("not json"));
    await expect(call()).rejects.toMatchObject({ code: "upstream" });
  });

  it("falls back to Gemini when Groq is rate limited", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "g");
    fetchMock.mockImplementation(async (url) =>
      String(url).includes("groq") ? failure(429) : completion('{"answer":"from gemini"}'),
    );
    await expect(call()).resolves.toEqual({ answer: "from gemini" });
    expect(hosts().at(-1)).toBe("generativelanguage.googleapis.com");
  }, 20_000);

  it("does not spend the deployment's Gemini quota on a visitor's key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "g");
    fetchMock.mockImplementation(async () => failure(429));
    await expect(call({ provider: "groq", key: "gsk_visitor" })).rejects.toMatchObject({ code: "rate_limited", status: 429 });
    expect(new Set(hosts())).toEqual(new Set(["api.groq.com"]));
  }, 20_000);

  it("routes personal Gemini requests exclusively to Google, even with local and shared access", async () => {
    vi.stubEnv("HOTSEAT_LOCAL_MODEL", "test-model");
    vi.stubEnv("GROQ_API_KEY", "shared");
    vi.stubEnv("GEMINI_API_KEY", "shared-google");
    vi.stubEnv("GEMINI_MODEL", "gemini-test");
    fetchMock.mockImplementation(async () => completion('{"answer":"ok"}'));
    await expect(call({ provider: "gemini", key: "visitor" })).resolves.toEqual({ answer: "ok" });
    expect(hosts()).toEqual(["generativelanguage.googleapis.com"]);
    const init = fetchMock.mock.calls[0][1];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer visitor");
    expect(JSON.parse(String(init?.body)).model).toBe("gemini-test");
  });

  it("never borrows shared quota after a personal Gemini rate limit", async () => {
    vi.stubEnv("GROQ_API_KEY", "shared");
    vi.stubEnv("GEMINI_API_KEY", "shared-google");
    fetchMock.mockImplementation(async () => failure(429));
    await expect(call({ provider: "gemini", key: "visitor" })).rejects.toMatchObject({ code: "rate_limited" });
    expect(new Set(hosts())).toEqual(new Set(["generativelanguage.googleapis.com"]));
    for (const [, init] of fetchMock.mock.calls) expect(new Headers(init?.headers).get("authorization")).toBe("Bearer visitor");
  });

  for (const provider of ["groq", "gemini"] as const) {
    it.each([401, 503, "invalid JSON", "timeout"] as const)("keeps all " + provider + " attempts on the visitor key after %s", async (error) => {
      vi.stubEnv("GROQ_API_KEY", "owner-groq");
      vi.stubEnv("GEMINI_API_KEY", "owner-gemini");
      fetchMock.mockImplementation(async () => {
        if (error === "timeout") throw new DOMException("No response", "TimeoutError");
        return typeof error === "number" ? failure(error) : completion("not JSON");
      });
      await expect(call({ provider, key: "visitor" })).rejects.toMatchObject({
        code: error === 401 ? "no_key" : "upstream",
      });
      expect(new Set(hosts())).toEqual(new Set([provider === "groq" ? "api.groq.com" : "generativelanguage.googleapis.com"]));
      for (const [, init] of fetchMock.mock.calls) {
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer visitor");
      }
    });
  }

  it("can disable shared chat and transcription while allowing visitors' own credentials", async () => {
    vi.stubEnv("HOTSEAT_SHARED_AI", "false");
    vi.stubEnv("GROQ_API_KEY", "shared");
    vi.stubEnv("GEMINI_API_KEY", "shared-google");
    expect(await health().json()).toMatchObject({ serverKey: false, transcription: false });
    await expect(call()).rejects.toMatchObject({ code: "no_key" });
    await expect(transcribe(new File(["audio"], "answer.webm"))).rejects.toMatchObject({ code: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockImplementation(async () => completion('{"answer":"ok"}'));
    await expect(call({ provider: "gemini", key: "visitor" })).resolves.toEqual({ answer: "ok" });
  });

  it("does not fall back on a bad key, and says so", async () => {
    vi.stubEnv("GROQ_API_KEY", "bad");
    vi.stubEnv("GEMINI_API_KEY", "g");
    fetchMock.mockImplementation(async () => failure(401));
    await expect(call()).rejects.toMatchObject({ code: "no_key" });
    expect(new Set(hosts())).toEqual(new Set(["api.groq.com"]));
  });

  it("never touches the network in mock mode", async () => {
    vi.stubEnv("LLM_PROVIDER", "mock");
    const result = await completeJson({
      task: "turn", tier: "fast", system: "s", user: "Main question: part 1", maxTokens: 10,
      schema: z.object({ action: z.string() }),
    });
    expect(result.action).toBe("follow_up");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("spokenText", () => {
  it.each(["42", "हिंदी में उत्तर", "東京", "C#", "3.5%"])("keeps short or non-English speech %s", (text) => {
    expect(spokenText({ text })).toBe(text);
  });
  it("drops segments Whisper marks as probably not speech", () => {
    const segments = [
      { text: " I built the cache.", no_speech_prob: 0.02 },
      { text: " Thanks for watching!", no_speech_prob: 0.93 },
    ];
    expect(spokenText({ text: "I built the cache. Thanks for watching!", segments })).toBe("I built the cache.");
  });

  it("returns nothing for pure silence", () => {
    expect(spokenText({ text: "Thank you.", segments: [{ text: " Thank you.", no_speech_prob: 0.97 }] })).toBe("");
  });

  it("treats Whisper repeating its own prompt as silence", () => {
    const text = "Umm, let me think, uh, I mean, you know.";
    expect(spokenText({ text, segments: [{ text, no_speech_prob: 0.1 }] })).toBe("");
  });

  it.each(["Thank you.", "Thanks for watching!", "you", "Bye."])("treats Whisper's stock silence output %s as silence", (text) => {
    expect(spokenText({ text, segments: [{ text, no_speech_prob: 0.1 }] })).toBe("");
  });

  it("keeps an answer that merely contains those words", () => {
    const text = "Thank you. I rebuilt the importer.";
    expect(spokenText({ text, segments: [{ text, no_speech_prob: 0.1 }] })).toBe(text);
  });

  it("keeps real answers that contain fillers", () => {
    const text = "Um, I mean, I rebuilt the importer, you know.";
    expect(spokenText({ text, segments: [{ text, no_speech_prob: 0.05 }] })).toBe(text);
  });

  it("copes with a reply that has no segments", () => {
    expect(spokenText({ text: " hello " })).toBe("hello");
  });
});

describe("transcribe", () => {
  const audio = new File([new Uint8Array([1, 2, 3])], "answer.webm", { type: "audio/webm" });

  it("keeps local AI mode from sending recordings to a shared cloud provider", async () => {
    vi.stubEnv("HOTSEAT_LOCAL_MODEL", "model");
    vi.stubEnv("GROQ_API_KEY", "unused");
    await expect(transcribe(audio)).rejects.toMatchObject({ code: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("needs a Groq key because Gemini is not wired for speech", async () => {
    vi.stubEnv("GEMINI_API_KEY", "g");
    await expect(transcribe(audio)).rejects.toMatchObject({ code: "no_key" });
  });

  it("never forwards Gemini credentials or recordings to Groq", async () => {
    vi.stubEnv("GROQ_API_KEY", "shared");
    await expect(transcribe(audio, { provider: "gemini", key: "visitor" })).rejects.toMatchObject({ code: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps personal Groq transcription retries on the same key", async () => {
    vi.stubEnv("GROQ_API_KEY", "owner");
    vi.stubEnv("GEMINI_API_KEY", "owner-google");
    fetchMock.mockImplementation(async () => failure(429));
    await expect(transcribe(audio, { provider: "groq", key: "visitor" })).rejects.toMatchObject({ code: "rate_limited" });
    const calls = fetchMock.mock.calls.filter(([url]) => String(url).startsWith("https://"));
    expect(calls.length).toBeGreaterThan(0);
    for (const [url, init] of calls) {
      expect(new URL(String(url)).hostname).toBe("api.groq.com");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer visitor");
    }
  });

  it("sends the audio to Groq Whisper and asks it to keep fillers", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({
      text: " hello",
      segments: [{ start: 0.5, text: " hello", no_speech_prob: 0.1 }, { start: 3, text: " bye", no_speech_prob: 0.99 }],
    }), { headers: { "content-type": "application/json" } }));
    await expect(transcribe(audio)).resolves.toEqual({ text: "hello", segments: [{ start: 0.5, text: "hello" }] });
    // The SDK probes FormData support with a data: URL before the real request.
    const sent = fetchMock.mock.calls.find(([url]) => String(url).includes("api.groq.com"));
    expect(String(sent?.[0])).toContain("/openai/v1/audio/transcriptions");
    const body = sent?.[1]?.body as FormData;
    expect(body.get("model")).toBe("whisper-large-v3-turbo");
    expect(body.get("response_format")).toBe("verbose_json");
    expect(body.get("timestamp_granularities[]")).toBe("segment");
    expect(String(body.get("prompt"))).toContain("Umm");
  });
});
