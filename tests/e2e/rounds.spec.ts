import { expect, test, type Page } from "./silent";

const button = (page:Page,name:string) => page.getByRole("button",{name,exact:true});
async function openOffline(page:Page) {
  await page.goto("/settings");
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.goto("/offline.html");
  await expect(button(page,"Start offline interview")).toBeEnabled();
}

test("standalone drafts survive a refresh per language, never restoring consent", async ({page}) => {
  await page.goto("/practice?mode=javascript");
  await page.locator("#code").fill("function solve(){return 42}");
  await page.goto("/practice?mode=python");
  await page.locator("#code").fill("def solve(a,b): return []");
  await page.locator(".lab-consent input").check();
  await page.reload();
  await expect(page.locator("#code")).toHaveValue("def solve(a,b): return []");
  await expect(page.locator(".lab-consent input")).not.toBeChecked();
  await page.goto("/practice?mode=javascript");
  await expect(page.locator("#code")).toHaveValue("function solve(){return 42}");
  await button(page,"Reset code").click();
  await page.reload();
  await expect(page.locator("#code")).not.toHaveValue("function solve(){return 42}");
});

test("independent offline tabs keep both drafts and reject concurrent changes to a shared draft", async ({page,context}) => {
  await openOffline(page);
  const other = await context.newPage();
  await other.goto("/offline.html");
  await expect(button(other,"Start offline interview")).toBeEnabled();
  await context.setOffline(true);
  for (const [tab,text] of [[page,"one"],[other,"two"]] as const) {
    await button(tab,"Start offline interview").click();
    await tab.locator("#code").fill(text);
    await button(tab,"Pause and save").click();
    await expect(button(tab,"Resume offline interview")).toBeVisible();
  }
  await page.reload();
  await expect(page.getByLabel("Saved interviews").locator("option")).toHaveCount(2);
  await page.getByLabel("Saved interviews").selectOption({index:1});
  await button(page,"Resume offline interview").click();
  await expect(page.locator("#code")).toHaveValue("one");
  await other.reload();
  await other.getByLabel("Saved interviews").selectOption({index:1});
  await button(other,"Resume offline interview").click();
  await expect(other.locator("#code")).toHaveValue("one");
  await page.locator("#code").fill("first edit");
  await button(page,"Pause and save").click();
  await expect(button(page,"Resume offline interview")).toBeVisible();
  await other.locator("#code").fill("second edit");
  await button(other,"Save a separate copy").click();
  await button(other,"Pause and save").click();
  await expect(button(other,"Resume offline interview")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Saved interviews").locator("option")).toHaveCount(3);
});

test("deadline survives reload, submits the last draft and uses tests instead of a coding checklist", async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  await page.goto("/settings");
  await page.getByLabel("Read questions aloud").uncheck();
  await page.goto("/practice?company=hcltech");
  await page.getByLabel("Interview timer").selectOption("15");
  await button(page,"Start placement interview").click();
  await button(page,"Begin interview").click();
  await page.locator("#code").fill("function solve(){return 'wrong'}");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>(resolve => {
      const req = indexedDB.open("hotseat-sessions");
      req.onsuccess = () => resolve(req.result);
    });
    const request = db.transaction("sessions").objectStore("sessions").getAll();
    db.close();
    return new Promise(resolve => { request.onsuccess = () => resolve(!!request.result[0]?.answerDraft?.code); });
  });
  await page.addInitScript(()=>{ const now = Date.now; Date.now = () => now()+16*60000; });
  await page.reload();
  await expect(page.getByText(/Time is up/)).toBeVisible();
  await expect(page.locator("pre.code")).toContainText("wrong");
  await expect(page.locator(".self-check")).toHaveCount(0);
  await button(page,"Save self-assessment").click();
  await expect(page.getByTestId("overall")).toContainText("0");
  await expect(page.getByText("0 of 10 tests passed.")).toBeVisible();
  await page.goto("/history");
  await page.getByLabel("Company breakdown").selectOption("hcltech");
  await expect(page.getByRole("link",{name:"Practise this track"})).toHaveAttribute("href","/practice?company=hcltech");
  await page.goto("/practice?company=hcltech");
  await button(page,"Start placement interview").click();
  await expect(page.getByText("Untimed · easy")).toBeVisible();
});

test("offline scores queue until connectivity returns without leaving the offline page", async ({page,context}) => {
  await openOffline(page);
  await page.evaluate(()=>localStorage.setItem("hotseat.sync.v1","hs1_"+"a".repeat(43)));
  let requests=0;
  await page.route("**/api/progress",route=>{
    requests++;
    return route.fulfill({status:503,json:{}});
  });
  await context.setOffline(true);
  await button(page,"Start offline interview").click();
  for(let i=1;i<15;i++) await button(page,"Skip").click();
  await button(page,"Review answers").click();
  await button(page,"Save offline report").click();
  await expect(page.getByText("Your score · 0/100")).toBeVisible();
  const before = requests;
  await context.setOffline(false);
  await expect.poll(()=>requests).toBeGreaterThan(before);
  expect(page.url()).toContain("/offline.html");
});

test("a rewritten retry must be assessed again", async ({page}) => {
  await page.goto("/settings");
  await page.getByLabel("Read questions aloud").uncheck();
  await page.goto("/practice");
  await button(page,"Start placement interview").click();
  await button(page,"Begin interview").click();
  await button(page,"Skip").click();
  await expect(button(page,"Run query")).toBeVisible();
  await button(page,"Skip").click();
  await expect(page.getByTestId("question")).toContainText("Walk me through");
  await button(page,"Bookmark").click();
  await expect(button(page,"Bookmarked")).toBeVisible();
  await page.goto("/practice?mode=review&filter=saved");
  await page.getByText("Retry",{exact:true}).click();
  await page.getByLabel("New answer").fill("My first answer");
  await button(page,"Review new answer").click();
  await page.locator(".retry-check input").first().check();
  await button(page,"Edit answer").click();
  await page.getByLabel("New answer").fill("A different answer");
  await button(page,"Review new answer").click();
  await expect(page.locator(".retry-check input:checked")).toHaveCount(0);
});

test("a paused offline timer still expires and locks the submitted code", async ({page,context}) => {
  await openOffline(page);
  await context.setOffline(true);
  await page.getByLabel("Interview timer").selectOption("15");
  await button(page,"Start offline interview").click();
  await page.locator("#code").fill("function solve(){return []}");
  await expect(page.getByRole("timer")).toBeVisible();
  await button(page,"Pause and save").click();
  await expect(button(page,"Resume offline interview")).toBeVisible();
  await page.addInitScript(()=>{ const now = Date.now; Date.now = () => now()+16*60000; });
  await page.reload();
  await button(page,"Resume offline interview").click();
  await expect(page.getByText(/Time is up/)).toBeVisible();
  await expect(button(page,"Edit answers")).toHaveCount(0);
  await button(page,"Save offline report").click();
  await expect(page.getByText("Your score · 1/100")).toBeVisible();
  await context.setOffline(false);
  await page.goto("/history");
  await expect(page.locator(".ready-meter strong").first()).toHaveText("0/100");
  await page.getByRole("link",{name:"Due today"}).click();
  await expect(page.getByLabel("Review list")).toHaveValue("Due today");
  await expect(page.getByText("Retry",{exact:true})).toHaveCount(15);
});
