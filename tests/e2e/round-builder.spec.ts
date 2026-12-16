import { expect,test,type Page } from "./silent";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";

const btn=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const click=(p:Page,name:string)=>btn(p,name).click();
const pair="function solve(a,t){for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)if(a[i]+a[j]===t)return [i,j];return []}";
async function silent(p:Page) {
  await p.goto("/settings");
  await p.getByLabel("Read questions aloud").uncheck();
}
async function finish(p:Page) {
  await click(p,"End early");
  await click(p,"End interview");
  await click(p,"Save self-assessment");
  await expect(p.getByTestId("overall")).toBeVisible({timeout:15000});
}
async function placement(p:Page) {
  await p.goto("/practice?company=hcltech");
  await p.getByLabel(/Question set/).selectOption("0");
  await p.getByLabel(/Round difficulty/).selectOption("medium");
}
async function begin(p:Page) {
  await click(p,"Start placement interview");
  await click(p,"Begin interview");
  await expect(p.locator("#code")).toBeVisible();
}

test("partial attempts stay out of readiness and skips lead to the correct exercise",async({page})=>{
  await silent(page);
  await placement(page);
  await page.getByLabel(/Strict simulation/).check();
  await begin(page);
  await page.locator("#code").fill(pair);
  await finish(page);
  await expect(page.getByTestId("overall")).toHaveText("7");
  await expect(page.getByText(/Lowest assessed skill/)).toContainText("SQL · 0/100");
  await placement(page);
  await begin(page);
  await page.locator("#code").fill(pair);
  await click(page,"Send answer");
  await expect(btn(page,"Run query")).toBeVisible();
  await finish(page);
  await expect(page.getByText(/Partial round/)).toBeVisible();
  await expect(page.getByText(/Lowest assessed skill/)).toHaveCount(0);
  await page.goto("/history");
  await expect(page.getByText(/partial round is saved/)).toBeVisible();
  await expect(page.locator(".ready-numbers")).toHaveCount(0);
  const groups = page.getByLabel("Readiness group");
  await expect(groups.locator("option")).toHaveCount(2);
  await groups.selectOption({index:1});
  await expect(page.locator(".ready-numbers")).toContainText("7/100");
  await expect(page.locator(".ready-numbers")).not.toContainText("+93");
  await page.locator(".readiness-breakdown summary").click();
  await expect(page.getByText("1 of 15 answered",{exact:false})).toBeVisible();
});

test("custom SQL interview preserves settings and returns to its own exercise",async ({page})=>{
  await page.setViewportSize({width:360,height:800});
  await silent(page);
  await placement(page);
  await page.getByLabel(/Custom round/).check();
  await click(page,"Clear topics");
  await page.getByLabel("JavaScript questions").selectOption("0");
  await page.getByLabel("SQL questions").selectOption("0");
  await expect(btn(page,"Start placement interview")).toBeDisabled();
  await page.getByLabel("SQL questions").selectOption("1");
  await page.getByLabel(/Question set/).selectOption("1");
  await page.getByLabel(/Target role/).fill("Backend Engineer");
  await page.getByLabel(/Project from/).fill("Orders");
  await page.getByLabel(/Strict simulation/).check();
  await page.getByLabel(/Interview timer/).selectOption("15");
  await page.getByLabel(/Round difficulty/).selectOption("hard");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await begin(page);
  await expect(page.getByTestId("question")).toContainText("second highest");
  await page.locator("#code").fill("SELECT MAX(salary) FROM staff;");
  await finish(page);
  const report=page.url();
  await click(page,"Practise SQL");
  await expect(page.getByRole("combobox",{name:"Exercise",exact:true})).toHaveValue("salary");
  await page.goto(report);
  await click(page,"Practise again");
  await expect(page.getByLabel(/Custom round/)).toBeChecked();
  await expect(page.getByLabel(/Strict simulation/)).toBeChecked();
  await expect(page.getByLabel(/Project from/)).toHaveValue("Orders");
  await expect(page.getByLabel(/Target role/)).toHaveValue("Backend Engineer");
  await expect(page.getByLabel(/Company practice/)).toHaveValue("hcltech");
  await expect(page.getByLabel(/Round difficulty/)).toHaveValue("hard");
  await expect(page.getByLabel(/Interview timer/)).toHaveValue("15");
  await expect(page.getByLabel("JavaScript questions")).toHaveValue("0");
  await expect(page.getByLabel(/Question set/)).toHaveValue("1");
});

test("project deep dive keeps project details and asks about the result instead of the year",async({page})=>{
  await silent(page);
  await page.goto("/practice?mode=defence&project=1");
  await page.getByLabel("Project name").fill("Learning dashboard");
  await page.getByLabel("Technologies used").fill("Next.js, Supabase");
  await page.getByLabel("Feature you built").fill("Compare test scores");
  await click(page,"Start project interview");
  await click(page,"Begin interview");
  await expect(page.getByTestId("question")).toContainText("Learning dashboard");
  await page.getByLabel("Your answer",{exact:true}).fill("In 2025, I reduced latency by 40%.");
  await click(page,"Send answer");
  await expect(page.getByTestId("question")).toContainText("You mentioned 40%");
  await click(page,"End early");await click(page,"End interview");
  await page.locator(".self-check input").first().check();
  await click(page,"Save self-assessment");
  await click(page,"Practise again");
  await expect(page.getByLabel("Project name")).toHaveValue("Learning dashboard");
  await expect(page.getByLabel("Technologies used")).toHaveValue("Next.js, Supabase");
  await expect(page.getByLabel("Feature you built")).toHaveValue("Compare test scores");
});

test("changing plan length preserves matching tasks and edits from two tabs",async({page,context})=>{
  await silent(page);await placement(page);
  await page.getByLabel(/Strict simulation/).check();
  await begin(page);await page.locator("#code").fill(pair);await finish(page);
  await page.goto("/history");
  await page.locator(".ready-week summary").click();
  await page.getByLabel("Plan length").selectOption("30");
  await expect(page.locator(".ready-week li")).toHaveCount(30);
  const other=await context.newPage();
  await other.goto(page.url());
  await other.locator(".ready-week summary").click();
  await Promise.all([page.locator(".ready-week input").first().check(),other.locator(".ready-week input").nth(1).check()]);
  await expect(page.getByText("2 of 30 days complete")).toBeVisible();
  await page.locator(".ready-week input").nth(12).check();
  await expect(other.getByText("3 of 30 days complete")).toBeVisible();
  await page.getByLabel("Plan length").selectOption("14");
  await expect(other.getByText("2 of 14 days complete")).toBeVisible();
  await expect(other.locator(".ready-week input").nth(12)).not.toBeChecked();
});

test("older retries cannot replace a draft or reappear in a backup after deletion",async ({page,context})=>{
  await silent(page);await placement(page);await begin(page);
  await click(page,"Bookmark");await btn(page,"Bookmarked").waitFor();
  await page.goto("/practice?mode=review&filter=saved");
  await page.getByText("Retry",{exact:true}).click();
  await page.locator("#code").waitFor();
  const other=await context.newPage();
  await other.goto(page.url());await other.locator("#code").waitFor();
  await page.locator("#code").fill("first draft");
  await other.locator("#code").fill("stale edit");
  await expect(other.getByText(/Your draft changed/)).toBeVisible();
  await page.reload();await expect(page.locator("#code")).toHaveValue("first draft");
  await page.goto("/history");await click(page,"Delete");await click(page,"Delete");
  await expect(btn(page,"Delete")).toHaveCount(0);
  await other.locator("#code").fill("edit after deletion");
  await page.goto("/settings");
  const download=page.waitForEvent("download");await click(page,"Download my data");
  const zip=await JSZip.loadAsync(await readFile(await (await download).path()));
  const json=JSON.parse(await zip.file("hotseat.json")!.async("string"));
  expect(json.sessions).toEqual([]);
  expect(json.answerDrafts).toEqual([]);
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes("/retry/")))).toEqual([]);
});

test("search and check new JavaScript and SQL exercises on a phone",async({page})=>{
  await page.setViewportSize({width:360,height:800});
  for(const [mode,n,term,solution,total] of [
    ["javascript",54,"Value spread","function solve(x){return x.length?Math.max(...x)-Math.min(...x):0}",12],
    ["sql",48,"Gross order value","SELECT coalesce(sum(amount),0) FROM orders",6],
  ] as const){
    await page.goto("/practice?mode="+mode);
    await expect(page.getByRole("combobox",{name:"Exercise",exact:true}).locator("option")).toHaveCount(n);
    await page.getByRole("searchbox").fill(term);
    await expect(page.locator("#task-title")).toHaveText(term);
    await page.locator("#code").fill(solution);
    await click(page,"Check all cases");
    await expect(page.getByText(total+" of "+total+" tests passed",{exact:false})).toBeVisible({timeout:15000});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByRole("searchbox").fill("absent title");
    await expect(page.getByText(/No matching exercises/)).toBeVisible();
    await page.getByRole("searchbox").clear();
    await expect(page.getByRole("combobox",{name:"Exercise",exact:true}).locator("option")).toHaveCount(n);
  }
});
