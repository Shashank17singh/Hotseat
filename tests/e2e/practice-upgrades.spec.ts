import { expect,test,type Page } from "./silent";

const button = (p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const pair = "function solve(a,t){const seen=new Map();for(let i=0;i<a.length;i++){if(seen.has(t-a[i]))return [seen.get(t-a[i]),i];seen.set(a[i],i)}return []}";
async function silent(page:Page) {
  await page.goto("/settings");
  await page.getByLabel("Read questions aloud").uncheck();
}
async function start(page:Page,strict=false) {
  await silent(page);
  await page.goto("/practice?company=hcltech");
  if (strict) await page.getByLabel(/Strict simulation/).check();
  await button(page,"Start placement interview").click();
  await button(page,"Begin interview").click();
}
async function end(page:Page) {
  await button(page,"End early").click();
  await button(page,"End interview").click();
  await expect(button(page,"Save self-assessment")).toBeVisible();
}
async function history(page:Page) {
  return page.evaluate(async ()=>{
    const db = await new Promise<IDBDatabase>(resolve=>{
      const request = indexedDB.open("hotseat-sessions");
      request.onsuccess = ()=>resolve(request.result);
    });
    const request = db.transaction("sessions").objectStore("sessions").getAll();
    db.close();
    return new Promise<{turns:unknown[],status:string}[]>(resolve=>{request.onsuccess=()=>resolve(request.result);});
  });
}

test("strict mode scores all slots and an older tab cannot overwrite or revive a report",async ({page,context})=>{
  await start(page,true);
  await page.locator("#code").fill(pair);
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("button",{name:/Show hint|Run tests|Ask Maya/})).toHaveCount(0);
  await button(page,"Send answer").click();
  await expect(page.getByText("Question 2 of 15",{exact:true})).toBeVisible();
  await expect.poll(async()=>(await history(page))[0].turns.length).toBeGreaterThan(0);
  const other = await context.newPage();
  await other.goto(page.url());
  await button(other,"Resume interview").click();
  await expect(other.locator("#code")).toBeVisible();
  await expect(button(other,"Run query")).toHaveCount(0);
  await end(page);
  await button(page,"Save self-assessment").click();
  await expect(page.getByTestId("overall")).toHaveText("7");
  await expect(page.getByText("10 of 10 tests passed.")).toBeVisible();
  await other.locator("#code").fill("SELECT 1;");
  await expect(other.getByText(/changed or was deleted in another tab/)).toBeVisible();
  expect((await history(page))[0].status).toBe("complete");
  await page.goto("/history");
  await button(page,"Delete").click();
  await button(page,"Delete").click();
  await expect.poll(()=>history(page)).toHaveLength(0);
  await other.locator("#code").fill("SELECT 2;");
  await other.reload();
  await expect(other.locator("#code")).toHaveCount(0);
  expect(await history(page)).toHaveLength(0);
});

test("SQL submission checks duplicate names beyond the three visible samples",async ({page})=>{
  await start(page);
  await button(page,"Skip").click();
  await expect(button(page,"Run query")).toBeVisible();
  await page.locator("#code").fill("SELECT team,COUNT(DISTINCT name) FROM teams LEFT JOIN staff ON id=team_id GROUP BY team ORDER BY team;");
  await button(page,"Run query").click();
  await expect(page.getByText("3 of 3 passed")).toBeVisible({timeout:12000});
  await button(page,"Send answer").click();
  await expect(page.getByText("Question 3 of 15",{exact:true})).toBeVisible();
  await end(page);
  await button(page,"Save self-assessment").click();
  await page.locator("#review-2 summary").click();
  await expect(page.getByText("5 of 6 tests passed.")).toBeVisible();
});

test("resume follow-ups use the answer locally and draft checklists and retries survive refresh",async ({page})=>{
  await silent(page);
  const requests:string[] = [];
  page.on("request",r=>{if (/\/api\/(plan|turn|report|resume)/.test(r.url())) requests.push(r.url());});
  await page.goto("/practice?mode=defence");
  await page.getByLabel(/Resume claims/).fill("Cut API latency by 40%");
  await button(page,"Start resume defence").click();
  await button(page,"Begin interview").click();
  await expect(page.getByTestId("question")).toContainText("baseline");
  await button(page,"Bookmark").click();
  await expect(button(page,"Bookmarked")).toBeVisible();
  const answer = page.getByLabel("Your answer",{exact:true});
  await answer.fill("I measured a 40% improvement.");
  await button(page,"Send answer").click();
  await expect(page.getByTestId("question")).toContainText("independently verify");
  await answer.fill("I compared the p95 over a week with the previous week.");
  await button(page,"Send answer").click();
  await expect(page.getByText("Question 2 of 3",{exact:true})).toBeVisible();
  await end(page);
  const first = page.locator(".self-check input").first();
  await first.check();
  await page.reload();
  await expect(first).toBeChecked();
  await button(page,"Save self-assessment").click();
  await expect(page.getByTestId("overall")).toBeVisible();
  expect(requests).toEqual([]);
  await page.goto("/practice?mode=review&filter=saved");
  await page.getByText("Retry",{exact:true}).click();
  await page.getByLabel("New answer").fill("Here is a second example.");
  await page.reload();
  await expect(page.getByLabel("New answer")).toHaveValue("Here is a second example.");
  await page.getByRole("link",{name:/Review list/}).click();
  await expect(page.getByLabel("Review list")).toHaveValue("Bookmarks");
});

test("a second coding tab requires an explicit choice before replacing another edit",async ({page,context})=>{
  const other = await context.newPage();
  for (const tab of [page,other]) {
    await tab.goto("/practice?mode=javascript");
    await expect(tab.locator("#code")).toHaveValue(/solve/);
  }
  await page.locator("#code").fill("first");
  await other.locator("#code").fill("second");
  await button(other,"Load saved code").click();
  await expect(other.locator("#code")).toHaveValue("first");
  await page.locator("#code").fill("third");
  await other.locator("#code").fill("fourth");
  await button(other,"Replace saved code").click();
  await page.reload();
  await expect(page.locator("#code")).toHaveValue("fourth");
});

test("backup restores reports and plans into another profile without changing preferences or newer drafts",async ({page,browser})=>{
  await start(page,true);
  await page.locator("#code").fill(pair);
  await end(page);
  await button(page,"Save self-assessment").click();
  await expect(page.getByTestId("overall")).toHaveText("7");
  await page.goto("/history");
  await page.locator(".ready-week summary").click();
  for (const n of [14,30]) {
    await page.getByLabel("Plan length").selectOption(String(n));
    await expect(page.locator(".ready-week li")).toHaveCount(n);
  }
  // Keep the save queued until this document exits. A checkmark shown just
  // before navigation must still reach the backup, even on a busy device.
  await page.waitForFunction(() => Object.keys(localStorage).some(key =>
    key.includes("/plan/") && JSON.parse(localStorage.getItem(key)!).days === 30));
  await page.evaluate(() => new Promise<void>(resolve => {
    const path = Object.keys(localStorage).find(key => key.includes("/plan/"))!;
    const lock = "hotseat/" + path.slice(path.indexOf("plan/"));
    void navigator.locks.request(lock, () => {
      resolve();
      return new Promise<void>(() => {});
    });
  }));
  await page.locator(".ready-week input").first().check();
  await page.goto("/practice?mode=javascript");
  await page.locator("#code").fill("archived");
  await page.goto("/settings");
  const downloading = page.waitForEvent("download");
  await button(page,"Download my data").click();
  const path = await (await downloading).path();
  const fresh = await browser.newPage({viewport:{width:360,height:800}});
  try {
    await fresh.goto(page.url());
    const input = fresh.getByLabel("Hotseat backup ZIP");
    await input.setInputFiles({name:"bad.zip",mimeType:"application/zip",buffer:Buffer.from("oops")});
    await expect(fresh.getByText(/Cannot read this backup/)).toBeVisible();
    await input.setInputFiles(path);
    await expect(fresh.getByText(/1 interview/)).toBeVisible();
    expect(await fresh.evaluate(async()=>(await indexedDB.databases()).some(db=>db.name==="hotseat-sessions"))).toBe(false);
    await button(fresh,"Restore missing data").click();
    await expect(fresh.getByText(/Restore complete/)).toBeVisible();
    await expect(fresh.getByLabel("Read questions aloud")).toBeChecked();
    await fresh.goto(new URL("/history",page.url()).href);
    await fresh.locator(".ready-week summary").click();
    await expect(fresh.getByText("1 of 30 days complete")).toBeVisible();
    await fresh.goto(new URL("/practice?mode=javascript",page.url()).href);
    await expect(fresh.locator("#code")).toHaveValue("archived");
    await fresh.locator("#code").fill("newer");
    await fresh.goto(page.url());
    await input.setInputFiles(path);
    await button(fresh,"Restore missing data").click();
    await expect(fresh.getByText(/No missing records/)).toBeVisible();
    expect(await history(fresh)).toHaveLength(1);
    await fresh.goto(new URL("/practice?mode=javascript",page.url()).href);
    await expect(fresh.locator("#code")).toHaveValue("newer");
  } finally {await fresh.close();}
});

test("offline strict mode keeps the timer and one-way navigation after restoring a draft",async ({page,context})=>{
  await page.goto("/settings");
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.goto("/offline.html");
  await page.getByLabel(/Strict simulation/).check();
  await context.setOffline(true);
  await button(page,"Start offline interview").click();
  await page.locator("#code").fill(pair);
  await button(page,"Next answer").click();
  await page.locator("#code").fill("SELECT 1;");
  await button(page,"Pause and save").click();
  await page.reload();
  await button(page,"Resume offline interview").click();
  await expect(page.locator("#code")).toHaveValue("SELECT 1;");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("button",{name:/^Back$|Show hint|Run query/})).toHaveCount(0);
  await button(page,"Next answer").click();
  for(let i=3;i<15;i++) await button(page,"Skip").click();
  await button(page,"Review answers").click();
  await expect(button(page,"Edit answers")).toHaveCount(0);
  await button(page,"Save offline report").click();
  await expect(page.getByText("Your score · 7/100")).toBeVisible({timeout:12000});
});
