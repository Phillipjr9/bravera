import { test, expect, type Page } from "@playwright/test";

const open = "/#/dashboards/checking";

const UNLOCKED_SESSION = {
  signedIn: true,
  pinVerified: true,
  hasPin: true,
  user: {
    first: "Michael",
    last: "Anderson",
    email: "michael.anderson@example.com",
    memberSince: "2019",
    userId: "michael.anderson",
  },
};

const SKIP_UNLOCKED_SESSION =
  /login page|password visibility|signup validates|legacy users|auth pages|marketing header|staff console|role gating|AML monitoring|admin case notes|super admin can assign/i;

async function seedUnlockedSession(page: Page) {
  await page.addInitScript((session) => {
    window.localStorage.setItem("bravera-session", JSON.stringify(session));
  }, UNLOCKED_SESSION);
}

test.beforeEach(async ({ page }, testInfo) => {
  if (SKIP_UNLOCKED_SESSION.test(testInfo.title)) return;

  await seedUnlockedSession(page);
  await page.goto(open);
  await page.evaluate(async () => {
    const loginResponse = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: "michael.anderson",
        password: "bravera2024",
      }),
    });
    if (!loginResponse.ok) {
      throw new Error(`Login failed: ${loginResponse.status}`);
    }

    const pinResponse = await fetch("/api/auth/pin", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "1234" }),
    });
    if (!pinResponse.ok) {
      throw new Error(`PIN verification failed: ${pinResponse.status}`);
    }
  });
  await page.reload();
});

for (const [type, account] of [
  ["checking", "Checking"],
  ["business", "Business Checking"],
  ["savings", "Savings"],
  ["loans", "Auto Loan"],
  ["mortgages", "Home Mortgage"],
  ["credit-cards", "Rewards Visa"],
  ["private-banking", "Private Checking"],
]) {
  test(`${type} has the native mobile layout`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/#/dashboards/${type}`);
    await expect(
      page.getByRole("heading", { name: "Hi, Michael" }),
    ).toBeVisible();
    await expect(
      page.locator(".bank-account-carousel .bank-account-name").first(),
    ).toHaveText(account);
    await expect(
      page.getByRole("button", { name: "Transfer", exact: true }),
    ).toBeVisible();
    await expect(page.locator("footer")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test("carousel and all-account navigation work", async ({ page }) => {
  await page.goto(open);
  await expect(page.getByRole("button", { name: "Add a linked account" })).toBeVisible();
  await page.getByRole("button", { name: "Next account" }).click();
  await expect
    .poll(() =>
      page
        .locator(".bank-account-carousel")
        .evaluate((node) => node.scrollLeft),
    )
    .toBeGreaterThan(100);
  await page.getByRole("button", { name: "View all", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Accounts", exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "View Business Checking transactions",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/dashboards\/business\?view=transactions/);
  await expect(
    page.getByRole("heading", { name: "Transactions", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".bank-account-name")).toHaveText(
    "Business Checking",
  );
});

test("history groups, search and transaction filters work", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "See more" }).click();
  await expect(
    page.getByRole("heading", { name: "Mon, Nov 25" }),
  ).toBeVisible();
  await expect(
    page.getByText("Need to call to dispute overage."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Search transactions", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search transactions" })
    .fill("EL GRAN");
  await expect(
    page.locator(".bank-history-list .bank-transaction"),
  ).toHaveCount(3);
  await page
    .getByRole("textbox", { name: "Search transactions" })
    .fill("no merchant exists");
  await expect(
    page.getByRole("heading", { name: "No transactions found" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page
    .getByRole("combobox", { name: "Filter transactions" })
    .selectOption("credits");
  await expect(
    page.locator(".bank-history-list .bank-transaction"),
  ).toHaveCount(1);
  await expect(page.locator(".bank-history-list")).toContainText("ATM DEPOSIT");
});

test("transaction details save local notes and attach images", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: /EL GRAN RESTAURANTE/ }).click();
  await expect(
    page.getByRole("heading", { name: "Details", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("$104.80", { exact: true })).toBeVisible();
  await expect(page.getByText("$9.54", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add Notes" }).click();
  await page
    .getByRole("textbox", { name: "Your note" })
    .fill("Dinner with family. Save this receipt.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.locator(".bank-saved-note")).toHaveText(
    "Dinner with family. Save this receipt.",
  );
  await page.getByLabel("Attach transaction image").setInputFiles({
    name: "sample-receipt.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z1cAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(
    page.getByRole("img", { name: "Attachment: sample-receipt.png" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove attachment" }).click();
  await expect(
    page.getByRole("img", { name: "Attachment: sample-receipt.png" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".bank-saved-note")).toHaveText(
    "Dinner with family. Save this receipt.",
  );
});

test("transfer updates both local balances and survives refresh", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("100");
  await page.getByRole("button", { name: "Submit transfer" }).click();
  await expect(
    page.getByRole("heading", { name: "Transfer complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,075.01");
  await page.getByRole("button", { name: "Next account" }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").nth(1),
  ).toContainText("$4,730.25");
  await page.reload();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,075.01");
});

test("deposit and payment update activity", async ({ page }) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("50");
  await page
    .getByRole("button", { name: "Use a sample check instead" })
    .click();
  await page.getByRole("button", { name: "Submit deposit" }).click();
  await expect(
    page.getByRole("heading", { name: "Deposit complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,225.01");
  await page.getByRole("button", { name: "Pay", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("25");
  await page.getByRole("button", { name: "Submit payment" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,200.01");
});

test("locking the session requires the assigned PIN", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page
    .getByRole("button", { name: "Lock session", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Enter passcode" }),
  ).toBeVisible();
  for (const digit of ["0", "0", "0", "0"])
    await page
      .getByRole("button", { name: `Digit ${digit}`, exact: true })
      .click();
  await expect(
    page.getByText("That PIN is incorrect. Try again."),
  ).toBeVisible();
  for (const digit of ["1", "2", "3", "4"])
    await page
      .getByRole("button", { name: `Digit ${digit}`, exact: true })
      .click();
  await expect(
    page.getByRole("heading", { name: "Hi, Michael" }),
  ).toBeVisible();
});

test("menu switches account types and Escape dismisses it", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("link", { name: "Mortgages", exact: true }).click();
  await expect(page).toHaveURL(/dashboards\/mortgages$/);
  await expect(page.locator(".bank-account-name").first()).toHaveText(
    "Home Mortgage",
  );
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("mobile messages stay in the conversation", async ({ page }) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Message", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Write a message" })
    .fill("Can I try scheduling a meeting?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByText("Can I try scheduling a meeting?", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Message saved in your account/)).toBeVisible();
});

test("Windows desktop renders full-window online banking (no phone frame) and marketing site remains intact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(open);
  await expect(page.locator(".bank-phone")).toHaveCount(0);
  const layout = await page.locator(".bank-web-layout").boundingBox();
  expect(layout?.width).toBe(1440);
  await expect(page.locator(".bank-web-sidebar")).toBeVisible();
  await expect(page.locator(".bank-web-accounts-grid .bank-web-account-tile")).toHaveCount(3);
  await expect(
    page.getByRole("region", { name: "Selected account details" }),
  ).toContainText("091310615");
  await expect(
    page.getByRole("button", { name: "Lock session", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to Bravera" }).click();
  await expect(
    page.getByRole("button", { name: "Quick Links", exact: true }),
  ).toBeVisible();
  await expect(page.locator("footer")).toHaveCount(1);
});

test("Windows split master-detail inspector and live resize to mobile view work seamlessly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(open);
  await page
    .locator(".bank-web-primary-nav")
    .getByRole("button", { name: "Transactions" })
    .click();
  await expect(page.locator(".bank-web-split")).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Transaction details inspector" }),
  ).toContainText("Details");
  await page
    .locator(".bank-web-split-list")
    .getByRole("button", { name: /EL GRAN RESTAURANTE/ })
    .first()
    .click();
  await expect(
    page.getByRole("complementary", { name: "Transaction details inspector" }),
  ).toContainText("ELGRANREST#1298461YOURTOWNST");

  // Resize down to mobile -> switches cleanly to Mobile View
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".bank-phone")).toHaveCount(1);
  await expect(page.locator(".bank-web-sidebar")).toHaveCount(0);
});

test("transfer validates funds and keeps source and destination distinct", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("999999");
  await page.getByRole("button", { name: "Submit transfer" }).click();
  await expect(page.getByRole("alert")).toContainText("exceeds");
  await page
    .getByRole("combobox", { name: "From", exact: true })
    .selectOption("savings");
  await expect(
    page.getByRole("combobox", { name: "To", exact: true }),
  ).toHaveValue("checking");
  await page.getByRole("spinbutton", { name: "Amount" }).fill("10");
  await page.getByRole("button", { name: "Submit transfer" }).click();
  await expect(
    page.getByRole("heading", { name: "Transfer complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,185.01");
});

test("options hide balances, profile changes persist, and search closes", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Account options" }).click();
  await page
    .getByRole("button", { name: "Hide balances", exact: true })
    .click();
  await expect(page.locator(".bank-account-balance").first()).toHaveText(
    "****",
  );
  await page.getByRole("button", { name: "Open profile" }).click();
  await page.getByRole("textbox", { name: "Display name" }).fill("Taylor");
  await page.getByRole("button", { name: "Save display name" }).click();
  await expect(page.getByRole("heading", { name: "Hi, Taylor" })).toBeVisible();
  await page.getByRole("button", { name: "Transaction options" }).click();
  await expect(
    page.getByRole("textbox", { name: "Search transactions" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Search transactions", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Search transactions" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".bank-account-balance")).toHaveText("****");
});

test("small phones and reduced motion keep all screens usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(open);
  await expect(
    page.getByRole("heading", { name: "Hi, Michael" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByRole("button", { name: "See more" }).click();
  await expect(
    page.getByRole("heading", { name: "Transactions", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /EL GRAN RESTAURANTE/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Add Notes" }).click();
  await expect(page.getByRole("textbox", { name: "Your note" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("paying a Bravera credit card or loan updates both balances", async ({
  page,
}) => {
  await page.goto("/#/dashboards/credit-cards");
  await page.getByRole("button", { name: "Pay", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Payee" })).toHaveValue(
    "acct:rewards-card",
  );
  await page.getByRole("button", { name: /Min due/ }).click();
  await page.getByRole("button", { name: "Submit payment" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment complete" }),
  ).toBeVisible();
  await expect(page.getByText(/Confirmation #BRV-/)).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,249.32");
  await page.goto(open);
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,140.01");
});

test("account info shows routing number, revealable account number, and card controls", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "See more" }).click();
  await page.getByRole("button", { name: "Account information" }).click();
  await expect(page.getByText("091310615")).toBeVisible();
  await expect(page.getByText("••••••1234")).toBeVisible();
  await page
    .getByRole("button", { name: "Show full account number" })
    .click();
  await expect(page.getByText("8010011234")).toBeVisible();
  await page.getByRole("button", { name: "Card controls" }).click();
  await expect(
    page.getByRole("heading", { name: "Card Management" }),
  ).toBeVisible();
  await page.getByRole("switch", { name: "Card activation" }).click();
  await expect(page.locator(".bank-card-visual .bank-card-status")).toHaveText(
    "Locked",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".bank-status-label")).toContainText("Card frozen");
});

test("card management mirrors Bravera's real controls: limits, travel, wallet, regions, lost card", async ({
  page,
}) => {
  await page.goto("/#/dashboards/checking?sheet=cards");
  await expect(
    page.getByRole("heading", { name: "Card Management" }),
  ).toBeVisible();
  await expect(page.locator(".bank-card-visual")).toContainText("Michael Anderson");

  // Spending limits validation + save
  await page.getByRole("spinbutton", { name: "Per transaction" }).fill("6000");
  await page.getByRole("button", { name: "Save limits" }).click();
  await expect(page.getByRole("alert")).toContainText("cannot exceed");
  await page.getByRole("spinbutton", { name: "Per transaction" }).fill("750");
  await page.getByRole("button", { name: "Save limits" }).click();
  await expect(page.locator(".bank-toast")).toContainText("limits updated");

  // Travel alert
  await page.getByRole("textbox", { name: "Destination" }).fill("Montana");
  await page.getByLabel("Departure").fill("2024-12-20");
  await page.getByLabel("Return").fill("2024-12-28");
  await page.getByRole("button", { name: "Add travel notice" }).click();
  await expect(page.locator(".bank-travel-item")).toContainText("Montana");

  // Regions / wallet
  await page.getByRole("switch", { name: "International transactions" }).click();
  await page.getByRole("button", { name: "Add to Apple Wallet" }).click();
  await expect(page.getByText("In mobile wallet")).toBeVisible();

  // Parental controls
  await page.getByRole("switch", { name: "Parental controls" }).click();
  await page.getByRole("spinbutton", { name: "Weekly spending cap" }).fill("150");
  await page.getByRole("button", { name: "Save cap" }).click();
  await expect(page.locator(".bank-toast")).toContainText("weekly cap saved");

  // Report lost -> replacement
  await page.getByRole("button", { name: "Report lost or stolen" }).click();
  await page.getByRole("button", { name: /Yes, report it lost/ }).click();
  await expect(page.locator(".bank-card-visual .bank-card-status")).toHaveText(
    "Reported lost",
  );
  await page.getByRole("button", { name: "Activate replacement card" }).click();
  await expect(page.locator(".bank-card-visual .bank-card-status")).toHaveText(
    "Active",
  );
  await page.reload();
  await expect(page.locator(".bank-travel-item")).toContainText("Montana");
});

test("alerts engine fires from settings thresholds and notification center filters", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: /Alerts/ }).first().click();
  await expect(page.getByRole("heading", { name: "Alerts", exact: true })).toBeVisible();
  await expect(page.getByText(/payment due/i).first()).toBeVisible();
  await expect(page.getByRole("radio", { name: "Money" })).toBeVisible();

  await page.getByRole("radio", { name: "Security" }).click();
  await expect(page.getByText(/Card turned off|reported lost|Travel notice/).first()).toBeVisible();

  // Dismiss + persistence are asserted in the "All" view, since a reload
  // resets the selected filter to All.
  await page.getByRole("radio", { name: "All" }).click();
  const firstItem = page.locator(".bank-notif-item").first();
  await expect(firstItem).toBeVisible();
  const before = await page.locator(".bank-notif-item").count();
  await firstItem.getByRole("button", { name: /Dismiss/ }).click();
  await expect(page.locator(".bank-notif-item")).toHaveCount(before - 1);
  await page.reload();
  await page.getByRole("button", { name: /Alerts/ }).first().click();
  await expect(page.locator(".bank-notif-item")).toHaveCount(before - 1);

  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByText("No alerts")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Alerts/ }).first().click();
  await expect(page.getByText("No alerts")).toBeVisible();
});

test("recurring transfer creates a schedulable series with cancel and run now", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await page.getByRole("combobox", { name: "Frequency" }).selectOption("Monthly");
  await page.getByRole("spinbutton", { name: "Amount" }).fill("40");
  await page.getByRole("button", { name: "Submit transfer" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: /Scheduled & recurring/ }).first().click();
  await expect(page.locator(".bank-sched-item").first()).toContainText("$40.00");
  await expect(page.getByText("Monthly", { exact: true })).toBeVisible();
  await expect(page.getByText(/Next:/)).toBeVisible();

  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.locator(".bank-toast")).toContainText("completed");
  await page.getByRole("button", { name: "Cancel series" }).click();
  await expect(page.getByText("Nothing scheduled")).toBeVisible();
});

test("reports compute category spending and export CSV", async ({ page }) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Reports & export" }).first().click();
  await expect(page.getByText("Spending by category")).toBeVisible();
  await expect(page.getByText("Money in")).toBeVisible();
  await expect(page.getByText("Net change")).toBeVisible();

  await page.getByRole("radio", { name: "This month" }).click();
  await expect(page.getByText("Spending by category")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export this month as CSV/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/bravera-checking-month\.csv/);
});

test("in-app branch and ATM locator searches real Bravera cities", async ({ page }) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: /Branch & ATM locator/ }).first().click();
  await expect(page.getByText(/location/).first()).toBeVisible();
  await page.getByRole("textbox", { name: "Search branches and ATMs" }).fill("Dickinson");
  await expect(page.getByText("Bravera Dickinson")).toBeVisible();
  await expect(page.getByText("Bravera Minot")).toHaveCount(0);
  await page.getByRole("link", { name: "Bravera Dickinson" }).click();
  await expect(page).toHaveURL(/dickinson-downtown/);
});

test("auto-lock setting is enforced and Lock now returns to passcode", async ({ page }) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Lock now", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
  for (const digit of ["1", "2", "3", "4"])
    await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hi, Michael" })).toBeVisible();
  await expect(page.locator(".bank-status-label")).toContainText("Online banking");
});

test("settings persist alerts, auto-lock, statements and default account on mobile and desktop", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("radio", { name: "15 min" }).click();
  await page.getByRole("switch", { name: "Promotional emails" }).click();
  await page.getByRole("radio", { name: "Paper by mail" }).click();
  await page.getByRole("combobox", { name: /Default account/ }).selectOption("savings");
  await page.getByRole("spinbutton", { name: "Large purchase over" }).fill("500");
  await page.getByRole("button", { name: "Save alert amounts" }).click();
  await page.reload();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(open);
  await page.locator(".bank-web-primary-nav").getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("radio", { name: "15 min" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "Promotional emails" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Paper by mail" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("combobox", { name: /Default account/ })).toHaveValue("savings");
  await expect(page.getByRole("spinbutton", { name: "Large purchase over" })).toHaveValue("500");
});

test("real Bravera card pages render: Card Security and Personal Credit Cards", async ({ page }) => {
  await page.goto("/#/digital-services/card-management");
  await expect(page.getByRole("heading", { name: "Card Security" })).toBeVisible();
  await expect(page.getByText("Turn your card on and off.")).toBeVisible();
  await expect(page.getByText("Set parental controls and monitoring.")).toBeVisible();
  await page.getByRole("button", { name: "Can I temporarily lock my card?" }).click();
  await expect(page.getByText(/Card Management" tab/)).toBeVisible();
  await page.getByRole("link", { name: "Open Card Management" }).click();
  await expect(page).toHaveURL(/sheet=cards/);
  await expect(page.getByRole("heading", { name: "Card Management" })).toBeVisible();

  await page.goto("/#/personal/personal-credit-cards");
  await expect(page.getByRole("heading", { name: "BRAVE Visa Signature® Card" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "BRAVE Visa Platinum® Card" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Apply Now/ }).first()).toHaveAttribute("href", /loanspq\.com/);
  await expect(page.getByRole("table")).toContainText("20.92% APR for purchases, balance transfers and cash advances");
  await page.getByRole("button", { name: "Payment Information" }).click();
  await expect(page.getByText("PO Box 605789")).toBeVisible();
});

test("statements compute period summary and daily deposit limit is enforced", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("5001");
  await page
    .getByRole("button", { name: "Use a sample check instead" })
    .click();
  await page.getByRole("button", { name: "Submit deposit" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "remaining daily mobile deposit limit",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Account options" }).click();
  await page
    .getByRole("button", { name: "Statements & exports", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Statements", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".bank-stmt-summary")).toContainText("$1,175.01");
});

test("transaction details show metadata and flag for review", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: /EL GRAN RESTAURANTE/ }).click();
  await expect(page.getByText("Pending", { exact: true })).toBeVisible();
  await expect(page.getByText("Debit Card ••1234")).toBeVisible();
  await page.getByRole("button", { name: "Report an issue" }).click();
  await expect(
    page.getByRole("button", { name: "Flagged for review" }),
  ).toBeVisible();
});

test("refreshing transactions shows banking shimmer skeleton then reveals rows", async ({
  page,
}) => {
  await page.goto(open);
  await expect(
    page.getByRole("button", { name: /YOUR TOWN CINEMA/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Refresh transactions" }).click();
  await expect(
    page.getByRole("status", { name: "Loading transactions" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /YOUR TOWN CINEMA/ }),
  ).toBeVisible();

  await page.getByRole("button", { name: "See more" }).click();
  await expect(page.getByRole("heading", { name: "Mon, Nov 25" })).toBeVisible();
  await page.getByRole("button", { name: "Refresh transactions" }).click();
  await expect(
    page.getByRole("status", { name: "Loading transactions" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mon, Nov 25" })).toBeVisible();
});

test("Bravera Zelle page renders official guide, FAQs, and launches mobile banking", async ({
  page,
}) => {
  await page.goto("/#/digital-services/zelle");
  await expect(
    page.getByRole("heading", {
      name: /Send and receive money with Zelle/,
    }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fast" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Safe" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Convenient" })).toBeVisible();
  await page
    .getByRole("button", { name: "Can I cancel a Zelle® payment?" })
    .click();
  await expect(page.getByText(/Cancel This Payment/)).toBeVisible();
  await page
    .getByRole("link", { name: /Send money with Zelle/ })
    .click();
  await expect(page).toHaveURL(/dashboards\/checking\?sheet=zelle/);
  await expect(
    page.getByRole("heading", { name: "Send money with Zelle®" }),
  ).toBeVisible();
});

test("Zelle send, request, and pending unenrolled cancellation work like real banking", async ({
  page,
}) => {
  await page.goto(open);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page
    .getByRole("button", { name: "Send money with Zelle®", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Send money with Zelle®" }),
  ).toBeVisible();

  // Send to unenrolled recipient Alex Rivera -> Pending -> Cancel This Payment refunds balance
  await page
    .getByRole("combobox", { name: "Recipient" })
    .selectOption("zc-alex");
  await page.getByRole("spinbutton", { name: "Amount" }).fill("50");
  await page.getByRole("button", { name: "Send with Zelle®" }).click();
  await expect(
    page.getByRole("heading", { name: "Zelle® invite sent (Pending)" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View Zelle® activity" }).click();
  await expect(
    page.locator(".bank-zelle-activity").getByText(/ZELLE TO ALEX RIVERA/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel This Payment" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();

  // Request money and simulate fulfillment -> credits Checking
  await page.getByRole("tab", { name: "Request" }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("25");
  await page.getByRole("button", { name: "Request with Zelle®" }).click();
  await expect(
    page.getByRole("heading", { name: "Zelle® request sent" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open Activity" }).click();
  await page.getByRole("button", { name: "Simulate paid" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.locator(".bank-account-carousel .bank-account-card").first(),
  ).toContainText("$1,200.01");
});

test("overdraft coverage explains real fees and Reg E opt-in is reversible", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=overdraft");
  await expect(page.getByText(/overdraft fee of \$35\.00/)).toBeVisible();
  await expect(page.getByText(/capped at 4\s*fees per day/)).toBeVisible();
  await expect(page.getByText(/Regulation E/)).toBeVisible();
  await expect(page.locator(".bank-odp-status strong")).toHaveText("Not opted in");
  await page.getByRole("button", { name: /Opt in to debit card overdraft coverage/ }).click();
  await page.getByRole("button", { name: "Yes, opt in" }).click();
  await expect(page.locator(".bank-odp-status strong")).toHaveText("Opted in");
  await page.getByRole("button", { name: "Change election to decline" }).click();
  await expect(page.locator(".bank-odp-status strong")).toHaveText("Not opted in");
});

test("giving center enforces $5 minimum, splits round-ups and records tax receipt", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=give");
  await expect(page.getByRole("tab", { name: "Savings Center" })).toBeVisible();
  await expect(page.locator(".bank-goal").first()).toContainText("Emergency fund");

  await page.getByRole("tab", { name: "Giving Center" }).click();
  await page.getByRole("textbox", { name: "Find your charity or cause" }).fill("EIN 45-0359303");
  await expect(page.getByText("Great Plains Food Bank")).toBeVisible();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("3");
  await page.getByRole("button", { name: /Donate/ }).click();
  await expect(page.getByRole("alert")).toContainText("minimum donation amount is $5");

  await page.getByRole("spinbutton", { name: "Amount" }).fill("25");
  await page.getByRole("switch", { name: "Donate anonymously" }).click();
  await page.getByRole("button", { name: /Donate \$25/ }).click();
  await expect(page.locator(".bank-toast")).toContainText("Tax receipt issued immediately");

  await page.getByRole("tab", { name: "Round-ups" }).click();
  await page.getByRole("button", { name: /Simulate a round-up purchase/ }).click();
  await expect(page.locator(".bank-give-history")).toContainText("Round-up");
  await page.reload();
  await page.goto("/#/dashboards/checking");
  await expect(page.locator(".bank-transaction-list")).toContainText("DONATION \u2014 GREAT PLAINS FOOD BANK");
});

test("switch kit collects payroll details, updates bill switch list and persists", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=switchkit");
  await expect(page.getByText("091310615")).toBeVisible();
  await page.getByRole("textbox", { name: "Employer / payroll provider" }).fill("Prairie Mechanical LLC");
  await page.getByRole("textbox", { name: "Bravera account number" }).fill("8010011234");
  await page.getByRole("button", { name: /Submit deposit switch/ }).click();
  await expect(page.getByText("Deposit switch submitted").first()).toBeVisible();
  await expect(page.getByText("100% of each paycheck to Bravera")).toBeVisible();

  await page.getByRole("tab", { name: "Bill Switch" }).click();
  await page
    .locator(".bank-travel-item", { hasText: "MIDCO FIBER INTERNET" })
    .getByRole("button", { name: "Add" })
    .click();
  await page
    .locator(".bank-travel-item", { hasText: "MIDCO FIBER INTERNET" })
    .getByRole("button", { name: "Switch", exact: true })
    .click();
  await expect(page.locator(".bank-card-status")).toHaveText("Switched");
  await page.reload();
  await page.goto("/#/dashboards/checking?sheet=switchkit");
  await page.getByRole("tab", { name: "Bill Switch" }).click();
  await expect(page.locator(".bank-card-status")).toHaveText("Switched");
});

test("tax documents enroll per account and download a labeled sample", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=taxdocs");
  await expect(page.getByText(/1098 — Mortgage Interest Statement/)).toBeVisible();
  await expect(page.getByText(/1099-INT/).first()).toBeVisible();
  const row = page.locator(".bank-tax-item", { hasText: "1098" });
  await expect(row.locator(".bank-card-status")).toHaveText("By mail");
  await row.getByRole("button", { name: "Enroll in eTax statements" }).click();
  await expect(row.locator(".bank-card-status")).toHaveText("Enrolled");
  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: "View sample" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain("1098");
  await page.reload();
  await page.goto("/#/dashboards/checking?sheet=taxdocs");
  await expect(page.locator(".bank-tax-item", { hasText: "1098" }).locator(".bank-card-status")).toHaveText("Enrolled");
});

test("rewards balance redeems for cash that posts to checking", async ({ page }) => {
  await page.goto("/#/dashboards/credit-cards");
  await page.getByRole("button", { name: "Open rewards redemption" }).click();
  await expect(page.getByText(/rewards balance/)).toBeVisible();
  const bal = await page.locator(".bank-rewards-hero strong").innerText();
  expect(bal.replace(/,/g, "")).toMatch(/^\d+ points$/);
  await expect(page.locator(".bank-form-intro")).toContainText("$650.35 of purchases");
  await page
    .locator(".bank-sheet-body")
    .getByRole("button", { name: "Redeem", exact: true })
    .first()
    .click();
  await expect(page.locator(".bank-toast")).toContainText("Redeemed");
  await expect(page.getByText("Redemption history")).toBeVisible();
});

test("check images on card items and stop payment on ACH items use real rules", async ({ page }) => {
  // Check images apply to card / ATM items
  await page.goto(open);
  await page.getByRole("button", { name: /YOUR TOWN CINEMA/ }).click();
  await page.getByRole("button", { name: "View Check Images" }).click();
  await expect(page.getByText("Check front")).toBeVisible();
  await expect(page.getByText("Check back — endorsement")).toBeVisible();
  await expect(page.getByText(/free to view for 18 months/)).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Back" }).click();

  // Stop payment applies to ACH / check items only — debit card items must not offer it
  await page.getByRole("button", { name: "See more" }).click();
  await page.getByRole("button", { name: /YOUR TOWN UTILITIES/ }).click();
  await expect(page.getByRole("button", { name: "Stop payment on this item" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View Check Images" })).toHaveCount(0);
  await page.getByRole("button", { name: "Stop payment on this item" }).click();
  await expect(page.getByText(/\$30\.00 fee/)).toBeVisible();
  await page.getByRole("textbox", { name: "Check number" }).fill("1042");
  await page.getByRole("textbox", { name: "Payee" }).fill("Your Town Utilities");
  await page.getByRole("spinbutton", { name: "Check amount" }).fill("76.46");
  await page.getByRole("button", { name: /Place stop payment/ }).click();
  await expect(page.getByText(/Check 1042 — Your Town Utilities/)).toBeVisible();

  // Validation: invalid check number is rejected with an explanation
  await page.getByRole("textbox", { name: "Check number" }).fill("12");
  await page.getByRole("textbox", { name: "Payee" }).fill("X");
  await page.getByRole("spinbutton", { name: "Check amount" }).fill("10");
  await page.getByRole("button", { name: /Place stop payment/ }).click();
  await expect(page.getByRole("alert")).toContainText("3-8 digits");

  await page.reload();
  await page.goto("/#/dashboards/checking?sheet=stop-payments");
  await expect(page.getByText(/Check 1042 — Your Town Utilities/)).toBeVisible();
});

test("linked institutions compute net worth and can be linked or unlinked", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=linked");
  await expect(page.getByText(/Net worth across institutions/)).toBeVisible();
  await expect(page.getByText("North Star Credit Union")).toBeVisible();
  await expect(page.getByText(/assets •/)).toBeVisible();
  const before = await page.locator(".bank-ext-item").count();
  await page.getByRole("button", { name: "Link another institution" }).click();
  await expect(page.locator(".bank-ext-item")).toHaveCount(before + 1);
  await page.locator(".bank-ext-item").last().getByRole("button", { name: /Unlink/ }).click();
  await expect(page.locator(".bank-ext-item")).toHaveCount(before);
});

test("ID Theft Smart shows real Kroll tiers and remembers enrollment", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=idtheft");
  await expect(page.getByText(/Tier 3 — Three bureau monitoring/)).toBeVisible();
  await expect(page.getByText("$7.95 per month")).toBeVisible();
  await page.getByRole("button", { name: /Tier 3 — Three bureau monitoring/ }).click();
  await expect(page.getByText(/Experian, Equifax, TransUnion/)).toBeVisible();
  await page.getByRole("button", { name: "Enroll" }).last().click();
  await expect(page.getByText(/Enrolled/)).toBeVisible();
  await page.reload();
  await page.goto("/#/dashboards/checking?sheet=idtheft");
  await expect(page.getByText(/Currently enrolled/)).toBeVisible();
});

test("staff console shows portfolio KPIs and is visually separate from customer banking", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.locator(".adm-kpi")).toHaveCount(4);
  await expect(page.getByText("Total deposits")).toBeVisible();
  await expect(page.getByText("Staff console")).toBeVisible();
  await expect(page.locator(".bank-phone")).toHaveCount(0);
  await expect(page.locator("footer").filter({ hasText: "Bravera Bank" })).toHaveCount(0);
  await expect(page.locator(".adm-sidebar-foot a", { hasText: "Customer view" })).toBeVisible();
});

test("role gating blocks destructive actions for Compliance and Teller", async ({ page }) => {
  await page.goto("/#/admin");
  // Compliance cannot restrict customers
  await page.getByRole("combobox", { name: "Acting as" }).selectOption("compliance");
  await page.getByRole("button", { name: "Customers" }).click();
  const restrict = page.getByRole("button", { name: /Restrict access for/ }).first();
  await expect(restrict).toBeDisabled();
  await page.getByRole("button", { name: "Limits & fees" }).click();
  await expect(page.getByText(/Read-only/)).toBeVisible();

  // Super Admin can restrict and reinstates
  await page.getByRole("combobox", { name: "Acting as" }).selectOption("super_admin");
  await page.getByRole("button", { name: "Customers" }).click();
  await page.getByRole("button", { name: /Restrict access for Michael Anderson/ }).click();
  await expect(page.getByText("Access restricted — Michael Anderson")).toBeVisible();
  await page.getByRole("button", { name: /Reinstate access for Michael Anderson/ }).click();
  await expect(page.getByText("Access reinstated — Michael Anderson")).toBeVisible();
});

test("AML monitoring shows real typologies, links transactions and records decisions", async ({ page }) => {
  await page.goto("/#/admin");
  await page.getByRole("button", { name: /Transaction monitoring/ }).click();
  await expect(page.getByText("Structuring — J. Nguyen")).toBeVisible();
  await expect(page.getByText(/31 CFR 1010\.313/)).toBeVisible();
  await expect(page.getByText("Card testing — J. Nguyen")).toBeVisible();

  await page.getByRole("radio", { name: "High", exact: true }).click();
  await expect(page.locator(".adm-filter-row .adm-count")).toContainText("3 case");

  // f-1 starts expanded, so its linked transactions are already visible
  await expect(page.getByText("Linked transactions")).toBeVisible();
  await expect(page.getByText("BRANCH DEPOSIT — DICKINSON")).toBeVisible();
  await expect(page.getByText("$9,850.00")).toBeVisible();
  await page
    .locator(".adm-flag", { hasText: "Structuring" })
    .locator(".adm-flag-toggle")
    .click();
  await expect(
    page.locator(".adm-flag", { hasText: "Structuring" }).locator(".adm-flag-body"),
  ).toHaveCount(0);
  await page
    .locator(".adm-flag", { hasText: "Structuring" })
    .locator(".adm-flag-toggle")
    .click();
  await expect(
    page.locator(".adm-flag", { hasText: "Structuring" }).locator(".adm-flag-body"),
  ).toBeVisible();

  // Escalate first, then file the SAR
  await page.locator(".adm-flag", { hasText: "Structuring" }).locator(".adm-flag-body").getByRole("button", { name: "Investigating" }).click();
  await page
    .locator(".adm-flag", { hasText: "Structuring" })
    .locator(".adm-flag-body")
    .getByRole("button", { name: "File a SAR" })
    .click();
  await page.getByRole("textbox", { name: "Narrative" }).fill(
    "Four cash deposits totalling $37,410 across four business days at three branches, each below the $10,000 CTR threshold, with no documented business activity.",
  );
  await page.getByRole("button", { name: "File SAR", exact: true }).click();
  await expect(page.getByText(/SAR filed/).first()).toBeVisible();
  await expect(page.locator(".adm-flag", { hasText: "Structuring" })).toContainText("escalated");

  await page.getByRole("radio", { name: "Any status" }).click();
  await page.getByRole("radio", { name: "All", exact: true }).first().click();
  await page
    .locator(".adm-flag", { hasText: "Structuring" })
    .locator(".adm-flag-body")
    .getByRole("button", { name: "Dismiss" })
    .click();
  await expect(
    page.locator(".adm-flag", { hasText: "Structuring" }),
  ).toContainText("dismissed");
});

test("customer rows expand to show holdings and link to customer view", async ({ page }) => {
  await page.goto("/#/admin");
  await page.getByRole("button", { name: "Customers" }).click();
  await expect(page.locator(".adm-table tbody tr")).toHaveCount(8);
  await page.locator(".adm-row-toggle", { hasText: "Michael Anderson" }).click();
  await expect(page.getByText("Customer since")).toBeVisible();
  await expect(page.locator(".adm-holdings")).toContainText("Rewards Visa x5567");
  await page.getByRole("link", { name: "View as customer" }).click();
  await expect(page).toHaveURL(/dashboards\/checking/);
});

test("admin can change product limits and the audit log records every action", async ({ page }) => {
  await page.goto("/#/admin");
  await page.getByRole("button", { name: "Limits & fees" }).click();
  const zelle = page.getByRole("spinbutton", { name: /Zelle® daily send limit/ });
  await zelle.fill("3000");
  await expect(page.getByText("$2,500.00 → $3,000.00")).toBeVisible();

  await page.getByRole("button", { name: "Audit log" }).click();
  await expect(page.locator(".adm-toast")).toContainText("Limit updated");
  await expect(page.locator(".adm-table")).toContainText("Limit updated");
  await expect(page.locator(".adm-table")).toContainText("Limit updated");
  await expect(page.locator(".adm-table")).toContainText("Zelle® daily send limit");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("bravera-audit-log.csv");
});

test("bill pay payee directory validates and supports add, edit, delete, schedule and pay", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=billpay");
  // Pay tab pre-populated with seeded payees
  await expect(page.getByRole("combobox", { name: "Pay to" })).toBeVisible();
  await expect(page.getByText(/Electronic delivery/)).toBeVisible();

  await page.getByRole("tab", { name: /Payees/ }).click();
  await page.getByRole("button", { name: "Add a payee" }).click();
  // Validation: short name and short account number are rejected
  await page.getByRole("textbox", { name: "Payee name" }).fill("AB");
  await page.getByRole("textbox", { name: /account number with this payee/ }).fill("12");
  await page.getByRole("button", { name: "Add payee" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "at least 3 characters" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "at least 4 characters" })).toBeVisible();

  // Add a check-delivery payee — mailing address appears
  await page.getByRole("textbox", { name: "Payee name" }).fill("HIGH PRAIRIE CO-OP");
  await page.getByRole("textbox", { name: /account number with this payee/ }).fill("SUB4471");
  await page.getByRole("combobox", { name: "How the payment is delivered" }).selectOption("check");
  await page.getByRole("textbox", { name: "Payee mailing address" }).fill("PO Box 77, Minot, ND");
  await page.getByRole("button", { name: "Add payee" }).click();
  const coOp = page.locator(".bank-goal", { hasText: "HIGH PRAIRIE CO-OP" });
  await expect(coOp).toHaveCount(1);
  await expect(coOp).toContainText("By mail");
  await expect(coOp).toContainText("PO Box 77");

  // Edit the nickname
  await page.locator(".bank-goal", { hasText: "BISMARCK TRIBUNE" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: /Nickname/ }).fill("Newspaper");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".bank-goal", { hasText: "Newspaper" })).toBeVisible();

  // Schedule a payment and pay it now — posts to checking
  await page.getByRole("tab", { name: "Pay", exact: true }).click();
  await page.getByRole("combobox", { name: "Pay to" }).selectOption({ label: "HIGH PRAIRIE CO-OP" });
  await page.getByRole("spinbutton", { name: "Amount" }).fill("18");
  await page.getByRole("button", { name: /Schedule payment/ }).click();
  await page.getByRole("tab", { name: /Scheduled/ }).click();
  const sched = page.locator(".bank-goal", { hasText: "HIGH PRAIRIE CO-OP" });
  await expect(sched).toContainText("$18.00");
  await sched.getByRole("button", { name: "Pay now" }).click();
  await expect(page.locator(".bank-toast")).toContainText("payment sent");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".bank-transaction-list")).toContainText("HIGH PRAIRIE CO-OP");

  // Delete payee persists across reload
  await page.goto("/#/dashboards/checking?sheet=billpay&tab=payees");
  const billPaySheet = page.locator(".bank-sheet").last();
  await expect(billPaySheet).toBeVisible();
  await expect(billPaySheet.locator(".bank-zelle-tab.is-active")).toContainText("Payees");
  await billPaySheet
    .locator(".bank-goal", { hasText: "HIGH PRAIRIE CO-OP" })
    .getByRole("button", { name: "Delete" })
    .click();
  await page.reload();
  await expect(page.locator(".bank-sheet-heading h2")).toHaveText("Bill pay");
  await expect(page.getByText("HIGH PRAIRIE CO-OP")).toHaveCount(0);
});

test("eStatements enrollment is per-account and unlocks the document vault", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=estatements");
  // Unenrolled users land directly on the enrollment wizard
  await expect(page.getByRole("tab", { name: "Enrollment" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("listitem")).toHaveCount(5);
  // The "enrollment required" banner only renders on the Documents tab
  await page.getByRole("tab", { name: "Documents" }).click();
  await expect(page.getByText(/Enrollment required/)).toBeVisible();
  // Switches live on the Enrollment tab
  await page.getByRole("tab", { name: "Enrollment" }).click();
  await page.getByRole("switch", { name: /Checking x1234/ }).click();
  await page.getByRole("button", { name: /Agree to terms and enroll/ }).click();
  await expect(page.locator(".bank-toast")).toContainText("enrollment saved");

  // Vault now shows the enrolled account's statements only
  await page.getByRole("tab", { name: "Documents" }).click();
  await expect(page.getByText(/Enrollment required/)).toHaveCount(0);
  await expect(page.getByText(/Checking — statement/).first()).toBeVisible();
  await expect(page.getByText(/Savings — statement/)).toHaveCount(0);

  // Preview shows running balances
  await page.getByRole("button", { name: "Preview" }).first().click();
  await expect(page.getByText("Opening balance")).toBeVisible();
  await expect(page.getByText("Closing balance")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/bravera-statement-checking-\d{4}-\d{2}\.txt/);

  // Enrollment survives reload; Savings stays unenrolled
  await page.reload();
  await page.goto("/#/dashboards/checking?sheet=estatements");
  await expect(page.getByRole("tab", { name: "Documents" })).toBeVisible();
  await page.getByRole("tab", { name: "Enrollment" }).click();
  await expect(page.getByRole("switch", { name: /Savings x5678/ })).toHaveAttribute("aria-checked", "false");

  // Tax documents are a separate opt-in per Bravera's guidance
  await page.getByRole("tab", { name: "Documents" }).click();
  await page.getByRole("radio", { name: "Tax documents" }).click();
  await expect(page.getByText(/1098 — Mortgage Interest Statement/)).toBeVisible();
});

test("wire transfer validates ABA and IBAN checksums and requires callback over threshold", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=wires");
  await expect(page.getByText(/Domestic wires \$25\.00/)).toBeVisible();

  // Add a beneficiary with an invalid ABA checksum
  await page.getByRole("tab", { name: /Beneficiaries/ }).click();
  await page.getByRole("button", { name: "Add beneficiary" }).click();
  await page.getByRole("textbox", { name: "Beneficiary name" }).fill("Test Vendor");
  await page.getByRole("textbox", { name: "Beneficiary bank" }).fill("Test Bank");
  await page.getByRole("textbox", { name: /ABA routing number/ }).fill("123456789");
  await page.getByRole("textbox", { name: "Beneficiary account number" }).fill("9988776655");
  await page.getByRole("textbox", { name: "Beneficiary address" }).fill("1 Main St");
  await page.getByRole("button", { name: "Add beneficiary" }).click();
  await expect(page.getByRole("alert")).toContainText("ABA checksum");

  // Correct checksum passes
  await page.getByRole("textbox", { name: /ABA routing number/ }).fill("121000248");
  await page.locator("form.bank-action-form").getByRole("button", { name: "Add beneficiary" }).click();
  const testVendor = page.locator(".bank-goal", { hasText: "Test Vendor" });
  await expect(testVendor).toBeVisible();
  await expect(testVendor).toContainText("Test Bank");

  // Send a large wire -> held for callback. Business Checking has ~$48k available.
  await page.getByRole("tab", { name: "Send wire" }).click();
  await page.getByRole("combobox", { name: "Beneficiary" }).selectOption({ label: "Carter Equipment Supply — Domestic" });
  await page.getByRole("combobox", { name: "From account" }).selectOption({ label: "Business Checking x6620" });
  await page.getByRole("spinbutton", { name: "Amount" }).fill("12000");
  await page.getByRole("button", { name: "Review wire details" }).click();
  await expect(page.getByText("Verify before you send")).toBeVisible();
  await expect(page.getByText("Callback required")).toContainText("Yes — over threshold");
  await expect(page.getByText("Wire fee")).toContainText("$25.00");
  await page.getByRole("button", { name: "Submit and hold for callback" }).click();
  await expect(page.locator(".bank-toast")).toContainText("held for callback verification");

  // Held wire appears in history with release / reject options
  await page.getByRole("tab", { name: /History/ }).click();
  await expect(page.getByText(/Held for callback/)).toBeVisible();
  await page.getByRole("button", { name: /Callback verified — release/ }).click();
  await expect(page.getByText("Sent")).toBeVisible();
});

test("international wire requires SWIFT and IBAN checksums", async ({ page }) => {
  await page.goto("/#/dashboards/checking?sheet=wires");
  await page.getByRole("tab", { name: /Beneficiaries/ }).click();
  await page.getByRole("button", { name: "Add beneficiary" }).click();
  await page.getByRole("combobox", { name: "Wire type" }).selectOption("i");
  await page.getByRole("textbox", { name: "Beneficiary name" }).fill("Berg Handels GmbH");
  await page.getByRole("textbox", { name: "Beneficiary bank" }).fill("Deutsche Bank AG");
  // SWIFT: wrong length and an invalid IBAN — both checksum errors render
  await page.getByRole("textbox", { name: /SWIFT \/ BIC/ }).fill("BAD");
  await page.getByRole("textbox", { name: /IBAN or account number/ }).fill("DE89123");
  await page.getByRole("textbox", { name: "Destination country" }).fill("Germany");
  await page.getByRole("textbox", { name: "Beneficiary account number" }).fill("5544332211");
  await page.getByRole("textbox", { name: "Beneficiary address" }).fill("Frankfurt");
  await page.locator("form.bank-action-form").getByRole("button", { name: "Add beneficiary" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "SWIFT/BIC is 8 or 11 characters" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "IBAN length must be 15-34" })).toBeVisible();

  // A structurally valid SWIFT with a failing IBAN checksum still blocks the save
  await page.getByRole("textbox", { name: /SWIFT \/ BIC/ }).fill("DEUTDEFF");
  await page.getByRole("textbox", { name: /IBAN or account number/ }).fill("DE07370400440532013001");
  await page.locator("form.bank-action-form").getByRole("button", { name: "Add beneficiary" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "IBAN fails the ISO 13616 checksum" })).toBeVisible();

  // Valid details save
  await page.getByRole("textbox", { name: /IBAN or account number/ }).fill("DE07370400440532013000");
  await page.locator("form.bank-action-form").getByRole("button", { name: "Add beneficiary" }).click();
  await expect(page.locator(".bank-goal", { hasText: "Berg Handels GmbH" }).first()).toBeVisible();
});

test("dark mode follows Settings and honours system preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(open);
  await expect(page.locator(".bank-native")).not.toHaveClass(/bank-dark/);
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const defaultAccountSelect = page.locator("#settings-default-acct");
  await expect(defaultAccountSelect).toBeVisible();
  await expect.poll(() => defaultAccountSelect.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe("rgb(255, 255, 255)");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator(".bank-native")).toHaveClass(/bank-dark/);
  await expect.poll(() => defaultAccountSelect.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe("rgb(17, 22, 28)");
  await expect(page.locator(".bank-demo-pill", { hasText: "Demo mode" })).toBeVisible();
  await page.reload();
  await page.goto(open);
  await expect(page.locator(".bank-native")).toHaveClass(/bank-dark/);

  // System mode tracks the emulated preference
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("radio", { name: "System" }).click();
  await expect(page.locator(".bank-native")).not.toHaveClass(/bank-dark/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".bank-native")).toHaveClass(/bank-dark/);
});

test("admin case notes, reassignment and SAR filing with 30-day deadline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#/admin");
  await page.getByRole("button", { name: /Transaction monitoring/ }).click();
  await expect(page.locator(".adm-flag").first()).toBeVisible();

  // Seed notes render in the timeline
  await expect(page.getByRole("heading", { name: "Case timeline" }).first()).toBeVisible();
  await expect(page.getByText(/Branch staff confirmed/).first()).toBeVisible();

  // Assignee dropdown includes the staff list
  const assignee = page.getByRole("combobox", { name: "Assigned to" }).first();
  await assignee.selectOption("D. Volk");
  await expect(page.locator(".adm-toast")).toContainText("Case reassigned");

  // Add a case note — it appears in the timeline
  const noteBox = page.getByRole("textbox", { name: "Add a case note" }).first();
  await noteBox.fill("Callback completed with the cardholder at the number on file. Confirmed the equipment purchase.");
  await page.getByRole("button", { name: "Add note" }).first().click();
  await expect(page.getByText(/Callback completed with the cardholder/)).toBeVisible();

  // SAR form enforces narrative length
  await page.getByRole("button", { name: "File a SAR" }).first().click();
  await page.getByRole("textbox", { name: "Narrative" }).fill("too short");
  await page.getByRole("button", { name: "File SAR" }).click();
  await expect(page.locator(".adm-toast")).toContainText("narrative must be at least 40 characters");

  // Valid filing records the narrative and the 30-day deadline
  await page.getByRole("textbox", { name: "Narrative" }).fill(
    "Customer structured four cash deposits totalling $37,410 across four business days at three branches, each below the $10,000 CTR threshold. Deposits were not traced to documented business activity.",
  );
  await page.getByRole("button", { name: "File SAR" }).click();
  await expect(page.getByText(/SAR filed/).first()).toBeVisible();
  await expect(page.getByText(/30 days from initial detection/)).toBeVisible();

  // Note and filing persist across reload
  await page.reload();
  await page.getByRole("button", { name: /Transaction monitoring/ }).click();
  await expect(page.getByText(/SAR filed/).first()).toBeVisible();
  await expect(page.getByText(/Callback completed with the cardholder/)).toBeVisible();
});

test("super admin can assign a customer PIN", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#/admin");
  await page.getByRole("button", { name: "Customers", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await page.getByRole("button", { name: /Michael Anderson/ }).first().evaluate((button: HTMLButtonElement) => button.click());
  const pinField = page.getByLabel("PIN for Michael Anderson");
  await expect(pinField).toBeVisible();
  await pinField.fill("1234");
  await page.getByRole("button", { name: /Set PIN|Reset PIN/ }).click();
  await expect(page.getByText("Customer PIN set — Michael Anderson", { exact: true })).toBeVisible();

  await page.getByRole("combobox", { name: "Acting as" }).selectOption("teller");
  await expect(page.getByText("Internal operations • Branch Teller", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restrict access for Michael Anderson" })).toBeDisabled();
});

test("login page validates credentials then requires a one-time passcode", async ({ page }) => {
  await page.goto("/#/login");
  await expect(page.locator(".auth-card h1")).toContainText("Sign in to online banking");
  await expect(page.getByText("Online Banking", { exact: true })).toBeVisible();

  // Password too short
  await page.getByLabel("User ID").fill("michael.anderson");
  await page.getByLabel("Password").fill("abc");
  await page.getByRole("button", { name: /Sign in securely/ }).click();
  await expect(page.getByRole("alert")).toContainText("at least 6 characters");

  // Missing user ID
  await page.getByLabel("User ID").fill("");
  await page.getByLabel("Password").fill("bravera2024");
  await page.getByRole("button", { name: /Sign in securely/ }).click();
  await expect(page.getByRole("alert")).toContainText("Enter your user ID");

  // Valid credentials -> PIN gate, then online banking
  await page.getByLabel("User ID").fill("michael.anderson");
  await page.getByLabel("Password").fill("bravera2024");
  await page.getByRole("button", { name: /Sign in securely/ }).click();
  await expect(page).toHaveURL(/dashboards\/checking/);
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
  for (const digit of ["0", "0", "0", "0"])
    await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
  await expect(page.getByText("That PIN is incorrect. Try again.")).toBeVisible();
  for (const digit of ["1", "2", "3", "4"])
    await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hi, Michael" })).toBeVisible();
});

test("password visibility toggle works and credentials sign in immediately", async ({ page }) => {
  await page.goto("/#/login");
  await page.getByLabel("Password").fill("bravera2024");
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Reveal or conceal the sign-in field" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Reveal or conceal the sign-in field" }).click();

  await page.getByLabel("User ID").fill("michael.anderson");
  await page.getByRole("button", { name: /Sign in securely/ }).click();
  await expect(page).toHaveURL(/dashboards\/checking/);
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
});

test("legacy users without a PIN receive a one-time temporary PIN on first login", async ({ page }) => {
  await page.route("**/api/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        pinVerified: false,
        initialPin: "0427",
        user: {
          first: "Taylor",
          last: "Morgan",
          email: "taylor.morgan@example.com",
          memberSince: "2021",
          userId: "taylor.morgan",
          hasPin: true,
        },
      }),
    });
  });
  await page.route("**/api/auth/pin", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        pinVerified: true,
        user: {
          first: "Taylor",
          last: "Morgan",
          email: "taylor.morgan@example.com",
          memberSince: "2021",
          userId: "taylor.morgan",
          hasPin: true,
        },
      }),
    });
  });

  await page.goto("/#/login");
  await page.getByLabel("User ID").fill("taylor.morgan");
  await page.getByLabel("Password").fill("Taylor2026!");
  await page.getByRole("button", { name: /Sign in securely/ }).click();
  await expect(page.getByRole("heading", { name: "Your temporary PIN" })).toBeVisible();
  await expect(page.locator(".auth-initial-pin code")).toHaveText("0427");
  await page.getByRole("button", { name: /Continue to PIN entry/ }).click();
  for (const digit of "0427") await page.keyboard.press(digit);
  await expect(page.getByRole("heading", { name: "Hi, Taylor" })).toBeVisible();
});

test("signup validates each step and opens an account", async ({ page }) => {
  await page.goto("/#/signup");
  await expect(page.locator(".auth-card h1")).toContainText("Open your account");
  await expect(page.locator(".auth-step.is-active")).toHaveText("1");

  // Step 1 validation: invalid email and short phone
  await page.getByRole("textbox", { name: "First name" }).fill("Sarah");
  await page.getByRole("textbox", { name: "Last name" }).fill("Miller");
  await page.getByRole("textbox", { name: "Email address" }).fill("not-an-email");
  await page.getByRole("textbox", { name: /mobile number/ }).fill("701555");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("valid email");

  await page.getByRole("textbox", { name: "Email address" }).fill("sarah.miller@example.com");
  await page.getByRole("textbox", { name: /mobile number/ }).fill("7015550119");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: weak password rejected, mismatch rejected
  await page.getByLabel("Create a password").fill("abc");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("at least 8 characters");

  await page.getByLabel("Create a password").fill("Bravera2024!");
  await expect(page.locator(".auth-strength-label")).toContainText(/Strong|Very strong/);
  await page.getByLabel("Confirm password").fill("different");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("don't match");

  await page.getByLabel("Confirm password").fill("Bravera2024!");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: disclosures required
  await page.getByRole("combobox", { name: "Account type" }).selectOption("Interest Checking");
  await page.getByRole("button", { name: /Open my account/ }).click();
  await expect(page.getByRole("alert")).toContainText("Review and accept the disclosures");
  await page.locator(".auth-consent input").first().check();
  await page.getByRole("button", { name: /Open my account/ }).click();
  await expect(page.getByRole("alert")).toContainText("consent to the credit check");

  await page.locator(".auth-consent input").nth(1).check();
  await page.getByRole("button", { name: /Open my account/ }).click();
  await expect(page.locator(".auth-card h1")).toContainText("Application received");
  await expect(page.locator(".auth-foot-links")).toContainText("Continue application");
  await expect(page.getByRole("link", { name: /Continue application/ })).toHaveAttribute("href", /opennow\.bravera\.bank/);
  await expect(page.getByText(/Interest Checking is open/)).toBeVisible();

  const temporaryPin = (await page.locator(".auth-initial-pin code").textContent())?.trim() || "";
  expect(temporaryPin).toMatch(/^\d{4}$/);
  await expect(page.getByText(/shown once and can be changed by a Super Admin later/)).toBeVisible();
  await page.getByRole("button", { name: /Use my PIN/ }).click();
  await expect(page).toHaveURL(/dashboards\/checking/);
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
  for (const digit of temporaryPin) await page.keyboard.press(digit);
  await expect(page.getByRole("heading", { name: "Hi, Sarah" })).toBeVisible();
});

test("auth pages link back to Bravera, to each other, and to the real portal", async ({ page }) => {
  await page.goto("/#/login");
  await expect(page.getByRole("link", { name: /Treasury login/ })).toHaveAttribute("href", /secure\.bravera\.bank/);
  await page.getByRole("button", { name: /Open an account/ }).click();
  await expect(page).toHaveURL(/signup/);
  await expect(page.locator(".auth-card h1")).toContainText("Open your account");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await expect(page.getByRole("link", { name: /Treasury login/ })).toHaveAttribute("href", /secure\.bravera\.bank/);
  await page.getByRole("button", { name: "Back to Bravera" }).click();
  await expect(page).toHaveURL(/\/#\/$/);
});

test("marketing header Login routes to the sign-in page and Quick Links exposes both", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const loginLink = page.locator("header a", { hasText: "Login" });
  await expect(loginLink).toBeVisible();
  await loginLink.click();
  await expect(page).toHaveURL(/login/);
  await expect(page.locator(".auth-card h1")).toContainText("Sign in to online banking");

  await page.getByRole("button", { name: "Back to Bravera" }).click();
  await page.getByRole("button", { name: "Quick Links", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Sign in to Online Banking")).toBeVisible();
  await expect(page.getByText("Open an Account")).toBeVisible();
});
