import { expect, test, type Page } from "./silent";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";

const button = (page:Page, name:string) => page.getByRole("button",{name, exact:true});

test("an offline interview runs local code, resumes a draft, scores and appears in history", async ({page, context}) => {
  await page.setViewportSize({width:360,height:800});
  await page.goto("/settings");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto("/offline.html");
  await page.getByLabel("Practice track").selectOption("hcltech");
  await page.getByLabel("Project (optional)").fill("Offline demo");
  await button(page,"Start offline interview").click();
  await page.locator("#code").fill("function solve(){ return []; }");
  await button(page,"Run tests").click();
  await expect(page.getByText("1 of 5 passed")).toBeVisible({timeout:12000});
  await button(page,"Next answer").click();
  await page.locator("#code").fill("SELECT 1;");
  await button(page,"Run query").click();
  await expect(page.getByText("0 of 3 passed")).toBeVisible({timeout:12000});
  await button(page,"Next answer").click();
  await expect(page.locator(".prompt")).toContainText("Offline demo");
  await page.getByLabel("Your answer").fill("I built a reporting dashboard.");
  await button(page,"Pause and save").click();
  await page.reload();
  await button(page,"Resume offline interview").click();
  await expect(page.getByLabel("Your answer")).toHaveValue("I built a reporting dashboard.");
  await button(page,"Next answer").click();
  for(let n=4; n<15; n++) await button(page,"Skip").click();
  await button(page,"Review answers").click();
  await expect(page.getByText(/12 skipped/)).toBeVisible();
  await page.getByRole("checkbox").first().check();
  await button(page,"Save offline report").click();
  await expect(page.getByText("Your score · 3/100")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.setOffline(false);
  await page.goto("/history");
  await expect(page.getByRole("link",{name:"Software Engineer",exact:true})).toBeVisible();
  await page.goto("/settings");
  const saved = page.waitForEvent("download");
  await button(page,"Download my data").click();
  const archive = await JSZip.loadAsync(await readFile(await (await saved).path()));
  const data = JSON.parse(await archive.file("hotseat.json")!.async("string"));
  expect(data.sessions[0].report.overall).toBe(3);
  expect(data.sessions[0].turns[2].answer).toBe("I built a reporting dashboard.");
  expect(data.offlineDrafts).toEqual([]);
  expect(data.sessions[0].report.questions[0].score).toBe(20);
  expect(data.sessions[0].report.questions[1].score).toBe(0);
});

test("encrypted reviews reach another opted-in browser without a full report or API credentials", async ({page,browser}) => {
  const beta = await browser.newPage();
  const account = {name:"Learner", username:"sample_user", space:crypto.randomUUID(), code:"hs1_"+"a".repeat(43)};
  let entry = {version:crypto.randomUUID(),ciphertext:""};
  let updates = 0;
  const base = new URL((await page.goto("/settings"))!.url()).origin;
  const signIn = async (target:Page) => {
    await target.goto(base+"/settings");
    await target.evaluate(async user => {
      localStorage.setItem("hotseat.sync.v1",JSON.stringify(user));
      const bytes = Uint8Array.from(atob(user.code.slice(4)+"="),c=>c.charCodeAt(0));
      const key = await crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode("[]"));
      return btoa(String.fromCharCode(...iv,...new Uint8Array(encrypted)));
    },account).then(value => { if (!entry.ciphertext) entry.ciphertext=value; });
    await target.route("**/api/health/sync", r => r.fulfill({json:{sync:"available"}}));
    await target.route("**/api/progress", r => {
      const input = r.request().postDataJSON();
      expect(JSON.stringify(input)).not.toMatch(/private retry|sample_user|hs1_/);
      if (input.op === "replace") {
        if (input.version !== entry.version) return r.fulfill({status:409,json:{}});
        updates++;
        entry={version:crypto.randomUUID(),ciphertext:input.ciphertext};
      }
      return r.fulfill({json:entry});
    });
    await target.reload();
    await expect(target.locator("#account")).toContainText("@sample_user");
  };
  try {
    await signIn(page);
    await page.goto("/practice");
    await button(page,"Start placement interview").click();
    await button(page,"Begin interview").click();
    await button(page,"Bookmark").click();
    await expect(button(page,"Bookmarked")).toBeVisible();
    await page.goto("/practice?mode=review&filter=saved");
    await page.getByText("Retry",{exact:true}).click();
    await page.locator("#code").fill("// private retry");
    await button(page,"Review new answer").click();
    await button(page,"Save retry").click();
    await expect(page.getByText(/Retry saved/)).toBeVisible();
    expect(updates).toBe(0);
    await page.goto("/settings");
    await button(page,"Enable review sync").click();
    await expect(page.getByText(/retries are up to date/)).toBeVisible();
    expect(updates).toBe(1);
    await signIn(beta);
    await button(beta,"Enable review sync").click();
    await expect(beta.getByText(/retries are up to date/)).toBeVisible();
    await beta.goto(base+"/practice?mode=review&filter=saved");
    await beta.getByText("Retry",{exact:true}).click();
    await beta.getByText("Compare previous answers").click();
    await expect(beta.getByText("// private retry",{exact:true})).toBeVisible();
    await expect(beta.getByText("Open original report")).toHaveCount(0);
    await beta.goto(base+"/settings");
    const save = beta.waitForEvent("download");
    await button(beta,"Download my data").click();
    const zip = await JSZip.loadAsync(await readFile(await (await save).path()));
    const data = await zip.file("hotseat.json")!.async("string");
    expect(data).toContain("private retry");
    expect(data).not.toContain(account.code);
    expect(data).not.toContain(account.space);
    await button(beta,"Delete all my data").click();
    await expect(button(beta,"Delete everything")).toBeDisabled();
    await beta.getByLabel(/confirm permanent account deletion/).fill(account.username);
    await expect(button(beta,"Delete everything")).toBeEnabled();
    await button(beta,"Keep them").click();
    await beta.goto(base+"/practice?mode=review&filter=saved");
    await beta.getByText("Retry",{exact:true}).click();
    await button(beta,"Remove saved review").click();
    await button(beta,"Confirm removal").click();
    await expect.poll(() => updates).toBeGreaterThan(1);
    await button(page,"Sync reviews now").click();
    await expect(button(page,"Sync reviews now")).toBeEnabled();
    await page.goto("/practice?mode=review&filter=saved");
    await expect(page.getByText(/Use Bookmark during an interview/)).toBeVisible();
    await page.getByLabel("Review list").selectOption("Retried");
    await expect(page.getByText(/No questions in this list yet/)).toBeVisible();
  } finally { await beta.close(); }
});

test("a connected device warns during a sync outage and clears the warning on reconnect", async ({page}) => {
  let available = false;
  await page.route("**/api/health/sync", r => r.fulfill({
    status:available ? 200 : 503, json:{sync:available ? "available" : "unavailable"},
  }));
  await page.addInitScript(() => localStorage.setItem("hotseat.sync.v1","hs1_"+"a".repeat(43)));
  await page.goto("/");
  const banner = page.getByText(/Sync is unavailable. Keep practising/);
  await expect(banner).toBeVisible();
  available = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(banner).toHaveCount(0);
});
