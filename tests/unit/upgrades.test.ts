import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as admin } from "@/app/api/admin/route";
import { POST as recovery } from "@/app/api/recovery/route";
import { POST as retry } from "@/app/api/retry/route";
import { program, remoteTasks, runRemote } from "@/lib/remote-lab";
import { tasks } from "@/lib/lab";

const database = vi.fn();
beforeEach(() => {
  database.mockReset();
  vi.stubGlobal("fetch", database);
  vi.stubEnv("HOTSEAT_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("HOTSEAT_SUPABASE_KEY", "test-publishable");
  vi.stubEnv("HOTSEAT_SYNC_GATEWAY", "test-gateway");
  vi.stubEnv("LLM_PROVIDER", "mock");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const submit = (data: object, site = "same-origin") => new Request("https://example.com/api/", {
  method: "POST", body: JSON.stringify(data),
  headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site, "x-hotseat-provider":"shared" },
});
const fields = { username: "test_person", token: "a".repeat(64) };
const issue = { ...fields, op:"issue", proof:"b".repeat(64), owner:"c".repeat(64), box:"z".repeat(120) };

it("blocks cross-site and unexpected recovery fields before calling the gateway", async () => {
  expect((await recovery(submit(issue,"cross-site"))).status).toBe(403);
  expect((await recovery(submit({...issue,password:"plaintext"}))).status).toBe(400);
  expect((await recovery(submit({...fields,op:"reset"}))).status).toBe(400);
  expect(database).not.toHaveBeenCalled();
});
it("keeps username, token and proofs out of the recovery RPC", async () => {
  database.mockResolvedValueOnce(Response.json({state:"ok", expires:"2027-04-01T00:00:00+00:00"}));
  const response = await recovery(submit(issue));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  for (const secret of [issue.owner, issue.proof, issue.token, issue.username])
    expect(JSON.stringify(database.mock.calls[0])).not.toContain(secret);
});
it("handles invalid codes and concurrent progress without leaking data", async () => {
  database.mockResolvedValueOnce(Response.json({state:"denied", box:issue.box}))
    .mockResolvedValueOnce(Response.json({state:"conflict"}));
  const denied = await recovery(submit({...fields, op:"open"}));
  expect(denied.status).toBe(401);
  expect(await denied.json()).toEqual({});
  expect((await recovery(submit({op:"reset", ...fields, proof:issue.proof, owner:issue.owner,
    version:crypto.randomUUID(), copy:issue.box, vault:issue.box}))).status).toBe(409);
});
it("requires a ticket and returns only aggregate fields for the dashboard", async () => {
  const code = "d".repeat(32);
  expect((await admin(submit({}))).status).toBe(400);
  const data = { accounts:3, protected:2, groups:4, bytes:1024, daily:Array(30).fill(
    { day:"2026-12-15", registrations:0, writes:1, resets:0 }) };
  database.mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(Response.json({...data, secret:"private"}));
  expect((await admin(submit({code}))).status).toBe(401);
  const res = await admin(submit({code}));
  expect(await res.json()).toEqual(data);
  expect(JSON.stringify(database.mock.calls)).not.toContain(code);
  expect(res.headers.get("Cache-Control")).toContain("no-store");
});
it("restricts retry payloads to one answer and its rubric", async () => {
  const data = { question:"Explain an index.", competency:"SQL", format:"spoken", criteria:[], answer:"A lookup structure." };
  expect((await retry(submit({...data, resume:"private"}))).status).toBe(400);
  expect((await retry(submit({...data, answer:" "}))).status).toBe(400);
  expect((await (await retry(submit(data))).json()).score).toBe(72);
});
it("builds one unsaved submission per exercise and refuses local tasks", () => {
  expect(remoteTasks).toHaveLength(162);
  expect(new Set(remoteTasks.map(t => t.id)).size).toBe(162);
  for (const task of remoteTasks) {
    const payload = program(task, task.starter);
    expect(payload.save).toBe(false);
    expect(payload.code.match(/solve\(/g)).toHaveLength(task.cases.length + 1);
  }
  expect(() => program(tasks[0], "")).toThrow();
});
it("compares output per test and rejects unexpected print statements", async () => {
  database.mockResolvedValueOnce(Response.json({status:"0", program_output:"[0, 1]\n[]\n[]\n[]\n[]\n"}))
    .mockResolvedValueOnce(Response.json({status:"0", program_output:"debug\n"}));
  const run = () => runRemote(remoteTasks[0], "example", new AbortController().signal);
  expect((await run()).map(r => r.passed)).toEqual([true,false,false,false,true]);
  expect(database.mock.calls[0][1].credentials).toBe("omit");
  await expect(run()).rejects.toThrow("Unexpected output");
});
