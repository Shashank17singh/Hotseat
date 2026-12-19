import { type Page } from "@playwright/test";

export async function deleteLocalPracticeData(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
}
