import { test, expect, type Page } from "@playwright/test";

type AdjustmentRequest =
  | { kind: "funding"; body: Record<string, unknown> }
  | { kind: "transaction"; body: Record<string, unknown> }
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
) {
  const requests: AdjustmentRequest[] = [];
  const balances = new Map(catalog.map((account) => [account.id, account.balanceCents]));
  const names = new Map(catalog.map((account) => [account.id, account.name]));
  const activity: Array<Record<string, unknown>> = [];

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
    if (pathname === "/api/staff/users/customer.one/messages") return json({ messages: [] });
    if (pathname === "/api/staff/users/customer.one/fund" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "funding", body });
      const accountId = String(body.accountId || catalog.find((account) => account.dashboardType === "checking" && account.kind === "deposit")?.id || "");
      if (!balances.has(accountId)) return json({ error: "Customer has no account." }, 404);
      const amountCents = Math.round(Number(body.amount) * 100);
      balances.set(accountId, (balances.get(accountId) || 0) + amountCents);
      const transactionId = `funding-${requests.length}`;
      activity.unshift({ id: transactionId, name: "STAFF FUNDING", amountCents, date: new Date().toISOString().slice(0, 10), description: "Positive balance credit posted by authorized staff", category: "Staff Funding", status: "Posted", method: "Staff Funding", accountName: names.get(accountId) || "" });
      return json({ ok: true, accountId, transactionId }, 201);
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "transaction", body });
      const accountId = String(body.accountId || catalog[0]?.id || "");
      const amountCents = Math.round(Number(body.amount) * 100) * (body.direction === "debit" ? -1 : 1);
      balances.set(accountId, (balances.get(accountId) || 0) + amountCents);
      const transactionId = `transaction-${requests.length}`;
      activity.unshift({ id: transactionId, name: body.name, amountCents, date: body.date, description: body.description, category: "Staff adjustment", status: "Posted", method: "Staff Entry", accountName: names.get(accountId) || "" });
      return json({ ok: true, id: transactionId }, 201);
    }
    if (pathname === "/api/staff/users/customer.one/generate-transactions" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "generation", body });
      const accountId = body.accountId === "all" ? "account-checking" : String(body.accountId);
      if (!balances.has(accountId)) return json({ error: "Selected account was not found." }, 404);
      balances.set(accountId, (balances.get(accountId) || 0) + 5000);
      activity.unshift({ id: `simulated-${requests.length}`, name: "Direct deposit · Northstar Payroll · simulated", amountCents: 5000, date: body.endDate, description: "Simulated activity · Payroll credit", category: "Income", status: "Posted", method: "Simulated Activity", accountName: names.get(accountId) || "" });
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
      expect(requests[index]).toEqual({ kind: "funding", body: { amount: 10.25, accountId: account.id } });
      await expect(page.locator(".ac-account-row").filter({ hasText: account.name }).locator("small")).toContainText(`$${((account.balanceCents + 1025) / 100).toFixed(2)}`);
      const fundingRow = page.getByRole("row").filter({ hasText: "STAFF FUNDING" }).first();
      await expect(fundingRow.getByRole("cell").nth(3)).toHaveText("+$10.25");
    }
  });

  test("Limited Admins can fund a customer whose only account is non-deposit", async ({ page }) => {
    const account = fundingAccounts.find((item) => item.kind === "credit")!;
    const requests = await openCustomerBalanceTools(page, "limited_admin", [account]);
    const accountSelector = page.getByLabel("Account to fund");
    await expect(accountSelector).toHaveValue(account.id);

    await page.getByLabel("Add funds ($)").fill("1.00");
    await page.getByRole("button", { name: "Fund account" }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ kind: "funding", body: { amount: 1, accountId: account.id } });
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
  test("Admin can generate randomized history for every customer account", async ({ page }) => {
    const requests = await openCustomerBalanceTools(page, "limited_admin", fundingAccounts);
    const generator = page.locator(".ac-history-generator");
    await expect(generator.getByLabel("Accounts to include")).toHaveValue("all");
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
    await expect(page.getByRole("row").filter({ hasText: "Direct deposit · Northstar Payroll · simulated" })).toBeVisible();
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
