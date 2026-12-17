import { test, expect, type Page } from "@playwright/test";

const transaction = {
  id: "txn-275a5a76-2968-47d1-82e6-7b765fbbacba",
  userId: "customer.one",
  first: "Jordan",
  last: "Lee",
  name: "STAFF FUNDING",
  amountCents: 1025,
  date: "2026-01-10",
  description: "Positive balance credit posted by authorized staff",
  category: "Staff Funding",
  status: "Posted",
  method: "Staff Funding",
  accountName: "Everyday Checking",
};

async function mockAdminApi(page: Page, keepTransactionAfterPatch = false) {
  let transactionListReads = 0;
  let patchAttempted = false;
  const corrections: Array<Record<string, unknown>> = [];

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });

    if (pathname === "/api/staff/session") return json({ ok: true, role: "super_admin", name: "Alex Administrator", email: "admin@example.com" });
    if (pathname === "/api/staff/users") return json({ users: [] });
    if (pathname === "/api/staff/members") return json({ staff: [] });
    if (pathname === "/api/staff/overview") return json({ summary: { customers: 0, accounts: 0, deposit_cents: 0 }, monthly: [], cases: [] });
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/transactions" && method === "GET") {
      transactionListReads += 1;
      const transactions = patchAttempted && !keepTransactionAfterPatch ? [] : [transaction];
      return json({ transactions, limit: 50, offset: 0 });
    }
    if (pathname === `/api/staff/transactions/${transaction.id}` && method === "PATCH") {
      patchAttempted = true;
      corrections.push(request.postDataJSON() as Record<string, unknown>);
      return json({ error: "Transaction not found." }, 404);
    }
    return json({ ok: true });
  });

  return { corrections, get transactionListReads() { return transactionListReads; } };
}

async function openTransactionEditor(page: Page) {
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex" })).toBeVisible();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();
  await expect(page.getByText(transaction.name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  return page.locator(".ac-edit-overlay form");
}

test("transaction explorer refreshes a stale row after a missing-transaction 404", async ({ page }) => {
  const api = await mockAdminApi(page);
  const editor = await openTransactionEditor(page);
  const readsBeforePatch = api.transactionListReads;

  await editor.getByRole("button", { name: "Save correction" }).click();

  await expect.poll(() => api.corrections.length).toBe(1);
  await expect.poll(() => api.transactionListReads).toBeGreaterThan(readsBeforePatch);
  await expect(page.getByRole("status")).toContainText("This transaction is no longer available in your current list. The list has been refreshed.");
  await expect(page.getByText(transaction.name, { exact: true })).toHaveCount(0);
  await expect(page.getByText("No transactions match these filters.")).toBeVisible();
  await expect(editor).toHaveCount(0);
});

test("transaction explorer does not claim a row is missing if it remains after refresh", async ({ page }) => {
  const api = await mockAdminApi(page, true);
  const editor = await openTransactionEditor(page);
  const readsBeforePatch = api.transactionListReads;

  await editor.getByRole("button", { name: "Save correction" }).click();

  await expect.poll(() => api.corrections.length).toBe(1);
  await expect.poll(() => api.transactionListReads).toBeGreaterThan(readsBeforePatch);
  await expect(page.getByRole("status")).toContainText("The transaction is still in the refreshed list. No changes were saved; please try again.");
  await expect(page.getByText(transaction.name, { exact: true })).toBeVisible();
  await expect(editor).toHaveCount(0);
});
