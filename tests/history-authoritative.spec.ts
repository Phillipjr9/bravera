import { test, expect, type Page, type Route } from "@playwright/test";

const openTransactions = "/#/dashboards/checking?view=transactions";

const session = {
  signedIn: true,
  pinVerified: true,
  user: {
    first: "Michael",
    last: "Anderson",
    email: "michael.anderson@example.com",
    memberSince: "2019",
    userId: "michael.anderson",
    hasPin: true,
  },
};

const account = {
  id: "checking",
  name: "Checking",
  kind: "deposit",
  type: "checking",
  number: "1234",
  fullNumber: "091310621234",
  balance: 1175.01,
  balanceLabel: "Available",
  description: "Checking",
  canSpend: true,
  isLocked: false,
};

const deletedTransaction = {
  id: "deleted-hardcoded-history",
  accountId: "checking",
  name: "DELETED HARDCODED HISTORY",
  amount: -25,
  date: "2024-11-25",
  description: "This entry was deleted by staff",
  category: "Other",
  status: "Posted",
  method: "Debit Card",
  reference: "DELETED-1",
};

const emptyLedger = { adjustments: { checking: 0 }, transactions: [] };
const ledgerWithDeletedTransaction = {
  adjustments: { checking: 0 },
  transactions: [deletedTransaction],
};

async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function mockCustomerApi(
  page: Page,
  ledgerHandler: (route: Route) => Promise<void>,
) {
  await page.route("**/api/auth/session", (route) => fulfillJson(route, session));
  await page.route("**/api/auth/lock", (route) => fulfillJson(route, { ok: true }));
  await page.route("**/api/auth/pin", (route) => fulfillJson(route, { ok: true, pinVerified: true, user: session.user }));
  await page.route("**/api/accounts", (route) => fulfillJson(route, { accounts: [account] }));
  await page.route("**/api/scheduled", (route) => fulfillJson(route, { items: [] }));
  await page.route("**/api/config/support", (route) => fulfillJson(route, { email: "", phone: "" }));
  await page.route("**/api/ledger", ledgerHandler);
}

async function seedLegacyLedgerCache(page: Page) {
  await page.addInitScript((ledger) => {
    window.localStorage.setItem("bravera-mobile-ledger", JSON.stringify(ledger));
    window.localStorage.setItem(
      "bravera-mobile-ledger:user:michael.anderson",
      JSON.stringify(ledger),
    );
  }, ledgerWithDeletedTransaction);
}

test("deleted history and hardcoded samples are not rehydrated from a legacy browser ledger", async ({ page }) => {
  await seedLegacyLedgerCache(page);
  await mockCustomerApi(page, async (route) => {
    // Keep the authoritative response pending long enough to catch a cached flash.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await fulfillJson(route, { ledger: emptyLedger });
  });

  await page.goto(openTransactions);
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No transactions found" })).toBeVisible();
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Sezzle", { exact: true })).toHaveCount(0);
  await expect(page.getByText("PlayStation", { exact: true })).toHaveCount(0);

  const cachedKeys = await page.evaluate(() => [
    window.localStorage.getItem("bravera-mobile-ledger"),
    window.localStorage.getItem("bravera-mobile-ledger:user:michael.anderson"),
  ]);
  expect(cachedKeys).toEqual([null, null]);
});

test("refresh removes history after staff delete it on the server", async ({ page }) => {
  let deletedOnServer = false;
  let ledgerRequests = 0;
  await mockCustomerApi(page, async (route) => {
    ledgerRequests += 1;
    await fulfillJson(route, {
      ledger: deletedOnServer ? emptyLedger : ledgerWithDeletedTransaction,
    });
  });

  await page.goto(openTransactions);
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toBeVisible();
  const requestsBeforeRefresh = ledgerRequests;
  deletedOnServer = true;

  await page.getByRole("button", { name: "Refresh transactions" }).click();
  await expect.poll(() => ledgerRequests).toBeGreaterThan(requestsBeforeRefresh);
  await expect(page.getByRole("heading", { name: "No transactions found" })).toBeVisible();
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toHaveCount(0);
});

test("a failed refresh clears stale history instead of presenting it as current", async ({ page }) => {
  let failLedger = false;
  await mockCustomerApi(page, async (route) => {
    if (failLedger) {
      await fulfillJson(route, { error: "Ledger unavailable" }, 503);
      return;
    }
    await fulfillJson(route, { ledger: ledgerWithDeletedTransaction });
  });

  await page.goto(openTransactions);
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toBeVisible();
  failLedger = true;

  await page.getByRole("button", { name: "Refresh transactions" }).click();
  await expect(page.getByRole("alert")).toContainText("Transaction history could not be loaded");
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toHaveCount(0);
});

test("PIN unlock refreshes history deleted while the session was locked", async ({ page }) => {
  let deletedOnServer = false;
  await mockCustomerApi(page, async (route) => {
    await fulfillJson(route, {
      ledger: deletedOnServer ? emptyLedger : ledgerWithDeletedTransaction,
    });
  });

  await page.goto("/#/dashboards/checking");
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toBeVisible();
  await page.goto("/#/dashboards/checking?view=settings");
  await page.getByRole("button", { name: "Security", exact: true }).click();
  await page.getByRole("button", { name: "Lock banking session now" }).click();
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
  deletedOnServer = true;

  const ledgerRefreshed = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/ledger",
  );
  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
  }
  await ledgerRefreshed;
  await expect(page.getByRole("heading", { name: "Hi, Michael" })).toBeVisible();
  await expect(page.getByText("DELETED HARDCODED HISTORY", { exact: true })).toHaveCount(0);
});
