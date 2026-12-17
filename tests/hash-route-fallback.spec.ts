import { expect, test, type Page } from "@playwright/test";

const existingCustomer = {
  userId: "customer.one",
  first: "Jordan",
  last: "Lee",
  email: "jordan.lee@example.com",
  memberSince: "2024",
  hasPin: true,
  isRestricted: false,
  createdByStaffId: "admin-one",
};

async function mockStaffApi(page: Page, created: Record<string, unknown>[]) {
  const customers = [existingCustomer];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown) => route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });

    if (pathname === "/api/staff/session") {
      return json({ ok: true, role: "super_admin", name: "Alex Administrator", email: "admin@example.com" });
    }
    if (pathname === "/api/staff/users" && method === "GET") return json({ users: customers });
    if (pathname === "/api/staff/users" && method === "POST") {
      const input = request.postDataJSON() as Record<string, unknown>;
      created.push(input);
      const user = {
        ...existingCustomer,
        userId: String(input.userId || "new.customer"),
        first: String(input.first),
        last: String(input.last),
        email: String(input.email),
        hasPin: false,
      };
      customers.push(user);
      return json({ user, accountId: "account-one" });
    }
    if (pathname === "/api/staff/members") return json({ staff: [] });
    if (pathname === "/api/staff/overview") {
      return json({ summary: { customers: customers.length, accounts: 1, deposit_cents: 0 }, monthly: [], cases: [] });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname.endsWith("/messages")) return json({ messages: [] });
    if (pathname.endsWith("/transactions")) return json({ transactions: [] });
    if (pathname.endsWith("/accounts")) return json({ accounts: [] });
    return json({ ok: true });
  });
}

test("a direct /admin request opens the hash-based staff console", async ({ page }) => {
  await page.route("**/api/staff/session", (route) => route.fulfill({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ error: "Sign in to the staff console first." }),
  }));

  await page.goto("/admin");

  await expect(page).toHaveURL(/\/#\/admin$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to console" })).toBeVisible();
});

test("creating a customer stays on /#/admin and uses the staff API", async ({ page }) => {
  const created: Record<string, unknown>[] = [];
  await mockStaffApi(page, created);
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex" })).toBeVisible();
  await page.getByRole("button", { name: "Customers", exact: true }).click();

  const form = page.locator("form").filter({
    has: page.getByRole("button", { name: "Create customer", exact: true }),
  });
  await form.getByLabel("First name").fill("Casey");
  await form.getByLabel("Last name").fill("Park");
  await form.getByLabel("Email", { exact: true }).fill("casey.park@example.com");
  await form.getByLabel("User ID (optional)").fill("casey.park");
  await form.getByLabel(/Temporary password/).fill("Temporary-Password-42");
  await form.getByRole("button", { name: "Create customer", exact: true }).click();

  await expect.poll(() => created.length).toBe(1);
  expect(created[0]).toEqual({
    first: "Casey",
    last: "Park",
    email: "casey.park@example.com",
    userId: "casey.park",
    password: "Temporary-Password-42",
  });
  await expect(page).toHaveURL(/\/#\/admin$/);
  await expect(form).toBeVisible();
});
