import { test, expect, type Page } from "@playwright/test";

const customers = [
  {
    userId: "jordan.lee",
    first: "Jordan",
    last: "Lee",
    email: "jordan.lee@example.com",
    memberSince: "2024",
    hasPin: true,
    isRestricted: false,
    createdByStaffId: "admin-one",
  },
  {
    userId: "casey.park",
    first: "Casey",
    last: "Park",
    email: "casey.park@example.com",
    memberSince: "2025",
    hasPin: false,
    isRestricted: false,
    createdByStaffId: "admin-one",
  },
];

async function openDashboard(page: Page, role: "super_admin" | "limited_admin") {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const currentMonth = new Date();
  currentMonth.setUTCDate(1);
  const month = `${currentMonth.toISOString().slice(0, 7)}-01`;

  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });

    if (pathname === "/api/staff/session") {
      return json({ ok: true, role, name: role === "super_admin" ? "Alex Administrator" : "Taylor Admin", email: "staff@example.com" });
    }
    if (pathname === "/api/staff/users") {
      return json({ users: customers });
    }
    if (pathname === "/api/staff/overview") {
      return json({
        summary: { customers: 2, accounts: 3, deposit_cents: 425000 },
        monthly: [{ month, transactions: 12, volumeCents: 87500 }],
        cases: [{ status: "open", count: 2 }],
      });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [{ active: true }, { active: false }] });
    return json({ ok: true, staff: [] });
  });

  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: role === "super_admin" ? "Welcome back, Alex" : "Welcome back, Taylor" })).toBeVisible();
  await expect(page.locator(".ac-overview-chart")).toBeVisible();
}

test("Full Administrator overview presents organization-wide scope and controls", async ({ page }) => {
  await openDashboard(page, "super_admin");

  const scope = page.locator(".ac-overview-scope");
  await expect(scope.getByRole("heading", { name: "Full portfolio access" })).toBeVisible();
  await expect(scope.getByText("Organization-wide customer records")).toBeVisible();
  await expect(scope.getByText("Available in Settings")).toBeVisible();
  await expect(page.getByText("Organization-wide oversight")).toBeVisible();
  await expect(page.locator(".ac-section-count")).toHaveText("10 AREAS");

  await page.getByRole("navigation", { name: "Admin navigation" }).getByRole("button", { name: "Customers" }).click();
  await expect(page.getByRole("heading", { name: "Customer directory" })).toBeVisible();
});

test("Admin overview presents the same organization-wide scope and controls", async ({ page }) => {
  await openDashboard(page, "limited_admin");

  const scope = page.locator(".ac-overview-scope");
  await expect(scope.getByRole("heading", { name: "Full portfolio access" })).toBeVisible();
  await expect(scope.getByText("Organization-wide customer records")).toBeVisible();
  await expect(scope.getByText("Available in Settings")).toBeVisible();
  await expect(page.locator(".ac-overview-banner").getByText("Organization-wide oversight", { exact: true })).toBeVisible();
  await expect(page.locator(".ac-overview-info p")).toContainText("You have organization-wide customer scope. Staff and role administration, customer ownership changes, and global support-contact updates are available in Settings.");
  await expect(page.locator(".ac-section-count")).toHaveText("10 AREAS");
});

test("Admin overview stays within a narrow mobile viewport", async ({ page }) => {
  await openDashboard(page, "limited_admin");
  await page.setViewportSize({ width: 390, height: 844 });

  await expect(page.locator(".ac-sidebar")).toBeVisible();
  await expect(page.locator(".ac-stats article")).toHaveCount(5);
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(390);
});
