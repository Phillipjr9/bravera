import { test, expect } from "@playwright/test";

const customer = {
  userId: "customer.one",
  first: "Jordan",
  last: "Lee",
  email: "jordan.lee@example.com",
  memberSince: "2024",
  hasPin: true,
  isRestricted: false,
  createdByStaffId: "admin-one",
};

test("Admin can manage assigned customer profiles but not global ownership or staff settings", async ({ page }) => {
  const profileUpdates: Record<string, unknown>[] = [];
  const passwordResets: Record<string, unknown>[] = [];
  const customerDeletions: Record<string, unknown>[] = [];

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });

    if (pathname === "/api/staff/session") {
      return json({ ok: true, role: "limited_admin", name: "Test Admin", email: "admin@example.com" });
    }
    if (pathname === "/api/staff/users" && method === "GET") return json({ users: [customer] });
    if (pathname === "/api/staff/overview") {
      return json({ summary: { customers: 1, accounts: 1, deposit_cents: 125000 }, monthly: [], cases: [] });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/transactions" && method === "GET") {
      return json({ transactions: [{
        id: "transaction-one",
        userId: customer.userId,
        first: customer.first,
        last: customer.last,
        name: "ATM Withdrawal",
        amountCents: -2500,
        date: "2024-03-10",
        description: "Customer transaction",
        category: "Cash",
        status: "Posted",
        method: "Debit card",
        accountName: "Everyday Checking",
      }], limit: 50, offset: 0 });
    }
    if (pathname === "/api/staff/disputes") {
      return json({ disputes: [{
        id: "dispute-one",
        userId: customer.userId,
        first: customer.first,
        last: customer.last,
        transactionId: "transaction-one",
        transactionName: "ATM Withdrawal",
        amountCents: -2500,
        transactionDate: "2024-03-10T00:00:00.000Z",
        reason: "Incorrect amount",
        details: "The transaction amount does not match the receipt.",
        status: "open",
        resolution: null,
        createdAt: "2024-03-11T00:00:00.000Z",
        updatedAt: "2024-03-11T00:00:00.000Z",
      }] });
    }
    if (pathname === "/api/config/support") return json({ email: "support@example.com", phone: "8005550100" });
    if (pathname === "/api/staff/users/customer.one/profile" && method === "PATCH") {
      profileUpdates.push(request.postDataJSON() as Record<string, unknown>);
      return json({ ok: true });
    }
    if (pathname === "/api/staff/users/customer.one/password" && method === "POST") {
      passwordResets.push(request.postDataJSON() as Record<string, unknown>);
      return json({ ok: true, sessionsRevoked: true });
    }
    if (pathname === "/api/staff/users/bulk-access" && method === "POST") {
      customerDeletions.push(request.postDataJSON() as Record<string, unknown>);
      return json({ ok: true, count: 1, isRestricted: false, deleted: true });
    }
    return json({ ok: true });
  });

  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Test" })).toBeVisible();
  await page.getByRole("button", { name: "Customers", exact: true }).click();

  const customerRow = page.getByRole("row").filter({ hasText: customer.userId });
  await expect(customerRow.getByRole("button", { name: "Edit profile" })).toBeEnabled();
  await expect(customerRow.getByRole("button", { name: "Reset password" })).toBeEnabled();
  await expect(customerRow.getByRole("button", { name: "Delete", exact: true })).toBeEnabled();
  await expect(page.getByLabel(/Customer owner for/)).toHaveCount(0);

  await customerRow.getByRole("button", { name: "Edit profile" }).click();
  const profileDialog = page.locator(".ac-edit-dialog");
  await profileDialog.getByLabel("First name").fill("Jordan Updated");
  await profileDialog.getByRole("button", { name: "Save profile" }).click();
  await expect.poll(() => profileUpdates.length).toBe(1);
  expect(profileUpdates[0]).toEqual({ first: "Jordan Updated", last: "Lee", email: customer.email });

  await customerRow.getByRole("button", { name: "Reset password" }).click();
  const resetDialog = page.locator(".ac-edit-dialog");
  await resetDialog.getByLabel(/Temporary password/).fill("Temporary-Password-42");
  await resetDialog.getByRole("button", { name: "Reset password" }).click();
  await expect.poll(() => passwordResets.length).toBe(1);
  expect(passwordResets[0]).toEqual({ password: "Temporary-Password-42" });

  page.once("dialog", (dialog) => dialog.accept());
  await customerRow.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => customerDeletions.length).toBe(1);
  expect(customerDeletions[0]).toEqual({ userIds: [customer.userId], action: "delete" });

  await page.getByRole("button", { name: "Transactions", exact: true }).click();
  const transactionRow = page.getByRole("row").filter({ hasText: "ATM Withdrawal" });
  await expect(transactionRow.getByRole("button", { name: "Edit" })).toBeEnabled();
  await expect(transactionRow.getByRole("button", { name: "Remove" })).toBeEnabled();

  await page.getByRole("button", { name: "Disputes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Issue refund" })).toBeEnabled();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Staff & permissions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create staff account" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save support contacts" })).toBeDisabled();
  await expect(page.getByLabel("Support email")).toBeDisabled();
});
