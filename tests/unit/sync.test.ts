import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/progress/route";
import { suggestedFocus } from "@/lib/progress";
import { buildReport } from "@/lib/score";
import { courseSummary, interviewSummary, recentSummaries } from "@/lib/summaries";
import { connect, currentCode, newCode, syncedProgress } from "@/lib/sync";
import { config, question, session, turn } from "./fixtures";

describe("private progress summaries", () => {
  const report = buildReport({
    summary: "private notes", strengths: [], improvements: [], competencies: [], nextSteps: [],
    questions: [{ id: "q1", score: 42, whatWorked: "", whatToImprove: "private feedback", betterAnswer: "" }],
  }, [question(1)], [turn(1)]);
  const completed = session({ status: "complete", config: { ...config, jobDescription: "private description", company: "private employer" },
    turns: [turn(1, { answer: "private answer", code: "private code" })], report });
  const row = interviewSummary(completed)!;

  it("omits drafts and excludes free-form input and feedback", () => {
    expect(interviewSummary(session())).toBeUndefined();
    expect(JSON.stringify(row)).not.toMatch(/private|Question number/);
    expect(row.skills).toEqual([{ label: "Problem solving", score: 42 }]);
  });

  it("combines comparable scores without counting a mirrored interview twice", () => {
    expect(suggestedFocus([completed], config, [row])).toBeUndefined();
    expect(suggestedFocus([completed], config, [row, { ...row, id: "elsewhere" }]))
      .toEqual({ label: "Problem solving", count: 2, average: 42 });
  });

  it("limits each category and keeps the newest course update", () => {
    const course = courseSummary({ id: "lesson", updatedAt: 8, createdAt: 1, title: "Databases",
      request: { seniority: "junior", jobDescription: "private posting" }, skills: [], progress: {}, lessons: {} });
    const rows = recentSummaries([...Array.from({ length: 100 }, (_, i) => ({ ...row, date: i, id: String(i) })),
      course, { ...course, date: 4 }]);
    expect(rows).toHaveLength(61);
    expect(rows.at(-1)).toEqual(course);
    expect(JSON.stringify(course)).not.toContain("private");
  });
});

describe("device pairing", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("allows extra time to create and join a group, then restores the normal sync timeout", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const requests: [string, number][] = [];
    let ciphertext = "";
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const index = timeout.mock.results.findIndex((result) => result.value === init.signal);
      requests.push([body.op, timeout.mock.calls[index][0]]);
      if (body.op === "create") ciphertext = body.ciphertext;
      return Response.json({ ciphertext, version: "test" });
    });

    const code = newCode();
    await connect(code, []);
    storage.clear(); // The second browser has no saved code.
    await connect(code);
    expect(currentCode()).toBe(code);
    expect(await syncedProgress()).toEqual([]);
    expect(requests).toEqual([["create", 25_000], ["load", 25_000], ["load", 12_000]]);
  });
});

describe("progress endpoint", () => {
  const proof = "a".repeat(64);
  async function call(body: object) {
    vi.stubEnv("HOTSEAT_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("HOTSEAT_SUPABASE_KEY", "public-test");
    vi.stubEnv("HOTSEAT_SYNC_GATEWAY", "secret-test");
    return POST(new Request("https://example.test/api/progress", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }));
  }
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("rejects extra fields, arbitrary ownership, short proofs and oversized data before storage", async () => {
    const store = vi.fn();
    vi.stubGlobal("fetch", store);
    for (const data of [{ op: "load", proof: "bad" }, { op: "delete", proof, owner: "someone" },
      { op: "create", proof, ciphertext: "a".repeat(131073) }, { op: "load", proof, answers: [] }]) {
      expect((await call(data)).status).toBe(400);
    }
    expect(store).not.toHaveBeenCalled();
  });

  it("checks the version on writes and reports a stale update without leaking credentials", async () => {
    const version = crypto.randomUUID();
    const store = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>().mockResolvedValue(Response.json([]));
    vi.stubGlobal("fetch", store);
    const response = await call({ op: "replace", proof, version, ciphertext: "a".repeat(48) });
    expect(response.status).toBe(409);
    const [url, request] = store.mock.calls[0];
    expect(url.searchParams.get("version")).toBe("eq." + version);
    expect(request.method).toBe("PATCH");
    expect(url.toString()).not.toContain(proof);
    expect(await response.text()).toBe("{}");
  });
});
