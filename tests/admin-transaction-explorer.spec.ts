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

const importedTransaction = {
  id: "txn-imported-2026-11-30",
  userId: "customer.one",
  first: "Jordan",
  last: "Lee",
  name: "Incoming payroll settlement",
  amountCents: 72500,
  date: "2026-11-30",
  description: "Imported from uploaded bank statement",
  category: "Payroll",
  status: "Posted",
  method: "CSV Upload",
  accountName: "Everyday Checking",
};

async function mockImportedAdminApi(page: Page, role: "super_admin" | "limited_admin" = "limited_admin") {
  let row = { ...importedTransaction };
  let transactionListReads = 0;
  let removed = false;
  const corrections: Array<Record<string, unknown>> = [];
  const removals: Array<Record<string, unknown>> = [];

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });

    if (pathname === "/api/staff/session") return json({ ok: true, role, name: "Alex Administrator", email: "admin@example.com" });
    if (pathname === "/api/staff/users") return json({ users: [] });
    if (pathname === "/api/staff/members") return json({ staff: [] });
    if (pathname === "/api/staff/overview") return json({ summary: { customers: 1, accounts: 1, deposit_cents: 72500 }, monthly: [], cases: [] });
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/transactions" && method === "GET") {
      transactionListReads += 1;
      return json({ transactions: removed ? [] : [row], limit: 50, offset: 0 });
    }
    if (pathname === `/api/staff/transactions/${importedTransaction.id}` && method === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      corrections.push(body);
      row = {
        ...row,
        name: String(body.name),
        amountCents: Number(body.amountCents),
        date: String(body.date),
        description: String(body.description),
      };
      return json({ ok: true, balanceCents: 74000 });
    }
    if (pathname === `/api/staff/transactions/${importedTransaction.id}` && method === "DELETE") {
      removals.push(request.postDataJSON() as Record<string, unknown>);
      removed = true;
      return json({ ok: true, balanceCents: 0 });
    }
    return json({ ok: true });
  });

  return {
    corrections,
    removals,
    get transactionListReads() { return transactionListReads; },
    get savedRow() { return row; },
  };
}

async function openTransactionEditor(page: Page) {
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex" })).toBeVisible();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();
  await expect(page.getByText("Account credit", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).not.toContainText("STAFF FUNDING");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  return page.locator(".ac-edit-overlay form");
}

test("Admin can edit and save a transaction that was previously uploaded", async ({ page }) => {
  const api = await mockImportedAdminApi(page, "limited_admin");
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex" })).toBeVisible();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();

  const importedRow = page.getByRole("row").filter({ hasText: "Imported from uploaded bank statement" });
  await expect(importedRow).toBeVisible();
  await expect(importedRow.getByRole("button", { name: "Edit", exact: true })).toBeEnabled();
  await importedRow.getByRole("button", { name: "Edit", exact: true }).click();

  const editor = page.locator(".ac-edit-overlay form");
  const readsBeforeSave = api.transactionListReads;
  await editor.getByLabel("Description").fill("Corrected imported settlement");
  await editor.getByLabel("Amount ($)").fill("740.00");
  await editor.getByLabel("Date").fill("2026-11-29");
  await editor.getByLabel("Additional details").fill("Corrected uploaded-file reference");
  await editor.getByRole("button", { name: "Save correction" }).click();

  await expect.poll(() => api.corrections.length).toBe(1);
  await expect.poll(() => api.transactionListReads).toBeGreaterThan(readsBeforeSave);
  const savedRow = page.getByRole("row").filter({ hasText: "Corrected imported settlement" });
  await expect(savedRow).toBeVisible();
  await expect(savedRow.getByRole("cell").nth(4)).toHaveText("$740.00");
  expect(api.corrections[0]).toEqual({
    name: "Corrected imported settlement",
    amountCents: 74000,
    date: "2026-11-29",
    description: "Corrected uploaded-file reference",
  });
  expect(api.savedRow).toMatchObject({ category: "Payroll", method: "CSV Upload", status: "Posted" });
});

test("removing a posted imported row confirms and refreshes the transaction list", async ({ page }) => {
  const api = await mockImportedAdminApi(page, "limited_admin");
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex" })).toBeVisible();
  await page.getByRole("button", { name: "Transactions", exact: true }).click();

  const importedRow = page.getByRole("row").filter({ hasText: "Imported from uploaded bank statement" });
  await expect(importedRow).toBeVisible();
  page.once("dialog", async (dialog) => { await dialog.accept(); });
  await importedRow.getByRole("button", { name: "Remove", exact: true }).click();

  await expect.poll(() => api.removals.length).toBe(1);
  await expect(page.getByText("No transactions match these filters.")).toBeVisible();
  expect(api.removals[0]).toEqual({ confirm: true });
});

test("transaction explorer refreshes a stale row after a missing-transaction 404", async ({ page }) => {
  const api = await mockAdminApi(page);
  const editor = await openTransactionEditor(page);
  const readsBeforePatch = api.transactionListReads;

  await editor.getByRole("button", { name: "Save correction" }).click();

  await expect.poll(() => api.corrections.length).toBe(1);
  await expect.poll(() => api.transactionListReads).toBeGreaterThan(readsBeforePatch);
  await expect(page.getByRole("status")).toContainText("This transaction is no longer available in your current list. The list has been refreshed.");
  await expect(page.getByText("Account credit", { exact: true })).toHaveCount(0);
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
  await expect(page.getByText("Account credit", { exact: true })).toBeVisible();
  await expect(editor).toHaveCount(0);
});
