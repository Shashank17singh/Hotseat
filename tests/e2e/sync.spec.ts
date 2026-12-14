import { expect, test } from "./silent";
import type { Route } from "@playwright/test";

test("only opted-in encrypted summaries follow a device code, including practice recommendations", async ({ page, browser }) => {
  let entry: { ciphertext: string; version: string } | undefined;
  let calls = 0;
  let conflict = true;
  let proof = "";
  const api = async (route: Route) => {
    calls++;
    const request = route.request().postDataJSON();
    expect(JSON.stringify(request)).not.toMatch(/private-test|Backend Engineer|Indexing|hs1_/);
    expect(request.proof).toMatch(/^[a-f0-9]{64}$/);
    if (request.op === "create") proof = request.proof;
    if (proof !== request.proof) return route.fulfill({ status: 404, json: {} });
    if (request.op === "replace" && conflict) {
      conflict = false;
      return route.fulfill({ status: 409, json: {} });
    }
    if (request.ciphertext) entry = { ciphertext: request.ciphertext, version: crypto.randomUUID() };
    if (request.op === "delete") entry = undefined;
    return route.fulfill({ json: entry ?? {} });
  };
  await page.route("**/api/progress", api);
  await page.goto("/history");
  await expect(page.getByText("No interviews yet")).toBeVisible();
  await page.goto("/settings");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("hotseat-sessions");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("sessions", "readwrite");
        for (const score of [40, 60]) {
          const id = crypto.randomUUID();
          tx.objectStore("sessions").put({
            id, createdAt: Date.now() + score, status: "complete",
            config: { role: "Backend Engineer", seniority: "junior", difficulty: "medium", type: "mixed", jobDescription: "private-test" },
            profile: { name: "private-test" },
            plan: { questions: [{ id: "q", competency: "Indexing", question: "private-test" }] },
            turns: [{ questionId: "q", answer: "private-test" }],
            report: { overall: score, questions: [{ id: "q", assessed: true, score, whatToImprove: "private-test" }] },
          }, id);
        }
        tx.oncomplete = () => { req.result.close(); resolve(); };
      };
    });
  });
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Enable sync" }).click();
  const code = await page.getByLabel("Private sync code").inputValue();
  expect(code).toMatch(/^hs1_[\w-]{43}$/);
  await page.getByRole("button", { name: "Hide code" }).click();
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText("Device summaries synced.")).toBeVisible();
  expect(conflict).toBe(false);
  const other = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await other.route("**/api/progress", api);
    await other.goto("/settings");
    await other.getByRole("button", { name: "Use a sync code" }).click();
    await other.getByLabel("Sync code from your other device").fill(code);
    await other.getByRole("button", { name: "Connect device" }).click();
    await expect(other.getByText("Device connected.")).toBeVisible();
    await other.getByLabel("Suggest focus skills from past interviews").check();
    await other.goto("/history");
    await expect(other.getByRole("heading", { name: "Synced progress" })).toBeVisible();
    await expect(other.getByText("Indexing 60/100")).toBeVisible();
    await other.goto("/setup");
    await other.getByLabel("Role you are applying for").fill("Backend Engineer");
    await expect(other.getByText("Suggested practice: Indexing")).toBeVisible();
    await other.goto("/settings");
    await other.getByRole("button", { name: "Delete synced data" }).click();
    await other.getByRole("button", { name: "Confirm cloud deletion" }).click();
    await expect(other.getByText("Synced data deleted.")).toBeVisible();
    expect(entry).toBeUndefined();
  } finally { await other.close(); }
});

test("a sync outage leaves guests in control", async ({ page }) => {
  await page.route("**/api/progress", (route) => route.abort());
  await page.goto("/settings");
  await page.getByRole("button", { name: "Enable sync" }).click();
  await expect(page.getByText(/Could not sync/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("hotseat.sync.v1"))).toBeNull();
  await page.goto("/history");
  await expect(page.getByText("No interviews yet")).toBeVisible();
});

test("a missing remote copy disconnects a stale device and keeps its local work", async ({ page }) => {
  await page.route("**/api/progress", (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto("/settings");
  await page.evaluate(() => {
    localStorage.setItem("hotseat.sync.v1", "hs1_" + "a".repeat(43));
    localStorage.setItem("hotseat.settings", JSON.stringify({ speechRate: 1.2 }));
  });
  await page.reload();
  await expect(page.getByText(/synced copy was deleted/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("hotseat.sync.v1"))).toBeNull();
  await expect(page.getByRole("slider")).toHaveValue("1.2");
});

test("device-only removal works during a cloud outage", async ({ page }) => {
  await page.route("**/api/progress", (route) => route.abort());
  await page.goto("/settings");
  await page.evaluate(() => {
    localStorage.setItem("hotseat.sync.v1", "hs1_" + "a".repeat(43));
    localStorage.setItem("hotseat.retry.local", JSON.stringify({ action: "delete" }));
  });
  await page.reload();
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete on this device only" }).click();
  await expect(page.getByText(/setup draft cleared/)).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hotseat.")))).toEqual([]);
});

test("failed deletes retry on reconnect without publishing other local history", async ({ page }) => {
  let offline = false;
  let ciphertext = "";
  let writes = 0;
  await page.route("**/api/progress", async (route) => {
    const input = route.request().postDataJSON();
    if (offline) return route.abort();
    if (input.ciphertext) { writes++; ciphertext = input.ciphertext; }
    await route.fulfill({ json: { version: crypto.randomUUID(), ciphertext } });
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Enable sync" }).click();
  await expect(page.getByLabel("Private sync code")).toBeVisible();
  offline = true;
  await page.evaluate(() => {
    localStorage.setItem("hotseat.retry.old", JSON.stringify({ action: "delete", revision: "test" }));
    window.dispatchEvent(new Event("online"));
  });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("hotseat.sync.issue"))).toContain("retry");
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => page.evaluate(() => localStorage.getItem("hotseat.retry.old"))).toBeNull();
  expect(writes).toBe(2);
});
