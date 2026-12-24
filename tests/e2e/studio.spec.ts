import {test,expect,type Page} from "./silent";
import {readFile} from "node:fs/promises";
import {PDFDocument} from "pdf-lib";
import {deleteLocalPracticeData} from "./practice-actions";

const button=(page:Page,name:string)=>page.getByRole("button",{name,exact:true});
async function quiet(page:Page){
  await page.goto("/settings");
  await page.getByLabel("Read questions aloud").uncheck();
}
test("switching sets retains the skill, warns about a missing choice and labels duplicates",async({page})=>{
  await page.goto("/practice?company=hcltech");
  await page.getByLabel(/Question set/).selectOption("0");
  await page.getByLabel(/Custom round/).check();
  await button(page,"Clear topics").click();
  await page.getByLabel("Networking",{exact:true}).check();
  await page.getByLabel("Incident response",{exact:true}).check();
  await page.getByLabel(/Question set/).selectOption("1");
  await expect(page.getByLabel("Networking",{exact:true})).toBeChecked();
  await expect(page.getByLabel("Cloud computing",{exact:true})).not.toBeChecked();
  await expect(page.getByText(/deselected · Incident response/)).toBeVisible();
  await expect(page.getByLabel("Databases · Core question")).toBeVisible();
  await expect(page.getByLabel("Databases · Company scenario")).toBeVisible();
});
test("local job matching and saved rounds keep the posting out of storage",async({page})=>{
  await page.setViewportSize({width:360,height:780});
  await page.goto("/practice?company=hcltech");
  await page.getByText("Build from a job description").click();
  await page.getByLabel("Job description",{exact:true}).fill("SQL AWS networking and API development. ExampleOnly987654");
  await button(page,"Suggest questions").click();
  await expect(page.getByLabel("SQL questions")).toHaveValue("1");
  await expect(page.getByLabel("Networking",{exact:true})).toBeChecked();
  await page.getByText(/Round templates/).click();
  await page.getByLabel("Template name").fill("Placement drill");
  await button(page,"Save current round").click();
  await expect(button(page,"Load Placement drill")).toBeVisible();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("ExampleOnly987654");
  await page.goto("/practice");
  await page.getByText(/Round templates/).click();
  await button(page,"Load Placement drill").click();
  await expect(page.getByLabel("Company practice")).toHaveValue("hcltech");
  await expect(page.getByLabel("Networking",{exact:true})).toBeChecked();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await button(page,"Remove Placement drill").click();
  await expect(button(page,"Load Placement drill")).toHaveCount(0);
});
test("zero-credit constant answers, filters and preserved exercise on mobile",async({page})=>{
  await page.setViewportSize({width:360,height:740});
  await page.goto("/practice?mode=javascript");
  const exercise=page.getByRole("combobox",{name:"Exercise",exact:true});
  const search=page.getByRole("searchbox");
  for(const [term,id,output] of [["Power of two","powtwo","0"],["Primality","prime","0"],["Balance index","balanceidx","-1"]]){
    await search.fill(term);await expect(exercise).toHaveValue(id);await search.clear();
    await expect(exercise).toHaveValue(id);
    await page.locator("#code").fill("function solve(){return "+output+"}");
    await button(page,"Check all cases").click();
    await expect(page.getByText(/· 0\/100. Every input/)).toBeVisible({timeout:12000});
  }
  await page.getByRole("combobox",{name:"Difficulty",exact:true}).selectOption({label:"Hard"});
  await page.getByRole("combobox",{name:"Topic",exact:true}).selectOption({label:"Sorting"});
  await expect(exercise).toHaveValue("inversions");
  await button(page,"Insert ()").click();
  await expect(page.locator("#code")).toHaveValue(/\(\)/);
  for(const mode of ["python","java","cpp"]){
    await page.goto("/practice?mode="+mode);
    await expect(exercise.locator("option")).toHaveCount(54);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});
test("discussion runs locally and exports a readable PDF, settings survive reload",async({page})=>{
  await quiet(page);
  await page.getByLabel("Answer language").selectOption("auto");
  await page.reload();
  await expect(page.getByLabel("Answer language")).toHaveValue("auto");
  await page.goto("/practice");
  await page.getByLabel("Interview format").selectOption("discussion");
  await button(page,"Start group discussion").click();
  await button(page,"Begin interview").click();
  await expect(page.getByTestId("question")).toContainText("AI coding tools");
  await page.getByLabel("Your answer",{exact:true}).fill("मैं पहले manual review करता हूँ। I test the feature before merging.");
  await button(page,"Send answer").click();
  await expect(page.getByTestId("question")).toContainText("Asha");
  await button(page,"End early").click();
  await button(page,"End interview").click();
  await page.locator(".self-check input").first().check();
  await button(page,"Save self-assessment").click();
  const downloaded=page.waitForEvent("download",{timeout:18000});
  await button(page,"Download PDF").click();
  const file=await downloaded;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const doc=await PDFDocument.load(await readFile(await file.path()));
  expect(doc.getPageCount()).toBeGreaterThan(0);
  expect(doc.getTitle()).toContain("Software Engineer");
  await button(page,"Practise again").click();
  await expect(page.getByLabel("Interview format")).toHaveValue("discussion");
});
test("countdown, daily challenge and personal counters stay on the device",async({page})=>{
  await page.goto("/history");
  await page.getByLabel("Interview date").fill("2029-04-10");
  await page.reload();
  await expect(page.getByLabel("Interview date")).toHaveValue("2029-04-10");
  await page.getByRole("region",{name:"Preparation dashboard"}).getByRole("link").click();
  await expect(page.getByRole("button",{name:"Check all cases"})).toBeVisible();
  await deleteLocalPracticeData(page);
  await page.goto("/history");
  await expect(page.getByLabel("Interview date")).toHaveValue("");
});
