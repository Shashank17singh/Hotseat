import { expect, test } from "./silent";

test("external exercises require explicit consent and never forward personal headers", async ({page}) => {
  await page.setViewportSize({width:375,height:800});
  const codes: string[] = [];
  await page.route("https://wandbox.org/**", async route => {
    const request = route.request();
    expect(Object.keys(request.headers()).some(h => h.startsWith("x-hotseat"))).toBe(false);
    const data = request.postDataJSON();
    expect(Object.keys(data).sort()).toEqual(["code","compiler","save"]);
    expect(data.save).toBe(false);
    codes.push(data.code);
    await route.fulfill({json:{status:"0", program_output:"[0,1]\n[1,2]\n[0,1]\n[0,2]\n[]\n"}});
  });
  await page.goto("/practice?mode=python");
  for (const [index, label] of ["Python","Java","C++"].entries()) {
    await page.getByRole("link",{name:label,exact:true}).click();
    const run = page.getByRole("button",{name:"Run on Wandbox"});
    await expect(run).toBeDisabled();
    expect(codes).toHaveLength(index);
    await page.getByRole("checkbox",{name:/Wandbox/}).check();
    expect(codes).toHaveLength(index);
    await run.click();
    await expect(page.getByText("5 of 5 passed")).toBeVisible();
    expect(codes).toHaveLength(index+1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("owner dashboard clears tickets, switches date ranges and locks", async ({page}) => {
  const code = "a".repeat(32);
  let used = false;
  await page.route("**/api/admin", route => {
    if (used || route.request().postDataJSON().code !== code) return route.fulfill({status:401,json:{}});
    used = true;
    return route.fulfill({json:{accounts:6,protected:3,groups:7,bytes:12000,
      daily:Array.from({length:30},(_,i)=>({day:"2026-11-"+String(i+1).padStart(2,"0"), registrations:1,writes:2,resets:0}))}});
  });
  await page.goto("/admin");
  const unlock = async () => {
    await page.getByLabel("One-time code").fill(code);
    await page.getByRole("button",{name:"View usage"}).click();
  };
  await unlock();
  await expect(page.getByText(/7 signups/)).toBeVisible();
  await page.getByRole("button",{name:"30 days"}).click();
  await expect(page.locator("tbody tr")).toHaveCount(30);
  await page.getByText("Lock dashboard").click();
  await expect(page.getByLabel("One-time code")).toHaveValue("");
  await unlock();
  await expect(page.locator("main").getByRole("alert")).toContainText("expired");
  expect(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage]))).not.toContain(code);
});

test("a private recovery code rotates both credentials and unlocks the original profile", async ({page}) => {
  const password = "sample-long-password";
  const next = password + "-new";
  let code = "";
  let vault = "", proof = "", copy = "", token = "", box = "", owner = "";
  await page.route("**/api/account", route => {
    const data = route.request().postDataJSON();
    if (data.op === "register") { vault = data.vault; proof = data.proof; copy = data.initial; owner = data.owner; }
    return data.proof === proof ? route.fulfill({json:{vault}}) : route.fulfill({status:401,json:{}});
  });
  await page.route("**/api/progress", route => route.fulfill({json:{ciphertext:copy,version:crypto.randomUUID()}}));
  await page.route("**/api/recovery", route => {
    const body = route.request().postData()!;
    expect(body).not.toContain(password);
    expect(body).not.toContain("hsr_");
    expect(body).not.toContain("hs1_");
    const data = route.request().postDataJSON();
    if (data.op === "issue" && proof === data.proof && owner === data.owner) {
      token = data.token; box = data.box;
      return route.fulfill({json:{expires:"2027-06-01T00:00:00Z"}});
    }
    if (!token || data.token !== token) return route.fulfill({status:401,json:{}});
    if (data.op === "open") return route.fulfill({json:{box}});
    expect(data.owner).not.toBe(owner);
    expect(data.proof).not.toBe(proof);
    expect(data.copy).not.toBe(copy);
    vault = data.vault; proof = data.proof; copy = data.copy; token = "";
    return route.fulfill({json:{}});
  });
  await page.goto("/settings");
  const form = page.locator("#account");
  const fill = (name:string,value:string) => form.locator('[name="'+name+'"]').fill(value);
  await form.getByRole("button",{name:"Create account"}).click();
  await fill("name","Example Person");
  await fill("username","example_user");
  await fill("password",password);
  await fill("confirm",password);
  await form.getByText("Create my account").click();
  await expect(page).toHaveURL(/\/history$/);
  const space = () => page.evaluate(() => JSON.parse(localStorage.getItem("hotseat.sync.v1")!).space);
  const previous = await space();
  await page.goto("/settings");
  await form.getByText("Create or replace a recovery code").click();
  await fill("current",password);
  await form.getByText("Generate recovery code").click();
  code = await form.getByLabel("Your one-time recovery code").inputValue();
  expect(code).toMatch(/^hsr_[\w-]{43}$/);
  expect(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage]))).not.toContain(code);
  await form.getByRole("button",{name:"Sign out",exact:true}).click();
  await page.waitForFunction(() => !localStorage.getItem("hotseat.sync.v1"));
  await page.goto("/settings");
  await form.getByText("Forgot password?").click();
  const reset = async () => {
    await fill("recoveryUser","example_user");
    await fill("recoveryCode",code);
    await fill("newPassword",next);
    await fill("repeatPassword",next);
    await form.getByText("Reset password",{exact:true}).click();
  };
  await reset();
  await expect(form.getByText(/Password reset\./)).toBeVisible();
  await reset();
  await expect(form.getByRole("alert")).toContainText("work only once");
  await fill("username","example_user");
  await fill("password",next);
  await form.getByText("Sign in to Hotseat").click();
  await expect(page).toHaveURL(/\/history$/);
  expect(await space()).toBe(previous);
});
