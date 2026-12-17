import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const session = {
  signedIn: true,
  pinVerified: true,
  hasPin: true,
  user: {
    first: "Test",
    last: "Customer",
    email: "test.customer@example.com",
    memberSince: "2020",
    userId: "test.customer",
  },
};

const today = new Date().toISOString().slice(0, 10);
const rawTransactions = [
  {
    id: "funding-test",
    accountId: "daily",
    name: "STAFF FUNDING",
    amount: 25,
    date: today,
    description: "Positive balance credit posted by authorized staff",
    category: "Staff Funding",
    status: "Posted",
    method: "Staff Funding",
    reference: "BRV-funding-test",
  },
  {
    id: "manual-test",
    accountId: "daily",
    name: "Balance correction",
    amount: 10,
    date: today,
    description: "Courtesy balance correction",
    category: "Staff adjustment",
    status: "Posted",
    method: "Staff Entry",
    reference: "BRV-manual-test",
  },
  {
    id: "simulated-test",
    accountId: "daily",
    name: "Direct deposit · Northstar Payroll · simulated",
    amount: 1500,
    date: today,
    description: "Simulated activity · Payroll credit",
    category: "Income",
    status: "Posted",
    method: "Simulated Activity",
    reference: "BRV-simulated-test",
  },
  {
    id: "simulated-deposit-test",
    accountId: "daily",
    name: "MOBILE DEPOSIT",
    amount: 3500,
    date: today,
    description: "Mobile check deposit",
    category: "Deposit",
    status: "Posted",
    method: "Simulated Activity",
    reference: "BRV-simulated-deposit-test",
  },
  {
    id: "simulated-zelle-test",
    accountId: "daily",
    name: "ZELLE TO SAMPLE RECIPIENT",
    amount: -42,
    date: today,
    description: "Zelle payment",
    category: "Zelle®",
    status: "Posted",
    method: "Simulated Activity",
    reference: "BRV-simulated-zelle-test",
  },
];

const internalLabels = /\bstaff\s+funding\b|\bstaff\s+entry\b|\bstaff\s+adjustment\b|\bsimulated(?:\s+activity)?\b/i;

async function mockCustomerLedger(
  page: Page,
  options: { withStaleCache?: boolean; holdLedger?: boolean } = {},
) {
  await page.addInitScript((savedSession: typeof session) => {
    window.localStorage.setItem("bravera-session", JSON.stringify(savedSession));
  }, session);
  if (options.withStaleCache) {
    await page.addInitScript((transactions: typeof rawTransactions) => {
      const savedLedger = JSON.stringify({
        adjustments: { daily: 0 },
        transactions,
      });
      window.localStorage.setItem("bravera-mobile-ledger", savedLedger);
      window.localStorage.setItem("bravera-mobile-ledger:user:test.customer", savedLedger);
    }, rawTransactions);
  }
  await page.route("**/api/auth/session", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ signedIn: true, pinVerified: true, user: { ...session.user, hasPin: true } }),
  }));
  await page.route("**/api/accounts", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      accounts: [{
        id: "daily",
        name: "Daily",
        kind: "deposit",
        type: "checking",
        number: "5944",
        balance: 2000,
        balanceLabel: "Available",
        description: "Daily checking account",
        canSpend: true,
        isLocked: false,
      }],
    }),
  }));
  await page.route("**/api/customer/cards", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ cards: [], persistent: true }),
  }));
  let releaseLedgerResponse: () => void = () => {};
  let resolveLedgerRequest: () => void = () => {};
  const ledgerRequestStarted = new Promise<void>((resolve) => { resolveLedgerRequest = resolve; });
  await page.route("**/api/ledger", async (route) => {
    resolveLedgerRequest();
    if (options.holdLedger) {
      await new Promise<void>((resolve) => { releaseLedgerResponse = resolve; });
    }
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ledger: { adjustments: { daily: 0 }, transactions: rawTransactions } }),
    });
  });
  await page.route("**/api/scheduled", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ items: null }),
  }));
  return {
    ledgerRequestStarted,
    releaseLedgerResponse: () => releaseLedgerResponse(),
  };
}

test("the saved customer cache is not shown while the authoritative ledger is pending", async ({ page }) => {
  const { ledgerRequestStarted, releaseLedgerResponse } = await mockCustomerLedger(page, {
    withStaleCache: true,
    holdLedger: true,
  });
  await page.setViewportSize({ width: 393, height: 853 });

  try {
    await page.goto("/#/dashboards/checking?view=transactions&account=daily");
    await ledgerRequestStarted;
    await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Account credit/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Balance correction/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Northstar Payroll/ })).toHaveCount(0);
  } finally {
    releaseLedgerResponse();
  }
});

test("customer history, details, and downloadable statements hide internal transaction labels", async ({ page }) => {
  await mockCustomerLedger(page);
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking?view=transactions&account=daily");

  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Account credit/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Direct deposit · Northstar Payroll/ })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(internalLabels);
  await expect(page.locator("body")).not.toContainText("Northstar Payroll");

  await page.getByRole("button", { name: /Account credit/ }).click();
  await expect(page.getByRole("heading", { name: "Account credit", exact: true })).toBeVisible();
  await expect(page.locator(".bank-detail-description")).toContainText("Account credit");
  await expect(page.locator("body")).not.toContainText(internalLabels);

  await page.goto("/#/dashboards/checking?sheet=estatements");
  const statements = page.getByRole("dialog", { name: "eStatements" });
  await expect(statements).toBeVisible();
  await statements.getByRole("switch", { name: /Daily x5944/ }).click();
  await statements.getByLabel("Delivery email").fill("test.customer@example.com");
  await statements.getByRole("button", { name: "Agree to terms and enroll" }).click();
  await statements.getByRole("tab", { name: "Documents" }).click();
  await statements.getByRole("button", { name: "Preview" }).first().click();
  await expect(statements.locator(".bank-stmt-preview")).toContainText("Account credit");
  await expect(page.locator("body")).not.toContainText(internalLabels);

  const statementDownloadPromise = page.waitForEvent("download");
  await statements.getByRole("button", { name: "Download", exact: true }).first().click();
  const statementDownload = await statementDownloadPromise;
  const statementPath = await statementDownload.path();
  expect(statementPath).not.toBeNull();
  const statementContents = readFileSync(statementPath!, "utf8");
  expect(statementContents).not.toMatch(internalLabels);
  expect(statementContents).not.toContain("Northstar Payroll");

  await page.goto("/#/dashboards/checking?sheet=reports");
  const reports = page.getByRole("dialog", { name: "Reports & export" });
  await expect(reports).toBeVisible();
  await reports.getByRole("radio", { name: "All", exact: true }).click();
  const csvDownloadPromise = page.waitForEvent("download");
  await reports.getByRole("button", { name: "Export all as CSV" }).click();
  const csvDownload = await csvDownloadPromise;
  const csvPath = await csvDownload.path();
  expect(csvPath).not.toBeNull();
  const csvContents = readFileSync(csvPath!, "utf8");
  expect(csvContents).not.toMatch(internalLabels);
  expect(csvContents).not.toContain("Northstar Payroll");
  expect(rawTransactions[0].name).toBe("STAFF FUNDING");
  expect(rawTransactions[2].name).toContain("simulated");
});

test("simulated deposit and Zelle rows do not affect customer activity tools", async ({ page }) => {
  await mockCustomerLedger(page);
  await page.setViewportSize({ width: 393, height: 853 });

  await page.goto("/#/dashboards/checking?sheet=deposit");
  const depositSheet = page.getByRole("dialog", { name: "Deposit" });
  await expect(depositSheet).toBeVisible();
  await expect(depositSheet).toContainText("Daily mobile deposit limit remaining: $5,000.00 of $5,000.00");

  await page.goto("/#/dashboards/checking?sheet=zelle");
  const zelleSheet = page.getByRole("dialog", { name: "Send money with Zelle®" });
  await expect(zelleSheet).toBeVisible();
  await zelleSheet.getByRole("tab", { name: "Activity" }).click();
  await expect(zelleSheet.getByText("ZELLE TO SAMPLE RECIPIENT")).toHaveCount(0);
  await expect(zelleSheet).toContainText("No Zelle® payments yet.");
});
