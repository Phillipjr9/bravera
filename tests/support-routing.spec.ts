import { test, expect } from "@playwright/test";

test("the public support alias opens the contact page instead of the 404 screen", async ({ page }) => {
  await page.goto("/#/support");

  await expect(page).toHaveURL(/#\/contact-us$/);
  await expect(page.getByRole("heading", { name: "Talk to a neighbor." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "404", exact: true })).toHaveCount(0);
});
