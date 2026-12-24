import { expect, test } from "./silent";
import { createRequire } from "node:module";

const resolve = createRequire(process.cwd() + "/package.json").resolve;

test("account sign-in isolates guest practice and accepts only the correct secret", async ({page}) => {
  let packet: { proof: string; vault: string; initial: string } | undefined;
  const password = "Example-only-passphrase-43";
  await page.route("**/api/account", async (route) => {
    const data = route.request().postDataJSON();
    expect(route.request().postData()).not.toContain(password);
    expect(route.request().postData()).not.toContain("hs1_");
    expect(route.request().postData()).not.toContain("Sample student");
    if (data.op === "register") packet = data;
    if (!packet || data.proof !== packet.proof) return route.fulfill({status:401, json:{}});
    return route.fulfill({json:{vault:packet.vault}});
  });
  await page.route("**/api/progress", route => route.fulfill({ json:{ version:"version", ciphertext:packet?.initial } }));
  await page.goto("/practice");
  await page.getByLabel("Target role").fill("Guest only role");
  await page.getByRole("button", {name:"Start placement interview"}).click();
  await page.getByRole("button", {name:"Begin interview"}).waitFor();
  await page.goto("/settings");
  await page.getByRole("button", {name:"Create account",exact:true}).click();
  const form = page.locator("#account");
  await form.locator('[name="name"]').fill("Sample student");
  await form.locator('[name="username"]').fill("Sample_student");
  await form.locator('[name="password"]').fill(password);
  await form.locator('[name="confirm"]').fill(password + "1");
  await form.getByText("Create my account").click();
  await expect(form.getByRole("alert")).toContainText("do not match");
  await form.locator('[name="confirm"]').fill(password);
  await form.getByText("Create my account").click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByText("No interviews yet")).toBeVisible();
  await expect(page.getByText("Guest only role")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(password);
  await page.goto("/settings");
  await expect(form).toContainText("Sample student");
  await form.getByText("Sign out", {exact:true}).click();
  await page.waitForFunction(() => !localStorage.getItem("hotseat.sync.v1"));
  await page.goto("/history");
  await expect(page.getByText("Guest only role")).toBeVisible();
  await page.goto("/settings");
  await form.locator('[name="username"]').fill("sample_student");
  await form.locator('[name="password"]').fill(password + "2");
  await form.getByText("Sign in to Hotseat").click();
  await expect(form.getByRole("alert")).toContainText("Check your username");
  await form.locator('[name="password"]').fill(password);
  await form.getByText("Sign in to Hotseat").click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByText("No interviews yet")).toBeVisible();
});

test("a placement bookmark can be retried and compared without changing the report", async ({page}) => {
  await page.goto("/practice?company=hcltech");
  await expect(page.getByLabel("Company practice")).toHaveValue("hcltech");
  await page.getByRole("button",{name:"Start placement interview"}).click();
  await page.getByRole("button",{name:"Begin interview"}).click();
  await page.getByRole("button",{name:"Bookmark",exact:true}).click();
  await expect(page.getByRole("button",{name:"Bookmarked"})).toBeVisible();
  await page.getByRole("button",{name:"Skip",exact:true}).click();
  await expect(page.getByRole("button",{name:"Run query"})).toBeVisible();
  await page.getByRole("button",{name:"End early"}).click();
  await page.getByRole("button",{name:"End interview",exact:true}).click();
  await page.getByRole("button",{name:"Save self-assessment"}).click();
  await expect(page.getByTestId("overall")).toContainText("0");
  await page.goto("/practice?mode=review&filter=saved");
  await expect(page.getByRole("heading",{name:"Review questions"})).toBeVisible();
  await expect(page.getByText("Original 0/100")).toBeVisible();
  await page.getByText("Retry",{exact:true}).click();
  await page.getByRole("textbox",{name:/Solution.*JavaScript/}).fill("function solve(a) { return a.length === 1 ? [1,2] : [0,1] }");
  await page.getByRole("button",{name:"Review new answer"}).click();
  await expect(page.getByText(/Local score · 40/)).toBeVisible();
  await page.getByRole("button",{name:"Save retry"}).click();
  await expect(page.getByText(/Retry saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Last retry 40/)).toBeVisible();
  await page.getByText("Compare previous answers").click();
  await expect(page.getByText(/function solve/).last()).toBeVisible();
  await page.locator("#code").fill("function solve() { return []; }");
  await page.getByRole("button",{name:"Review new answer"}).click();
  const request = page.waitForRequest("**/api/retry");
  await page.getByRole("button",{name:"Get AI feedback"}).click();
  expect(Object.keys((await request).postDataJSON()).sort()).toEqual(["answer","competency","criteria","format","question"]);
  await expect(page.getByText("AI review · 72/100")).toBeVisible();
  await page.getByRole("button",{name:"Save retry"}).click();
  await expect(page.getByText(/Retry saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("AI review · 72/100").first()).toBeVisible();
  await expect(page.getByText(/Last two test scores · 40 → 0/)).toBeVisible();
  await page.getByText("Open original report").click();
  await expect(page.getByTestId("overall")).toContainText("0");
});

test("offline navigation uses public cards and leaves private traffic out of cache", async ({page,context}) => {
  await page.goto("/practice");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto("/history");
  await expect(page.getByRole("heading",{name:"Quick interview"})).toBeVisible();
  await page.getByRole("button",{name:"Next question"}).click();
  await page.getByText("Check my answer").click();
  await expect(page.locator("#answer")).toContainText("complement");
  const paths = await page.evaluate(async () => (await (await caches.open("hotseat-offline-v6")).keys()).map((r) => new URL(r.url).pathname));
  expect(paths.sort()).toEqual(["/hotseat-192.png","/hotseat-512.png","/lab/v1/javascript.js","/lab/v1/offline.js","/lab/v1/sql-wasm-browser.wasm","/lab/v1/sql.js","/offline.css","/offline.html","/offline.js"]);
});

test("keyboard and mobile accessibility on practice, review and sign-in", async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  for(const url of ["/practice?company=tcs","/practice?mode=review","/settings","/offline.html"]){
    await page.goto(url);
    if (url === "/settings") await page.getByText("Create account", {exact:true}).click();
    if (url.includes("company")) await page.getByLabel("Company practice").waitFor();
    if (url.includes("review")) await page.getByText("Review questions").waitFor();
    await page.addScriptTag({path:resolve("axe-core/axe.min.js")});
    const issues = await page.evaluate(async () => {
      const axe = (window as unknown as {axe:typeof import("axe-core")}).axe;
      const results = await axe.run(document, {runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
      return results.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]);
    });
    expect(issues,url).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(()=>document.activeElement !== document.body)).toBeTruthy();
  }
});
