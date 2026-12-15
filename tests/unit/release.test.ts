import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/account/route";
import { GET } from "@/app/api/health/sync/route";
import { checkConnection } from "@/lib/api-client";
import { placementPlan } from "@/lib/placement";
import { tracks, type Track } from "@/lib/rounds";
import { PlanSchema } from "@/lib/types";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("offers distinct original technical scenarios for each company while preserving the coding and project round", () => {
  const scripts = new Set<string>();
  for (const track of Object.keys(tracks) as Track[]) {
    const plan = PlanSchema.parse(placementPlan("Example project", 0, track));
    expect(plan.questions).toHaveLength(15);
    expect(plan.questions[2].question).toContain("Example project");
    expect(plan.questions.filter((item) => item.answerFormat === "code")).toHaveLength(2);
    scripts.add(plan.questions.slice(6, 10).map((question) => question.question).join());
  }
  expect(scripts.size).toBe(Object.keys(tracks).length);
});

function database() {
  vi.stubEnv("HOTSEAT_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("HOTSEAT_SUPABASE_KEY", "test-publishable");
  vi.stubEnv("HOTSEAT_SYNC_GATEWAY", "dummy");
}
function submit(body: object) {
  return POST(new Request("https://example.com/api/account", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}
const login = { op: "login", username: "test_student", proof: "f".repeat(64) };

it("keeps login data out of Postgres parameters and rejects plaintext passwords", async () => {
  database();
  const vault = "a".repeat(120);
  const rpc = vi.fn<(...args: [URL, RequestInit]) => Promise<Response>>().mockResolvedValue(Response.json({ state: "ok", vault }));
  vi.stubGlobal("fetch", rpc);
  expect((await submit({...login,password:"not-a-real-password"})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  const res = await submit(login);
  expect((await res.json()).vault).toBe(vault);
  expect(res.headers.get("Cache-Control")).toContain("no-store");
  const [url, init] = rpc.mock.calls[0];
  expect(url.pathname).toBe("/rest/v1/rpc/hotseat_account");
  expect(JSON.stringify(init)).not.toContain(login.proof);
  expect(JSON.stringify(init)).not.toContain(login.username);
});
it("reports invalid credentials without returning private database errors", async () => {
  database();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({state:"denied"}))
    .mockResolvedValueOnce(new Response("internal query", {status:500})));
  expect((await submit(login)).status).toBe(401);
  const down = await submit(login);
  expect(down.status).toBe(503);
  expect(await down.text()).toBe("{}");
});
it("serves a cached sync probe without disclosing infrastructure or reading a profile", async () => {
  database();
  const rpc = vi.fn().mockResolvedValue(Response.json(true));
  vi.stubGlobal("fetch", rpc);
  expect(await (await GET()).json()).toEqual({ sync:"available", checkedAt:expect.any(Number) });
  expect((await GET()).status).toBe(200);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[0][0].pathname).toBe("/rest/v1/rpc/hotseat_probe");
});
it("handles throttling and malformed responses without duplicating requests", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal("localStorage", { getItem: () => null });
  const server = vi.fn().mockResolvedValueOnce(new Response("wait", {status:429, headers:{"Retry-After":"12"}}))
    .mockResolvedValueOnce(new Response("broken"));
  vi.stubGlobal("fetch", server);
  await expect(checkConnection()).rejects.toMatchObject({ code:"rate_limited", retryAfterSec:12 });
  await expect(checkConnection()).rejects.toMatchObject({ code:"upstream" });
  expect(server).toHaveBeenCalledTimes(2);
});
