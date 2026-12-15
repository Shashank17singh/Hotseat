import { test, expect, type Page } from "@playwright/test";

async function openLobby(page: Page) {
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Backend Engineer");
  await page.getByText("Typed answers only", { exact: true }).click();
  await page.getByText("3", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByRole("button", { name: "Begin interview" })).toBeVisible();
}

test("Maya downloads before the interview, plays real audio without device voices and reuses the cache", async ({ page }) => {
  test.setTimeout(210_000);
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", { value: undefined });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.buffer.sampleRate === 24000 && this.buffer.getChannelData(0).some((v) => Math.abs(v) > 0.01)) {
        sessionStorage.setItem("audible", String(Number(sessionStorage.getItem("audible")) + 1));
      }
      return original.apply(this, args);
    };
  });
  const files: string[] = [];
  page.on("request", (request) => {
    if (/\.(onnx\.gz|wasm(?:\.gz)?)$/.test(request.url())) files.push(new URL(request.url()).pathname);
  });
  await page.goto("/settings");
  expect(files).toEqual([]);
  await openLobby(page);
  const ready = page.getByText("English (India) voice ready", { exact: true });
  await expect(ready).toBeVisible({ timeout: 60_000 });
  expect(files.sort()).toEqual([
    ...["bert", "decoder", "reader", "writer_kv", "writer_mem"].map((name) => `/voice/v2/onnx/${name}.onnx.gz`),
    "/voice/v2/py/pyodide.asm.wasm.gz", "/voice/v2/vendor/ort/ort-wasm-simd-threaded.wasm.gz",
  ]);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Your turn", { timeout: 65_000 });
  expect(await page.evaluate(() => Number(sessionStorage.getItem("audible")))).toBeGreaterThanOrEqual(2);
  await page.reload();
  await expect(ready).toBeVisible({ timeout: 65_000 });
  expect(files).toHaveLength(7);
  await page.context().setOffline(true);
  await page.goto("/offline.html");
  await page.getByRole("button",{name:"Start offline interview"}).click();
  const previous = await page.evaluate(() => Number(sessionStorage.getItem("audible")));
  await page.getByRole("button",{name:"Read aloud"}).click();
  await expect.poll(() => page.evaluate(() => Number(sessionStorage.getItem("audible"))),{timeout:60000})
    .toBeGreaterThan(previous);
  await page.getByRole("button",{name:"Pause and save"}).click();
  await page.context().setOffline(false);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText(/Settings, saved API key and setup draft cleared/)).toBeVisible();
  expect(await page.evaluate(() => caches.has("hotseat-voice-v2"))).toBe(false);
});

test("turning off spoken questions avoids downloading the voice", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/voice/")) requests.push(request.url()); });
  await page.goto("/settings");
  await page.getByLabel(/Read questions aloud/).uncheck();
  await openLobby(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Your turn");
  expect(requests).toEqual([]);
});
