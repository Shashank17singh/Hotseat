import { expect, test } from "./silent";

const pair = "function solve(a, t) { const seen = new Map(); for(let i=0;i<a.length;i++){ if(seen.has(t-a[i])) return [seen.get(t-a[i]), i]; seen.set(a[i],i); } return []; }";
const staff = "SELECT team, count(name) FROM teams LEFT JOIN staff ON id=team_id GROUP BY team ORDER BY team;";

test("practice navigation shows only placement, resume defence and review", async ({ page }) => {
  await page.goto("/practice");
  const modes = page.getByRole("navigation", { name: "Practice modes" });
  await expect(modes.getByRole("link")).toHaveText(["Placement", "Resume defence", "Review"]);
});

test("placement interview runs both editors and reaches a local 15-question report and plan", async ({ page }) => {
  const ai: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/(turn|plan|report|progress)/.test(request.url())) ai.push(request.url());
  });
  await page.goto("/settings");
  await page.getByLabel("Read questions aloud").uncheck();
  await page.goto("/practice");
  await page.getByLabel(/Project from your/).fill("Hotseat");
  await page.getByRole("button", { name: "Start placement interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  const send = page.getByRole("button", { name: "Send answer" });
  for (const [solution, button, passed] of [[pair, "Run tests", "5 of 5 passed"], [staff, "Run query", "3 of 3 passed"]]) {
    await expect(page.getByRole("button", { name: button })).toBeVisible();
    await page.locator("#code").fill(solution);
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByText(passed)).toBeVisible({ timeout: 12000 });
    await send.click();
  }
  await expect(page.getByTestId("question")).toContainText("Hotseat");
  for (let i = 3; i <= 15; i++) {
    await expect(page.getByText("Question " + i + " of 15", { exact: true })).toBeVisible();
    await page.getByLabel("Your answer", { exact: true }).fill("I tested the approach using an example. Round " + i);
    await send.click();
  }
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
  await expect(page.locator("pre.code").first()).toContainText("new Map");
  await expect(page.locator(".self-check")).toHaveCount(13);
  for (const list of await page.locator(".self-check").all()) await list.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Save self-assessment" }).click();
  await expect(page.getByTestId("overall")).toContainText("35");
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "Interview readiness" })).toBeVisible();
  await expect(page.getByLabel("Readiness group").locator("option:checked")).toContainText("Placement");
  await page.getByText("Seven-day practice plan").click();
  await expect(page.locator(".ready-week li")).toHaveCount(7);
  expect(ai).toEqual([]);
});

test("standalone playgrounds handle errors, time limits, fresh state and small screens", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/practice?mode=javascript");
  const run = page.getByRole("button", { name: "Run tests" });
  await page.locator("#code").fill("function solve() { while(true) {} }");
  await run.click();
  await expect(page.getByText(/Time limit exceeded/)).toBeVisible({ timeout: 10000 });
  await page.locator("#code").fill(pair);
  await run.click();
  await expect(page.getByText("5 of 5 passed")).toBeVisible();
  await page.goto("/practice?mode=sql");
  // Both modes share #code. Wait for the SQL editor before changing the draft.
  const sql = page.getByRole("textbox", { name: /Solution.*SQLite/ });
  const query = page.getByRole("button", { name: "Run query" });
  await sql.fill("DELETE FROM staff;");
  await query.click();
  await expect(page.getByText(/Use a SELECT query/)).toBeVisible();
  await sql.fill(staff);
  await query.click();
  await expect(page.getByText("3 of 3 passed")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Cloud" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto("/practice?mode=javascript");
  await expect(page.getByRole("textbox", { name: /Solution.*JavaScript/ })).toHaveValue(pair);
  await page.goto("/practice?mode=sql");
  await expect(sql).toHaveValue(staff);
});

test("the remaining four exercises accept valid solutions", async ({ page }) => {
  for (const [mode, id, source, expected] of [
    ["javascript","window","function solve(s){let m=0;for(let i=0;i<s.length;i++){let t='';for(const c of s.slice(i)){if(t.includes(c))break;t+=c;m=Math.max(m,t.length)}}return m}", "5 of 5 passed"],
    ["javascript","balance","function solve(s){let t;do{t=s;s=s.replace('()','').replace('[]','').replace('{}','')}while(s!==t);return s?0:1}", "6 of 6 passed"],
    ["sql","salary","SELECT max(salary) FROM staff WHERE salary < (SELECT max(salary) FROM staff)", "3 of 3 passed"],
    ["sql","leaders","SELECT name,salary FROM staff s WHERE salary=(SELECT max(salary) FROM staff WHERE team_id=s.team_id) ORDER BY name", "3 of 3 passed"],
  ]) {
    await page.goto("/practice?mode=" + mode);
    await page.getByRole("combobox", { name: "Exercise" }).selectOption(id);
    await page.locator("#code").fill(source);
    await page.getByRole("button", { name: mode === "sql" ? "Run query" : "Run tests" }).click();
    await expect(page.getByText(expected)).toBeVisible();
  }
});
