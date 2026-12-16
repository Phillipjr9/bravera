import { test, expect, type Page } from "@playwright/test";

type AdjustmentRequest =
  | { kind: "transaction"; body: Record<string, unknown> }
  | { kind: "target"; body: Record<string, unknown> }
  | { kind: "account-delete"; accountId: string };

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

async function openCustomerBalanceTools(page: Page, role: "super_admin" | "limited_admin") {
  const requests: AdjustmentRequest[] = [];
  let accountBalanceCents = 125000;
  let accountName = "Everyday Checking";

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
      return json({ summary: { customers: 1, accounts: 1, deposit_cents: accountBalanceCents }, monthly: [], cases: [] });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/users/customer.one/accounts" && method === "GET") {
      return json({ accounts: [{
        id: "account-checking",
        name: accountName,
        kind: "deposit",
        dashboardType: "checking",
        maskedNumber: "1842",
        balanceCents: accountBalanceCents,
        isLocked: false,
      }] });
    }
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "GET") return json({ transactions: [] });
    if (pathname === "/api/staff/users/customer.one/messages") return json({ messages: [] });
    if (pathname === "/api/staff/users/customer.one/transactions" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "transaction", body });
      const amountCents = Math.round(Number(body.amount) * 100);
      accountBalanceCents += body.direction === "debit" ? -amountCents : amountCents;
      return json({ ok: true, id: "transaction-one" }, 201);
    }
    if (pathname === "/api/staff/users/customer.one/accounts/account-checking" && method === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push({ kind: "target", body });
      if (typeof body.name === "string") accountName = body.name;
      if (typeof body.balanceCents === "number") accountBalanceCents = body.balanceCents;
      return json({ ok: true, balanceCents: accountBalanceCents });
    }
    if (pathname === "/api/staff/users/customer.one/accounts/account-checking" && method === "DELETE") {
      requests.push({ kind: "account-delete", accountId: "account-checking" });
      return json({ ok: true });
    }
    return json({ ok: true });
  });

  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Test" })).toBeVisible();
  await page.getByRole("button", { name: "Customers", exact: true }).click();
  await page.getByRole("combobox", { name: "Customer", exact: true }).last().selectOption(customer.userId);
  await expect(page.getByRole("button", { name: "Adjust balance", exact: true })).toBeVisible();
  return requests;
}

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
    await page.getByLabel("Date").fill(historyDate.toISOString().slice(0, 10));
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
