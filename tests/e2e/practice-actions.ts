import { expect, type Page } from "@playwright/test";

export async function openSavedRetry(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Bookmark").click();
  await expect(button("Bookmarked")).toBeVisible();
  await page.goto("/practice?mode=review&filter=saved");
  await page.getByText("Retry", { exact: true }).click();
}

export async function deleteLocalPracticeData(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
}
