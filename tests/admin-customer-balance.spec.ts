import { test, expect, type Page } from "@playwright/test";

type AdjustmentRequest =
  | { kind: "funding"; body: Record<string, unknown> }
  | { kind: "transaction"; body: Record<string, unknown> }
  | { kind: "transaction-edit"; body: Record<string, unknown> }
  | { kind: "transaction-remove"; transactionId: string; confirmed: boolean }
  | { kind: "generation"; body: Record<string, unknown> }
  | { kind: "target"; body: Record<string, unknown> }
  | { kind: "account-delete"; accountId: string };

type MockAccount = {
  id: string;
  name: string;
  kind: string;
  dashboardType: string;
  maskedNumber: string;
  balanceCents: number;
  isLocked: boolean;
};

const fundingAccounts: MockAccount[] = [
  { id: "account-checking", name: "Everyday Checking", kind: "deposit", dashboardType: "checking", maskedNumber: "1842", balanceCents: 125000, isLocked: false },
  { id: "account-savings", name: "Rainy Day Savings", kind: "deposit", dashboardType: "savings", maskedNumber: "8291", balanceCents: 50000, isLocked: false },
  { id: "account-business", name: "Business Checking", kind: "deposit", dashboardType: "business", maskedNumber: "3306", balanceCents: 80000, isLocked: false },
  { id: "account-private", name: "Private Checking", kind: "deposit", dashboardType: "private-banking", maskedNumber: "5137", balanceCents: 100000, isLocked: false },
  { id: "account-credit", name: "Rewards Card", kind: "credit", dashboardType: "credit-cards", maskedNumber: "5571", balanceCents: 25000, isLocked: false },
  { id: "account-loan", name: "Personal Loan", kind: "loan", dashboardType: "loans", maskedNumber: "0441", balanceCents: 90000, isLocked: false },
  { id: "account-mortgage", name: "Home Mortgage", kind: "loan", dashboardType: "mortgages", maskedNumber: "2280", balanceCents: 32000000, isLocked: false },
  { id: "account-escrow", name: "Escrow Account", kind: "escrow", dashboardType: "mortgages", maskedNumber: "7190", balanceCents: 40000, isLocked: false },
  { id: "account-wealth", name: "Investment Account", kind: "wealth", dashboardType: "private-banking", maskedNumber: "6144", balanceCents: 75000, isLocked: false },
];

const customer = {
  userId: "customer.one",
  first: "Jordan",
  last: "Lee",
  email: "jordan.lee@example.com",
  memberSince: "2024",
  hasPin: true,
  isRestricted: false,
  createdByStaffId: "staff-one",
};

async function openCustomerBalanceTools(
  page: Page,
  role: "super_admin" | "limited_admin",
  catalog: MockAccount[] = [fundingAccounts[0]],
  options: { failFirstFundingResponseAfterCommit?: boolean; seedImportedTransaction?: boolean } = {},
) {
  const requests: AdjustmentRequest[] = [];
  const balances = new Map(catalog.map((account) => [account.id, account.balanceCents]));
  const names = new Map(catalog.map((account) => [account.id, account.name]));
  const importedAccountId = catalog[0]?.id || "account-checking";
  const activity: Array<Record<string, unknown>> = options.seedImportedTransaction ? [{
    id: "imported-transaction-1",
    accountId: importedAccountId,
    name: "Imported payroll credit",
    amountCents: -2500,
    date: "2026-11-30",
    description: "Imported from uploaded bank statement",
    category: "Imported",
    status: "Posted",
    method: "CSV Upload",
    accountName: names.get(importedAccountId) || "",
  }] : [];
  const processedFundingKeys = new Map<string, { accountId: string; amountCents: number; transactionId: string }>();
  let failFirstFundingResponseAfterCommit = Boolean(options.failFirstFundingResponseAfterCommit);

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
      return json({ ok: true, role, name: "Test Administrator", email: "admin@example.com" });
    }
    if (pathname === "/api/staff/users") return json({ users: [customer] });
    if (pathname === "/api/staff/members") return json({ staff: [] });
    if (pathname === "/api/staff/overview") {
      const depositCents = catalog.reduce((total, account) => total + (account.kind === "deposit" ? balances.get(account.id) || 0 : 0), 0);
      return json({ summary: { customers: 1, accounts: catalog.length, deposit_cents: depositCents }, monthly: [], cases: [] });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/users/customer.one/accounts" && method === "GET") {
      return json({ accounts: catalog.map((account) => ({
        ...account,
        name: names.get(account.id) || account.name,
        balanceCents: balances.get(account.id) || 0,
      })) });
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "GET") {
      return json({ transactions: activity });
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      const transactionId = String(body.transactionId || "");
      requests.push({ kind: "transaction-edit", body });
      const item = activity.find((transaction) => transaction.id === transactionId);
      if (!item) return json({ error: "Transaction not found." }, 404);
      const accountId = String(item.accountId || "account-checking");
      const previousAmount = Number(item.amountCents);
      const amountCents = Number(body.amountCents);
      balances.set(accountId, (balances.get(accountId) || 0) + amountCents - previousAmount);
      Object.assign(item, { name: body.name, amountCents, date: body.date, description: body.description });
      return json({ ok: true });
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "DELETE") {
      const body = request.postDataJSON() as Record<string, unknown>;
      const transactionId = String(body.transactionId || "");
      requests.push({ kind: "transaction-remove", transactionId, confirmed: body.confirm === true });
      if (body.confirm !== true) return json({ error: "Confirm transaction removal." }, 400);
      const index = activity.findIndex((transaction) => transaction.id === transactionId);
      if (index < 0) return json({ error: "Transaction not found." }, 404);
      const [item] = activity.splice(index, 1);
      const accountId = String(item.accountId || "account-checking");
      balances.set(accountId, (balances.get(accountId) || 0) - Number(item.amountCents));
      return json({ ok: true });
    }
    if (pathname === "/api/staff/users/customer.one/messages") return json({ messages: [] });
    if (pathname === "/api/staff/users/customer.one/fund" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "funding", body });
      const accountId = String(body.accountId || catalog.find((account) => account.dashboardType === "checking" && account.kind === "deposit")?.id || "");
      if (!balances.has(accountId)) return json({ error: "Customer has no account." }, 404);
      const amountCents = Math.round(Number(body.amount) * 100);
      const idempotencyKey = String(body.idempotencyKey || "");
      const processed = processedFundingKeys.get(idempotencyKey);
      if (processed) {
        if (processed.accountId !== accountId || processed.amountCents !== amountCents) return json({ error: "Funding request key conflict." }, 409);
        return json({ ok: true, accountId, transactionId: processed.transactionId, alreadyApplied: true }, 200);
      }
      balances.set(accountId, (balances.get(accountId) || 0) + amountCents);
      const transactionId = `funding-${idempotencyKey}`;
      activity.unshift({ id: transactionId, accountId, name: "STAFF FUNDING", amountCents, date: new Date().toISOString().slice(0, 10), description: "Positive balance credit posted by authorized staff", category: "Staff Funding", status: "Posted", method: "Staff Funding", accountName: names.get(accountId) || "" });
      processedFundingKeys.set(idempotencyKey, { accountId, amountCents, transactionId });
      if (failFirstFundingResponseAfterCommit) {
        failFirstFundingResponseAfterCommit = false;
        return json({ error: "Funding response interrupted after commit." }, 503);
      }
      return json({ ok: true, accountId, transactionId }, 201);
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "transaction", body });
      const accountId = String(body.accountId || catalog[0]?.id || "");
      const amountCents = Math.round(Number(body.amount) * 100) * (body.direction === "debit" ? -1 : 1);
      balances.set(accountId, (balances.get(accountId) || 0) + amountCents);
      const transactionId = `transaction-${requests.length}`;
      activity.unshift({ id: transactionId, accountId, name: body.name, amountCents, date: body.date, description: body.description, category: "Staff adjustment", status: "Posted", method: "Staff Entry", accountName: names.get(accountId) || "" });
      return json({ ok: true, id: transactionId }, 201);
    }
    if (pathname === "/api/staff/users/customer.one/generate-transactions" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "generation", body });
      const accountId = body.accountId === "all" ? "account-checking" : String(body.accountId);
      if (!balances.has(accountId)) return json({ error: "Selected account was not found." }, 404);
      balances.set(accountId, (balances.get(accountId) || 0) + 5000);
      activity.unshift({ id: `simulated-${requests.length}`, name: "DIRECT DEPOSIT · simulated", amountCents: 5000, date: body.endDate, description: "Simulated activity · Payroll funds credited", category: "Income", status: "Posted", method: "Simulated Activity", accountName: names.get(accountId) || "" });
      return json({ ok: true, eventsGenerated: 8, transactionsAdded: 10, periods: 4, accountsAffected: [accountId] }, 201);
    }
    if (pathname.startsWith("/api/staff/users/customer.one/accounts/") && method === "PATCH") {
      const accountId = pathname.split("/").at(-1) || "";
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "target", body });
      if (typeof body.name === "string") names.set(accountId, body.name);
      if (typeof body.balanceCents === "number") balances.set(accountId, body.balanceCents);
      return json({ ok: true, balanceCents: balances.get(accountId) || 0 });
    }
    if (pathname.startsWith("/api/staff/users/customer.one/accounts/") && method === "DELETE") {
      const accountId = pathname.split("/").at(-1) || "";
      requests.push({ kind: "account-delete", accountId });
      return json({ ok: true });
    }
    return json({ ok: true });
  });

  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Test" })).toBeVisible();
  await page.getByRole("button", { name: "Customers", exact: true }).click();
  await page.getByRole("combobox", { name: "Customer", exact: true }).last().selectOption(customer.userId);
  await expect(page.getByRole("button", { name: "Adjust balance", exact: true }).first()).toBeVisible();
  return requests;
}

test.describe("staff customer funding", () => {
  test("Admin can post a positive balance credit to every available account type", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", fundingAccounts);
    const accountSelector = page.getByLabel("Account to fund");
    await expect(accountSelector.locator("option")).toHaveCount(fundingAccounts.length + 1);
    await expect(accountSelector.locator('option[value="account-checking"]')).toContainText("checking");
    await expect(accountSelector.locator('option[value="account-savings"]')).toContainText("savings");
    await expect(accountSelector.locator('option[value="account-business"]')).toContainText("business checking");
    await expect(accountSelector.locator('option[value="account-private"]')).toContainText("private checking");
    await expect(accountSelector.locator('option[value="account-credit"]')).toContainText("credit card");
    await expect(accountSelector.locator('option[value="account-loan"]')).toContainText("personal loan");
    await expect(accountSelector.locator('option[value="account-mortgage"]')).toContainText("mortgage");
    await expect(accountSelector.locator('option[value="account-escrow"]')).toContainText("escrow");
    await expect(accountSelector.locator('option[value="account-wealth"]')).toContainText("investment");

    for (const [index, account] of fundingAccounts.entries()) {
      await accountSelector.selectOption(account.id);
      await page.getByLabel("Add funds ($)").fill("10.25");
      await page.getByRole("button", { name: "Fund account" }).click();
      await expect.poll(() => requests.length).toBe(index + 1);
      expect(requests[index]).toEqual({ kind: "funding", body: { amount: 10.25, accountId: account.id, idempotencyKey: expect.any(String) } });
      await expect(page.locator(".ac-account-row").filter({ hasText: account.name }).locator("small")).toContainText(`$${((account.balanceCents + 1025) / 100).toFixed(2)}`);
      const fundingRow = page.getByRole("row").filter({ hasText: "Account credit" }).first();
      await expect(fundingRow).not.toContainText("STAFF FUNDING");
      await expect(fundingRow.getByRole("cell").nth(3)).toHaveText("+$10.25");
    }
  });

  test("Admin can select and fund an account opened by the customer", async ({ page }) => {
    const customerOpenedAccount: MockAccount = {
      id: "customer-opened-savings",
      name: "Travel Savings",
      kind: "deposit",
      dashboardType: "savings",
      maskedNumber: "8831",
      balanceCents: 0,
      isLocked: false,
    };
    const requests = await openCustomerBalanceTools(page, "limited_admin", [customerOpenedAccount]);
    const accountSelector = page.getByLabel("Account to fund");
    await expect(accountSelector.locator('option[value="customer-opened-savings"]')).toContainText("Travel Savings");
    await accountSelector.selectOption(customerOpenedAccount.id);
    await page.getByLabel("Add funds ($)").fill("25.00");
    await page.getByRole("button", { name: "Fund account" }).click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toMatchObject({
      kind: "funding",
      body: { amount: 25, accountId: customerOpenedAccount.id },
    });
    await expect(page.locator(".ac-account-row").filter({ hasText: "Travel Savings" }).locator("small")).toContainText("$25.00");
  });

  test("retrying an ambiguous funding response reuses its key and posts only once", async ({ page }) => {
    const account = fundingAccounts[0];
    const requests = await openCustomerBalanceTools(page, "limited_admin", [account], { failFirstFundingResponseAfterCommit: true });
    await page.getByLabel("Add funds ($)").fill("10.25");

    await page.getByRole("button", { name: "Fund account" }).click();
    await expect(page.getByRole("alert")).toContainText("duplicate submissions are protected");
    expect(requests).toHaveLength(1);
    const firstKey = (requests[0] as Extract<AdjustmentRequest, { kind: "funding" }>).body.idempotencyKey;

    await page.reload();
    await expect(page.getByRole("heading", { name: "Welcome back, Test" })).toBeVisible();
    await page.getByRole("button", { name: "Customers", exact: true }).click();
    await page.getByRole("combobox", { name: "Customer", exact: true }).last().selectOption(customer.userId);
    await page.getByLabel("Add funds ($)").fill("10.25");
    await page.getByRole("button", { name: "Fund account" }).click();
    await expect.poll(() => requests.length).toBe(2);
    const secondKey = (requests[1] as Extract<AdjustmentRequest, { kind: "funding" }>).body.idempotencyKey;
    expect(secondKey).toBe(firstKey);
    await expect(page.locator(".ac-account-row").filter({ hasText: account.name }).locator("small")).toContainText("$1260.25");
    await expect(page.getByRole("row").filter({ hasText: "Account credit" })).toHaveCount(1);
  });

  test("Limited Admins can fund a customer whose only account is non-deposit", async ({ page }) => {
    const account = fundingAccounts.find((item) => item.kind === "credit")!;
    const requests = await openCustomerBalanceTools(page, "limited_admin", [account]);
    const accountSelector = page.getByLabel("Account to fund");
    await expect(accountSelector).toHaveValue(account.id);

    await page.getByLabel("Add funds ($)").fill("1.00");
    await page.getByRole("button", { name: "Fund account" }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ kind: "funding", body: { amount: 1, accountId: account.id, idempotencyKey: expect.any(String) } });
    await expect(page.locator(".ac-account-row").filter({ hasText: account.name }).locator("small")).toContainText("$251.00");
  });

  test("Non-deposit history entries allow positive credits and prevent debit selection", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", fundingAccounts);
    await page.getByLabel("Account to fund").selectOption("account-credit");
    const entryType = page.getByLabel("History entry type");
    await expect(entryType.locator("option")).toHaveCount(1);
    await expect(entryType.locator('option[value="debit"]')).toHaveCount(0);

    await page.getByLabel("Amount ($)").fill("5.75");
    await page.getByLabel("Description").fill("Product balance credit");
    await page.getByLabel("Details").fill("Positive credit to credit account");
    await page.getByRole("button", { name: "Add history transaction" }).click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "transaction",
      body: {
        amount: 5.75,
        direction: "credit",
        name: "Product balance credit",
        description: "Positive credit to credit account",
        date: expect.any(String),
        accountId: "account-credit",
      },
    });
    await expect(page.locator(".ac-account-row").filter({ hasText: "Rewards Card" }).locator("small")).toContainText("$255.75");
  });
});

test.describe("staff simulated history generator", () => {
  test("Admin can generate randomized everyday history for supported accounts only", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", fundingAccounts);
    const generator = page.locator(".ac-history-generator");
    const accountSelector = generator.getByLabel("Accounts to include");
    await expect(accountSelector).toHaveValue("all");
    await expect(accountSelector.locator("option")).toHaveCount(6);
    await expect(accountSelector.locator("option", { hasText: "Personal Loan" })).toHaveCount(0);
    await expect(accountSelector.locator("option", { hasText: "Home Mortgage" })).toHaveCount(0);
    await expect(accountSelector.locator("option", { hasText: "Escrow Account" })).toHaveCount(0);
    await expect(accountSelector.locator("option", { hasText: "Investment Account" })).toHaveCount(0);
    await expect(generator.getByLabel("Randomize timing, merchants, amounts, and activity mix")).toBeChecked();

    page.once("dialog", (dialog) => dialog.accept());
    await generator.getByRole("button", { name: "Generate simulated history" }).click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "generation",
      body: {
        startDate: expect.any(String),
        endDate: expect.any(String),
        cadence: "weekly",
        perPeriod: 2,
        accountId: "all",
        randomize: true,
      },
    });
    await expect(generator.getByRole("status")).toContainText("Generated 8 simulated events");
    await expect(page.getByRole("row").filter({ hasText: "DIRECT DEPOSIT · simulated" })).toBeVisible();
  });

  test("Admin can generate a steady pattern for one selected account", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", fundingAccounts);
    const generator = page.locator(".ac-history-generator");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() - 14);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = today.toISOString().slice(0, 10);

    await generator.getByLabel("Accounts to include").selectOption("account-checking");
    await generator.getByLabel("Start date").fill(startDate);
    await generator.getByLabel("End date").fill(endDate);
    await generator.getByLabel("Repeat activity").selectOption("monthly");
    await generator.getByLabel("Events per period").selectOption("3");
    await generator.getByLabel("Randomize timing, merchants, amounts, and activity mix").uncheck();
    page.once("dialog", (dialog) => dialog.accept());
    await generator.getByRole("button", { name: "Generate simulated history" }).click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "generation",
      body: { startDate, endDate, cadence: "monthly", perPeriod: 3, accountId: "account-checking", randomize: false },
    });
    await expect(generator.getByRole("status")).toContainText("10 ledger entries");
    await expect(page.locator(".ac-account-row").filter({ hasText: "Everyday Checking" }).locator("small")).toContainText("$1300.00");
  });
});

test.describe("staff quick balance adjustments", () => {
  test("Full Administrator can set an exact negative balance with a reason", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "super_admin");
    await page.getByRole("button", { name: "Adjust balance", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Quick balance adjustment" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Adjustment type").selectOption("target");
    await dialog.getByLabel("Target balance ($)").fill("-25.50");
    await dialog.getByLabel("Reason for exact-balance adjustment").fill("Opening balance correction");
    await expect(dialog.getByText("$1,250.00 → -$25.50")).toBeVisible();
    await expect(dialog.getByText(/This target will create an overdraft/)).toBeVisible();

    await dialog.getByRole("button", { name: "Apply target balance" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "target",
      body: { name: "Everyday Checking", balanceCents: -2550, reason: "Opening balance correction" },
    });
    await expect(page.locator(".ac-account-row small")).toContainText("$-25.50");
  });

  test("Admin can post a debit but cannot overdraw through a debit", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    await page.getByRole("button", { name: "Adjust balance", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Quick balance adjustment" });
    const adjustmentType = dialog.getByLabel("Adjustment type");
    await expect(adjustmentType.locator("option")).toHaveCount(3);
    await expect(adjustmentType.locator('option[value="target"]')).toHaveCount(1);
    await adjustmentType.selectOption("debit");
    await dialog.getByLabel("Amount ($)").fill("1300.00");
    await dialog.getByLabel("Transaction description").fill("Cash withdrawal correction");
    await expect(dialog.getByRole("button", { name: "Post adjustment" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Post adjustment" }).click();
    await expect(dialog.getByRole("alert")).toContainText("This debit would make the account balance negative");
    expect(requests).toHaveLength(0);

    await dialog.getByLabel("Amount ($)").fill("25.50");
    await dialog.getByRole("button", { name: "Post adjustment" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "transaction",
      body: {
        amount: 25.5,
        direction: "debit",
        name: "Cash withdrawal correction",
        description: "",
        date: expect.any(String),
        accountId: "account-checking",
      },
    });
    await expect(page.locator(".ac-account-row small")).toContainText("$1224.50");
  });

  test("Admin can inject a dated history transaction for an assigned customer", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    const historyDate = new Date();
    historyDate.setUTCDate(historyDate.getUTCDate() - 1);

    await page.getByLabel("History entry type").selectOption("credit");
    await page.getByLabel("Amount ($)").fill("75.25");
    await page.getByLabel("Description").fill("Historical payroll credit");
    await page.getByLabel("Details").fill("Staff-entered history example");
    await page.getByLabel("Date", { exact: true }).fill(historyDate.toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Add history transaction" }).click();

    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "transaction",
      body: {
        amount: 75.25,
        direction: "credit",
        name: "Historical payroll credit",
        description: "Staff-entered history example",
        date: historyDate.toISOString().slice(0, 10),
        accountId: "account-checking",
      },
    });
    await expect(page.locator(".ac-account-row small")).toContainText("$1325.25");
  });

  test("Admin can edit a customer history entry and reconcile its balance", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    const historyDate = new Date();
    historyDate.setUTCDate(historyDate.getUTCDate() - 1);
    const savedDate = historyDate.toISOString().slice(0, 10);

    await page.getByLabel("Amount ($)").fill("25.00");
    await page.getByLabel("Description").fill("Original history item");
    await page.getByLabel("Details").fill("Before correction");
    await page.getByLabel("Date", { exact: true }).fill(savedDate);
    await page.getByRole("button", { name: "Add history transaction" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Original history item" })).toBeVisible();

    const activityRow = page.getByRole("row").filter({ hasText: "Original history item" });
    await activityRow.getByRole("button", { name: "Edit Original history item" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit history transaction" });
    await dialog.getByLabel("Description").fill("Corrected history item");
    await dialog.getByLabel("Signed amount ($)").fill("30.50");
    await dialog.getByLabel("Additional details").fill("Corrected details");
    await dialog.getByRole("button", { name: "Save correction" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("row").filter({ hasText: "Corrected history item" })).toBeVisible();
    await expect(page.locator(".ac-account-row").filter({ hasText: "Everyday Checking" }).locator("small")).toContainText("$1280.50");
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual({
      kind: "transaction-edit",
      body: {
        transactionId: "transaction-1",
        name: "Corrected history item",
        amountCents: 3050,
        date: savedDate,
        description: "Corrected details",
      },
    });
  });

  test("Admin can edit a previously uploaded customer transaction and reconcile its balance", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", [fundingAccounts[0]], { seedImportedTransaction: true });
    await expect(page.getByRole("columnheader", { name: "ACTIONS" })).toBeVisible();
    const importedRow = page.getByRole("row").filter({ hasText: "Imported payroll credit" });
    await expect(importedRow).toBeVisible();
    await importedRow.getByRole("button", { name: "Edit Imported payroll credit" }).click();

    const dialog = page.getByRole("dialog", { name: "Edit history transaction" });
    await dialog.getByLabel("Description").fill("Corrected imported payroll entry");
    await dialog.getByLabel("Signed amount ($)").fill("-35.00");
    await dialog.getByLabel("Additional details").fill("Updated bank statement details");
    await dialog.getByRole("button", { name: "Save correction" }).click();

    const correctedRow = page.getByRole("row").filter({ hasText: "Corrected imported payroll entry" });
    await expect(dialog).toHaveCount(0);
    await expect(correctedRow).toBeVisible();
    await expect(correctedRow).toContainText("−$35.00");
    await expect(page.locator(".ac-account-row").filter({ hasText: "Everyday Checking" }).locator("small")).toContainText("$1240.00");
    expect(requests).toEqual([{
      kind: "transaction-edit",
      body: {
        transactionId: "imported-transaction-1",
        name: "Corrected imported payroll entry",
        amountCents: -3500,
        date: "2026-11-30",
        description: "Updated bank statement details",
      },
    }]);
  });

  test("Admin can remove a customer history entry and reverse its posted amount", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    const historyDate = new Date();
    historyDate.setUTCDate(historyDate.getUTCDate() - 1);
    const savedDate = historyDate.toISOString().slice(0, 10);

    await page.getByLabel("Amount ($)").fill("25.00");
    await page.getByLabel("Description").fill("History item to remove");
    await page.getByLabel("Date", { exact: true }).fill(savedDate);
    await page.getByRole("button", { name: "Add history transaction" }).click();
    const activityRow = page.getByRole("row").filter({ hasText: "History item to remove" });
    await expect(activityRow).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await activityRow.getByRole("button", { name: "Remove History item to remove" }).click();
    await expect(page.getByRole("status")).toContainText("History entry removed and its posted amount reversed.");
    await expect(activityRow).toHaveCount(0);
    await expect(page.locator(".ac-account-row").filter({ hasText: "Everyday Checking" }).locator("small")).toContainText("$1250.00");
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual({ kind: "transaction-remove", transactionId: "transaction-1", confirmed: true });
  });

  test("Admin can edit and delete an account for an assigned customer", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    await expect(page.getByRole("button", { name: "Edit account", exact: true })).toBeEnabled();
    await expect(page.locator(".ac-account-row").getByRole("button", { name: "Delete", exact: true })).toBeEnabled();

    await page.getByRole("button", { name: "Edit account", exact: true }).click();
    const editForm = page.locator(".ac-account-edit");
    await editForm.getByLabel("Account name").fill("Primary Checking");
    await editForm.getByLabel("Reason for account update").fill("Correcting account label");
    await editForm.getByRole("button", { name: "Save account name" }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ kind: "target", body: { name: "Primary Checking", reason: "Correcting account label" } });

    page.once("dialog", (dialog) => dialog.accept());
    await page.locator(".ac-account-row").getByRole("button", { name: "Delete", exact: true }).click();
    await expect.poll(() => requests.length).toBe(2);
    expect(requests[1]).toEqual({ kind: "account-delete", accountId: "account-checking" });
  });

  test("Admin can set an exact balance with a reason", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin");
    await page.getByRole("button", { name: "Adjust balance", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Quick balance adjustment" });
    await dialog.getByLabel("Adjustment type").selectOption("target");
    await dialog.getByLabel("Target balance ($)").fill("-25.50");
    await dialog.getByLabel("Reason for exact-balance adjustment").fill("Assigned account correction");
    await expect(dialog.getByText("$1,250.00 → -$25.50")).toBeVisible();
    await expect(dialog.getByText(/This target will create an overdraft/)).toBeVisible();

    await dialog.getByRole("button", { name: "Apply target balance" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      kind: "target",
      body: { name: "Everyday Checking", balanceCents: -2550, reason: "Assigned account correction" },
    });
    await expect(page.locator(".ac-account-row small")).toContainText("$-25.50");
  });
});
