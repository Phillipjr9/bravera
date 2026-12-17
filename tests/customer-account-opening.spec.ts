import { test, expect, type Page } from "@playwright/test";

const session = {
  signedIn: true,
  pinVerified: true,
  hasPin: true,
  user: {
    first: "Taylor",
    last: "Customer",
    email: "taylor@example.com",
    memberSince: "2020",
    userId: "taylor.customer",
  },
};

type AccountFixture = {
  id: string;
  name: string;
  kind: "deposit" | "credit" | "loan" | "escrow" | "wealth";
  type: "checking" | "savings" | "business" | "loans" | "mortgages" | "credit-cards" | "private-banking";
  number: string;
  balance: number;
  balanceLabel: string;
  description: string;
  canSpend: boolean;
  isLocked: boolean;
};

type CardFixture = {
  id: string;
  accountId: string;
  accountName: string;
  label: string;
  product: string;
  last4: string;
  network: string;
  holder: string;
  expires: string;
  active: boolean;
  settings?: { on?: boolean };
};

const checkingAccount: AccountFixture = {
  id: "checking-1",
  name: "Everyday Checking",
  kind: "deposit",
  type: "checking",
  number: "1221",
  balance: 50,
  balanceLabel: "Available",
  description: "Everyday Checking",
  canSpend: true,
  isLocked: false,
};
const savingsAccount: AccountFixture = {
  id: "savings-1",
  name: "Rainy Day Savings",
  kind: "deposit",
  type: "savings",
  number: "3434",
  balance: 125,
  balanceLabel: "Available",
  description: "Rainy Day Savings",
  canSpend: true,
  isLocked: false,
};
const cardAccount: AccountFixture = {
  id: "card-1",
  name: "Bravera Visa",
  kind: "credit",
  type: "credit-cards",
  number: "5656",
  balance: 10,
  balanceLabel: "Current balance",
  description: "Bravera Visa",
  canSpend: false,
  isLocked: false,
};

async function mockCustomerDashboard(
  page: Page,
  getAccounts: () => AccountFixture[],
  getCards: () => CardFixture[] = () => [],
) {
  await page.route("**/api/auth/session", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ signedIn: true, pinVerified: true, user: { ...session.user, hasPin: true } }),
  }));
  await page.route("**/api/accounts", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ accounts: getAccounts() }),
  }));
  await page.route("**/api/customer/cards", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ cards: getCards(), persistent: true }),
  }));
  await page.route("**/api/ledger", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ ledger: { adjustments: {}, transactions: [] } }),
  }));
  await page.route("**/api/scheduled", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ items: [] }),
  }));
  await page.route("**/api/customer/messages", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ messages: [] }),
  }));
}

test("the dashboard and Manage Card screen use the signed-in customer's database cards", async ({ page }) => {
  const customerCards: CardFixture[] = [
    {
      id: "card-everyday",
      accountId: checkingAccount.id,
      accountName: checkingAccount.name,
      label: "Everyday debit",
      product: "Bravera Visa Debit",
      last4: "1229",
      network: "Visa Debit",
      holder: "Taylor Customer",
      expires: "07/30",
      active: true,
    },
    {
      id: "card-virtual",
      accountId: checkingAccount.id,
      accountName: checkingAccount.name,
      label: "Virtual debit",
      product: "Bravera Visa Debit",
      last4: "8842",
      network: "Visa Debit",
      holder: "Taylor Customer",
      expires: "08/30",
      active: true,
      settings: { on: false },
    },
  ];
  await mockCustomerDashboard(page, () => [checkingAccount], () => customerCards);
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking");

  const homeCard = page.locator(".bank-card").filter({ hasText: "TAYLOR CUSTOMER" });
  await expect(homeCard).toHaveCount(1);
  await expect(homeCard).toContainText("Everyday Checking x1229");
  await expect(homeCard).not.toContainText("JUSTINE REGINA CARRIL");

  await page.goto("/#/dashboards/checking?view=manage-card");
  const manageCard = page.locator(".bank-manage-card-page");
  await expect(manageCard.getByRole("heading", { name: /Manage card/ })).toContainText("Everyday Checking x1229");
  await expect(manageCard).toContainText("TAYLOR CUSTOMER");
  await expect(manageCard).toContainText("Bravera Visa Debit");
  await expect(manageCard).toContainText("Exp 07/30");
  await expect(manageCard).toContainText("1229");

  const cardPicker = manageCard.getByLabel("Choose a card");
  await cardPicker.selectOption("card-virtual");
  await expect(manageCard).toContainText("8842");
  const activeSwitch = manageCard.getByRole("switch", { name: "Card active" });
  await expect(activeSwitch).toHaveAttribute("aria-checked", "false");

  let submittedStatus: unknown;
  await page.route("**/api/customer/cards/card-virtual", async (route) => {
    submittedStatus = route.request().postDataJSON();
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ok: true, id: "card-virtual", on: true, active: true }),
    });
  });
  await activeSwitch.click();
  await expect(activeSwitch).toHaveAttribute("aria-checked", "true");
  expect(submittedStatus).toEqual({ on: true });
});

test("customers without cards see an empty state instead of another customer's card", async ({ page }) => {
  await mockCustomerDashboard(page, () => [checkingAccount]);
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking");

  const homeCard = page.locator(".bank-card").filter({ hasText: "Manage your cards" });
  await expect(homeCard).toContainText("No card assigned");
  await expect(homeCard).not.toContainText("5944");
  await expect(homeCard).not.toContainText("JUSTINE REGINA CARRIL");

  await page.goto("/#/dashboards/checking?view=manage-card");
  const manageCard = page.locator(".bank-manage-card-page");
  await expect(manageCard.getByRole("heading", { name: /Manage card/ })).toContainText("No card assigned");
  await expect(manageCard).toContainText("No cards are currently associated with your accounts.");
});

test("the cash summary includes deposit accounts across product dashboards and can be swiped to open another account", async ({ page }) => {
  await mockCustomerDashboard(page, () => [checkingAccount, savingsAccount, cardAccount]);
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking");

  await expect(page.getByRole("heading", { name: "Hi, Taylor" })).toBeVisible();
  await expect(page.getByText("2 Accounts", { exact: true })).toBeVisible();
  await expect(page.locator(".bank-cash-card").first()).toContainText("$175.00");

  const carousel = page.locator(".bank-account-carousel");
  await carousel.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  const addAccountPanelDot = page.getByRole("button", { name: "Add account panel" });
  await expect(addAccountPanelDot).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Add account", exact: true }).click();

  const sheet = page.getByRole("dialog", { name: "Add an account" });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Account name").fill("Travel savings");
  await sheet.getByLabel("Account type").selectOption("savings");

  let submittedBody: unknown;
  await page.route("**/api/customer/accounts", async (route) => {
    submittedBody = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        account: {
          id: "savings-2",
          name: "Travel savings",
          kind: "deposit",
          type: "savings",
          number: "7878",
          balance: 0,
          balanceLabel: "Available",
          description: "Travel savings",
          canSpend: true,
          isLocked: false,
        },
      }),
    });
  });
  await sheet.getByRole("button", { name: "Open account" }).click();

  await expect(page.getByRole("status")).toContainText("A Bravera admin can now fund it.");
  await expect(page.getByText("3 Accounts", { exact: true })).toBeVisible();
  await expect(page.locator(".bank-cash-card").first()).toContainText("$175.00");
  expect(submittedBody).toEqual({ name: "Travel savings", productType: "savings" });

  await page.getByRole("button", { name: "View all", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
  await expect(page.locator(".bank-account-row")).toHaveCount(4);
  await expect(page.locator(".bank-account-row").filter({ hasText: "Travel savings" })).toBeVisible();
});

test("refreshes accounts when a customer returns to an already-open dashboard", async ({ page }) => {
  let accountRequestCount = 0;
  await mockCustomerDashboard(page, () => {
    accountRequestCount += 1;
    return accountRequestCount === 1 ? [checkingAccount] : [checkingAccount, savingsAccount];
  });
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking");
  await expect(page.getByText("1 Accounts", { exact: true })).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("2 Accounts", { exact: true })).toBeVisible();
  expect(accountRequestCount).toBeGreaterThanOrEqual(2);

  await page.getByRole("button", { name: "View all", exact: true }).click();
  await expect(page.locator(".bank-account-row")).toHaveCount(2);
  await expect(page.locator(".bank-account-row").filter({ hasText: "Rainy Day Savings" })).toBeVisible();
});

test("customers with no accounts can still open their first account", async ({ page }) => {
  await mockCustomerDashboard(page, () => []);
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/dashboards/checking");

  await expect(page.getByRole("heading", { name: "Start with your first account" })).toBeVisible();
  await page.getByRole("button", { name: "Add account", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Add an account" });
  await sheet.getByLabel("Account name").fill("First checking");

  await page.route("**/api/customer/accounts", (route) => route.fulfill({
    status: 201,
    contentType: "application/json",
    body: JSON.stringify({
      account: {
        id: "first-checking",
        name: "First checking",
        kind: "deposit",
        type: "checking",
        number: "9090",
        balance: 0,
        balanceLabel: "Available",
        description: "First checking",
        canSpend: true,
        isLocked: false,
      },
    }),
  }));
  await sheet.getByRole("button", { name: "Open account" }).click();
  await expect(page.getByRole("heading", { name: "Hi, Taylor" })).toBeVisible();
  await expect(page.getByText("1 Accounts", { exact: true })).toBeVisible();
  await expect(page.locator(".bank-cash-card").first()).toContainText("$0.00");
});
