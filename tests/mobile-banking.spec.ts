import { test, expect, type Page } from "@playwright/test";

const open = "/#/dashboards/checking";

const JUSTINE_SESSION = {
  signedIn: true,
  pinVerified: true,
  hasPin: true,
  user: {
    first: "Justine",
    last: "Carrillo",
    email: "zjxiera10@example.com",
    memberSince: "2019",
    userId: "justine.carrillo",
  },
};

const AUTHORITATIVE_TRANSACTION = {
  id: "authoritative-sezzle",
  accountId: "daily",
  name: "Sezzle",
  amount: -11.54,
  date: new Date().toISOString().slice(0, 10),
  description: "Authoritative UI test transaction",
  category: "Shopping",
  status: "Posted" as const,
  method: "Debit Card",
  reference: "BRV-AUTHORITATIVE-SEZZLE",
};

async function signInAsJustine(page: Page) {
  await page.addInitScript((session) => {
    window.localStorage.setItem("bravera-session", JSON.stringify(session));
  }, JUSTINE_SESSION);
  await page.goto(open);
  await page.evaluate(async () => {
    const post = async (url: string, body: Record<string, string>) => {
      const response = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${url} failed: ${response.status}`);
    };

    await post("/api/auth/login", {
      userId: "justine.carrillo",
      password: "bravera2024",
    });
    await post("/api/auth/pin", { pin: "1234" });
    await post("/api/ledger/reset", {});
  });
  // UI fixtures must come from an explicit authoritative response, never from
  // the dashboard's removed hardcoded-history fallback.
  await page.route("**/api/ledger", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ledger: { adjustments: {}, transactions: [AUTHORITATIVE_TRANSACTION] } }),
    });
  });
  await page.goto(open);
  await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
  await expect(page.locator(".demo-banner")).toHaveCount(0);
}

test.describe("Justine's mobile banking preview", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await signInAsJustine(page);
  });

  test("validates password changes and changes the banking PIN only after confirming the current PIN", async ({ page }) => {
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Security", exact: true }).click();

    await page.getByLabel("Current password", { exact: true }).fill("not-the-current-password");
    await page.getByLabel("New password", { exact: true }).fill("AnotherStrongPass9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("AnotherStrongPass9!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.locator(".bank-settings-error")).toHaveText("Your current password is incorrect.");

    await page.getByLabel("Current password", { exact: true }).fill("bravera2024");
    await page.getByLabel("New password", { exact: true }).fill("AnotherStrongPass9!");
    await page.getByLabel("Confirm new password", { exact: true }).fill("DifferentStrongPass9!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.locator(".bank-settings-error")).toHaveText("The new passwords do not match.");

    await page.getByLabel("Confirm new password", { exact: true }).fill("AnotherStrongPass9!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.locator(".bank-settings-success")).toHaveText("Password changed. Use your new password the next time you sign in.");
    await page.getByLabel("Current password", { exact: true }).fill("AnotherStrongPass9!");
    await page.getByLabel("New password", { exact: true }).fill("bravera2024");
    await page.getByLabel("Confirm new password", { exact: true }).fill("bravera2024");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.locator(".bank-settings-success")).toHaveText("Password changed. Use your new password the next time you sign in.");

    await page.getByLabel("Current four-digit PIN", { exact: true }).fill("0000");
    await page.getByLabel("New four-digit PIN", { exact: true }).fill("4321");
    await page.getByLabel("Confirm new PIN", { exact: true }).fill("4321");
    await page.getByRole("button", { name: "Update PIN" }).click();
    await expect(page.locator(".bank-settings-error")).toHaveText("Your current PIN is incorrect.");

    const changePin = async (currentPin: string, nextPin: string) => {
      await page.getByLabel("Current four-digit PIN", { exact: true }).fill(currentPin);
      await page.getByLabel("New four-digit PIN", { exact: true }).fill(nextPin);
      await page.getByLabel("Confirm new PIN", { exact: true }).fill(nextPin);
      await page.getByRole("button", { name: "Update PIN" }).click();
      await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
      for (const digit of nextPin) {
        await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
      }
      await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
    };

    await changePin("1234", "4321");
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Security", exact: true }).click();
    await changePin("4321", "1234");
  });

  test("locks and unlocks the signed-in session from Settings", async ({ page }) => {
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Security", exact: true }).click();
    await page.getByRole("button", { name: "Lock banking session now" }).click();
    await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
    for (const digit of "1234") {
      await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
  });

  test("auto-locks after the selected inactivity period and can be unlocked again", async ({ page }) => {
    await page.clock.install();
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Security", exact: true }).click();
    await page.getByLabel("Auto-lock after inactivity").selectOption("1");
    await page.clock.fastForward(66_000);
    await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
    for (const digit of "1234") {
      await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
  });

  test("locks the Settings session after five incorrect PIN-change attempts", async ({ page }) => {
    let attempts = 0;
    await page.route("**/api/auth/pin/change", async (route) => {
      attempts += 1;
      if (attempts === 5) {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({ error: "Too many incorrect PIN attempts. Try again in 15 minutes." }),
        });
        return;
      }
      await route.continue();
    });
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Security", exact: true }).click();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await page.getByLabel("Current four-digit PIN", { exact: true }).fill("0000");
      await page.getByLabel("New four-digit PIN", { exact: true }).fill("1111");
      await page.getByLabel("Confirm new PIN", { exact: true }).fill("1111");
      await page.getByRole("button", { name: "Update PIN" }).click();
      if (attempt < 4) {
        await expect(page.locator(".bank-settings-error")).toContainText("Your current PIN is incorrect");
      }
    }
    await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
    await expect(page.locator(".bank-passcode-help")).toHaveText("Too many incorrect PIN attempts. Try again in 15 minutes.");
    expect(attempts).toBe(5);
  });

  test("removes a signed-in profile from this browser and returns to sign in", async ({ page }) => {
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Remove profile", exact: false }).click();
    await expect(page.getByRole("heading", { name: "Remove this profile from this browser?" })).toBeVisible();
    await page.getByRole("button", { name: "Remove profile and sign out" }).click();
    await expect(page).toHaveURL(/login/);
    await expect(page.getByRole("heading", { name: "Sign in to online banking" })).toBeVisible();
    await expect.poll(() => page.evaluate(() =>
      Object.keys(localStorage).some((key) => key.startsWith("bravera-mobile-") && key.endsWith(":user:justine.carrillo")),
    )).toBe(false);
  });

  test("does not expose a destructive cached-data reset to signed-in customers", async ({ page }) => {
    const resetRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/ledger/reset")) resetRequests.push(request.url());
    });
    await page.goto(`${open}?view=settings`);
    await expect(page.getByRole("button", { name: "Reset cached data", exact: false })).toHaveCount(0);
    expect(resetRequests).toEqual([]);
  });

  test("sends settings feedback through the signed-in customer support endpoint", async ({ page }) => {
    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: "Send feedback", exact: true }).click();
    await page.getByLabel("Your feedback").fill("The account summary was helpful.");
    await page.getByRole("button", { name: "Send feedback", exact: true }).click();
    await expect(page.locator(".bank-settings-success")).toHaveText("Feedback sent to Bravera support.");
  });

  test("shows the branded home, seeded accounts, and local imagery", async ({ page }) => {
    await expect(page.getByText("2 Accounts", { exact: true })).toBeVisible();
    await expect(page.locator(".bank-cash-card").first()).toContainText("$3.60");
    await expect(page.getByRole("button", { name: "Transfer", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Documents", exact: true })).toBeVisible();
    await expect(page.locator("img[src*='unsplash']")).toHaveCount(0);
    await expect(page.locator(".bank-bulletin-image")).toHaveAttribute(
      "src",
      "/images/mobile/bulletin.jpg",
    );
    await expect(page.locator("footer")).toHaveCount(0);
  });

  test("keeps a centered mobile-width shell on desktop and avoids overflow on small phones", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const frame = page.locator(".bank-phone");
    await expect(frame).toBeVisible();
    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeLessThanOrEqual(590);
    expect(Math.abs(frameBox!.x + frameBox!.width / 2 - 720)).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test("lists Daily and Money MK and opens authoritative transaction activity", async ({ page }) => {
    await page.getByRole("button", { name: "View all", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
    const rows = page.locator(".bank-account-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Daily");
    await expect(rows.nth(0)).toContainText("x5944");
    await expect(rows.nth(0)).toContainText("$3.60");
    await expect(rows.nth(1)).toContainText("Money MK 0001");
    await expect(rows.nth(1)).toContainText("x3600");
    await expect(rows.nth(1)).toContainText("$0.00");

    await rows.nth(1).click();
    await expect(page).toHaveURL(/view=transactions&account=money-mk/);
    await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
    // The preserved production Transactions screen combines all current accounts.
    const authoritativeRow = page.getByRole("button", { name: /View details for Sezzle/ });
    await expect(authoritativeRow).toBeVisible();
    await expect(authoritativeRow).toContainText("Daily");
  });

  test("uses the reference light palette when the system prefers dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`${open}?view=transactions`);
    const nativeApp = page.locator(".bank-native");
    const transactionPage = page.locator(".bank-transactions-page");
    await expect(nativeApp).not.toHaveClass(/bank-dark/);
    await expect(transactionPage).toBeVisible();

    await expect(transactionPage).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(transactionPage.locator(".bank-screen-header")).toHaveCSS("background-color", "rgba(255, 255, 255, 0.97)");
    await expect(transactionPage.locator(".bank-date-group h2").first()).toHaveCSS("color", "rgb(21, 23, 26)");
    await expect(transactionPage.locator(".bank-transaction-name").first()).toHaveCSS("color", "rgb(21, 23, 26)");
    await expect(transactionPage.locator(".bank-transaction-meta").first()).toHaveCSS("color", "rgb(119, 122, 124)");
    await expect(transactionPage.locator(".bank-floating-search")).toHaveCSS("background-color", "rgba(255, 255, 255, 0.97)");
  });

  test("searches current activity and saves notes on a transaction", async ({ page }) => {
    await page.getByRole("button", { name: "Search transactions", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
    await page.getByRole("textbox", { name: "Search transactions" }).fill("Sezzle");
    const row = page.locator(".bank-history-list .bank-transaction");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("$11.54");
    await expect(row).toHaveAttribute("type", "button");
    await expect(row).toHaveAttribute("aria-label", /View details for Sezzle/);
    await expect(row.locator(".bank-transaction-chevron")).toBeVisible();
    await row.focus();
    await expect(row).toBeFocused();
    await row.press("Enter");
    await expect(page.getByRole("heading", { name: "Details", exact: true })).toBeVisible();
    await expect(page.locator(".bank-detail-summary")).toContainText("Sezzle");
    await page.getByRole("button", { name: "Add Notes" }).click();
    await page.getByRole("textbox", { name: "Your note" }).fill("Receipt saved for review.");
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.locator(".bank-saved-note")).toHaveText("Receipt saved for review.");
    await page.reload();
    await expect(page.locator(".bank-saved-note")).toHaveText("Receipt saved for review.");
  });

  test("transfers between Daily and Money MK update both balances", async ({ page }) => {
    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Transfer" })).toBeVisible();
    await page.getByRole("spinbutton", { name: "Amount" }).fill("1.00");
    await page.getByRole("button", { name: "Submit transfer" }).click();
    await expect(page.getByRole("heading", { name: "Transfer complete" })).toBeVisible();
    await page.getByRole("button", { name: "Done", exact: true }).click();

    await page.getByRole("button", { name: "View all", exact: true }).click();
    const rows = page.locator(".bank-account-row");
    await expect(rows.nth(0)).toContainText("$2.60");
    await expect(rows.nth(1)).toContainText("$1.00");
  });

  test("opens the Payees tab from the payee picker and sends a secure message", async ({ page }) => {
    await page.getByRole("button", { name: "Pay", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Select payee" })).toBeVisible();
    await page.getByRole("button", { name: "Add payee" }).click();
    await expect(page.getByRole("dialog", { name: "Bill pay" })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Payees/ })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Close select payee" }).click();

    await page.locator(".bank-quick-actions").getByRole("button", { name: "Message", exact: true }).click();
    await expect(page.getByRole("heading", { name: "New conversation" })).toBeVisible();
    await page.getByRole("textbox", { name: "Type a message" }).fill("Please send me a statement copy.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator(".bank-conversation-messages")).toContainText("Please send me a statement copy.");
  });

  test("opens Documents and the card controls for the seeded debit card", async ({ page }) => {
    await page.getByRole("button", { name: "Documents", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
    await expect(page.locator(".bank-document-list")).toContainText("Statement November 2026");

    await page.goto(`${open}?view=manage-card`);
    await expect(page.getByRole("heading", { name: /Manage card/ })).toBeVisible();
    await expect(page.locator(".bank-manage-card-page")).toContainText("Daily x5944");
  });

  test("keeps generous profile spacing while editing and removing it", async ({ page }) => {
    await page.goto(`${open}?view=profile`);
    await expect(page.getByRole("heading", { name: "Justine Carrillo" })).toBeVisible();
    await expect(page.locator(".bank-profile-header")).toHaveCSS("min-height", "178px");
    await expect(page.locator(".bank-profile-header")).toHaveCSS("padding-top", "108px");
    await expect(page.locator(".bank-profile-header .bank-circle-button")).toHaveCSS("width", "60px");
    await expect(page.locator(".bank-profile-content")).toHaveCSS("padding-top", "62px");
    await expect(page.locator(".bank-profile-content")).toHaveCSS("padding-bottom", "72px");
    await expect(page.locator(".bank-profile-identity")).toHaveCSS("margin-bottom", "52px");
    await expect(page.locator(".bank-profile-identity h2")).toHaveCSS("margin-top", "20px");
    await expect(page.locator(".bank-profile-section-label").first()).toHaveCSS("margin-top", "44px");
    await expect(page.locator(".bank-profile-section-label").first()).toHaveCSS("margin-bottom", "14px");
    await expect(page.locator(".bank-profile-section-label").nth(1)).toHaveCSS("margin-top", "28px");
    await expect(page.locator(".bank-profile-note").first()).toHaveCSS("margin-top", "16px");
    await expect(page.locator(".bank-profile-note").first()).toHaveCSS("margin-left", "27px");
    await expect(page.locator(".bank-profile-contact-card > div").nth(1)).toHaveCSS("min-height", "72px");
    await page.getByRole("button", { name: "Edit profile name" }).click();
    await page.getByLabel("Preferred name").fill("Jules");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Jules Carrillo" })).toBeVisible();

    await page.goto(`${open}?view=settings`);
    await page.getByRole("button", { name: /Remove profile/ }).click();
    await expect(page.getByRole("heading", { name: "Remove profile" })).toBeVisible();
    await page.getByRole("button", { name: "Remove profile and sign out" }).click();
    await expect(page).toHaveURL(/login/);
    await expect(page.getByRole("heading", { name: "Sign in to online banking" })).toBeVisible();
  });

  test("saves customer contact details and shows the full account number on the profile", async ({ page }) => {
    const address = "45 NE 4th St\nMiami, FL 33132";
    const phone = "(305) 555-0147";
    const resetContactDetails = async () => page.evaluate(async () => {
      const response = await fetch("/api/customer/profile", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "", address: "" }),
      });
      if (!response.ok) throw new Error(`Profile cleanup failed: ${response.status}`);
    });

    try {
      await page.goto(`${open}?view=profile`);
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.getByLabel("Mailing address").fill(address);
      await page.getByLabel("Mobile number").fill(phone);
      await page.getByRole("button", { name: "Save contact details" }).click();

      const contact = page.locator(".bank-profile-contact-card");
      await expect(contact).toContainText("45 NE 4th St");
      await expect(contact).toContainText("Miami, FL 33132");
      await expect(contact).toContainText("zjxiera10@example.com");
      await expect(contact).toContainText(phone);
      await expect(page.locator(".bank-profile-content")).toContainText("801005944");

      await page.goto(open);
      await page.getByRole("button", { name: "Open menu" }).click();
      const drawerUser = page.locator(".bank-drawer-user-main");
      await expect(drawerUser).toContainText("Justine Carrillo");
      await expect(drawerUser).toContainText("801005944");
    } finally {
      await resetContactDetails();
    }
  });

  test("the menu uses the uploaded icon crops and navigates to transfers", async ({ page }) => {
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    const drawerUser = page.locator(".bank-drawer-user-main");
    await expect(drawerUser).toContainText("Justine Carrillo");
    await expect(drawerUser).toContainText("801005944");
    const menuIcons = page.locator(".bank-drawer-nav-icon");
    await expect(menuIcons).toHaveCount(10);
    const iconSources = await menuIcons.evaluateAll((icons) =>
      icons.map((icon) => (icon as HTMLImageElement).getAttribute("src")),
    );
    expect(iconSources).toEqual([
      "/images/mobile/menu-icons/dashboard.png",
      "/images/mobile/menu-icons/messages.png",
      "/images/mobile/menu-icons/accounts.png",
      "/images/mobile/menu-icons/transfers.png",
      "/images/mobile/menu-icons/bill-pay.png",
      "/images/mobile/menu-icons/savings-center.png",
      "/images/mobile/menu-icons/rewards.png",
      "/images/mobile/menu-icons/giving-center.png",
      "/images/mobile/menu-icons/switch-kit.png",
      "/images/mobile/menu-icons/support.png",
    ]);
    await expect.poll(() => menuIcons.evaluateAll((icons) =>
      icons.every((icon) => (icon as HTMLImageElement).naturalWidth > 0),
    )).toBe(true);

    await page.locator(".bank-drawer-user-main").click();
    const accountMenuIcons = page.locator(".bank-drawer-user-icon");
    await expect(accountMenuIcons).toHaveCount(3);
    const accountIconSources = await accountMenuIcons.evaluateAll((icons) =>
      icons.map((icon) => (icon as HTMLImageElement).getAttribute("src")),
    );
    expect(accountIconSources).toEqual([
      "/images/mobile/menu-icons/add-account.png",
      "/images/mobile/menu-icons/settings.png",
      "/images/mobile/menu-icons/sign-out.png",
    ]);
    await expect.poll(() => accountMenuIcons.evaluateAll((icons) =>
      icons.every((icon) => (icon as HTMLImageElement).naturalWidth > 0),
    )).toBe(true);
    await page.getByRole("button", { name: "Transfers", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Transfers", exact: true })).toBeVisible();
    await expect(page.getByText("No transfers scheduled.", { exact: true })).toBeVisible();
  });
});

test("removes simulated phone chrome without crowding the home header", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 1280 });
  await page.goto("/#/preview?view=home");
  await expect(page.locator(".bank-ios-status-bar")).toHaveCount(0);

  const stickyHeader = page.locator(".bank-home-sticky-header");
  await expect(stickyHeader).toBeVisible();
  await expect(stickyHeader).toHaveCSS("top", "0px");
  const headerBox = await stickyHeader.boundingBox();
  const greetingBox = await page.locator(".bank-greeting").boundingBox();
  expect(headerBox).not.toBeNull();
  expect(greetingBox).not.toBeNull();
  expect(greetingBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height);
});

test("keeps standalone reference pages white to the bottom of the screen", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 1280 });
  for (const view of ["accounts", "documents", "manage-card"]) {
    await page.goto(`/#/preview?view=${view}`);
    const screen = page.locator(".bank-standalone-page");
    await expect(screen).toBeVisible();
    await expect(screen).toHaveCSS("min-height", "1280px");
    await expect(screen).toHaveCSS("background-color", "rgb(255, 255, 255)");
  }
});

test("uses screenshot-matched back and filter controls and aligns the transfer sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1280 });
  await page.goto("/#/preview?view=documents");
  await expect(page.getByRole("button", { name: "Go back" })).toBeVisible();
  await expect(page.locator(".bank-documents-page .bank-screen-header .lucide-chevron-left")).toBeVisible();

  await page.goto("/#/preview?view=transactions");
  await expect(page.getByRole("button", { name: "Go back" })).toBeVisible();
  await expect(page.locator(".bank-transactions-page .lucide-list-filter")).toBeVisible();
  await expect(page.getByText("Dey COUNTRY MARKET LOC: CARO...", { exact: true })).toBeVisible();
  const merchantLogos = page.locator(".bank-transactions-page .bank-merchant-logo");
  await expect(merchantLogos).toHaveCount(10);
  await expect.poll(() => merchantLogos.evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).naturalWidth === 44),
  )).toBe(true);

  await page.goto("/#/preview?sheet=transfer");
  const transferDialog = page.locator(".bank-sheet-fullscreen");
  await expect.poll(() => transferDialog.evaluate((element) => element === document.activeElement)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(transferDialog.getByRole("button", { name: "Close transfer" })).toBeFocused();
  const sheetHeader = page.locator(".bank-sheet-fullscreen .bank-sheet-heading");
  const titleBox = await sheetHeader.locator("h2").boundingBox();
  const headerBox = await sheetHeader.boundingBox();
  expect(titleBox).not.toBeNull();
  expect(headerBox).not.toBeNull();
  expect(Math.abs(titleBox!.x + titleBox!.width / 2 - (headerBox!.x + headerBox!.width / 2))).toBeLessThanOrEqual(1);

  const dateRow = page.locator(".bank-transfer-option-row").nth(1);
  const rowBox = await dateRow.boundingBox();
  const valueBox = await dateRow.locator(".bank-transfer-option-value").boundingBox();
  expect(rowBox).not.toBeNull();
  expect(valueBox).not.toBeNull();
  expect(Math.abs(rowBox!.x + rowBox!.width - (valueBox!.x + valueBox!.width))).toBeLessThanOrEqual(2);
});

test("matches the reference settings cards and compact row density", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/preview?view=settings");
  const screen = page.locator(".bank-settings-screen");
  await expect.poll(() => screen.evaluate((element) =>
    element.getAnimations({ subtree: true }).every((animation) => animation.playState === "finished"),
  )).toBe(true);
  const warning = screen.locator(".bank-settings-warning");
  const profile = screen.locator(".bank-settings-profile-row");
  const primaryGroup = screen.locator(".bank-settings-group").first();
  const accountGroup = screen.locator(".bank-settings-group-accounts");
  await expect(warning).toHaveCSS("padding", "9px 16px");
  await expect(profile.locator(".bank-avatar-initials")).toHaveCSS("width", "50px");
  await expect(primaryGroup.locator(".bank-settings-icon").first()).toHaveCSS("width", "28px");

  const phoneBox = await page.locator(".bank-phone").boundingBox();
  const warningBox = await warning.boundingBox();
  const profileBox = await profile.boundingBox();
  const primaryBox = await primaryGroup.boundingBox();
  const accountBox = await accountGroup.boundingBox();
  expect(phoneBox).not.toBeNull();
  expect(warningBox).not.toBeNull();
  expect(profileBox).not.toBeNull();
  expect(primaryBox).not.toBeNull();
  expect(accountBox).not.toBeNull();
  expect(screen).toHaveCSS("padding-left", "18px");
  expect(warningBox!.width).toBeCloseTo(phoneBox!.width - 36, 1);
  expect(Math.abs(warningBox!.height - 97)).toBeLessThanOrEqual(1);
  expect(Math.abs(profileBox!.height - 74)).toBeLessThanOrEqual(1);
  expect(Math.abs(primaryBox!.height - 142)).toBeLessThanOrEqual(1);
  expect(Math.abs(accountBox!.y - 570)).toBeLessThanOrEqual(1);
});

test("settings actions verify the device and save alert, security, travel, account, and feedback changes", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/preview?view=settings");
  await page.locator(".bank-settings-profile-row").click();
  await expect(page.getByRole("heading", { name: "Profile", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close profile" }).click();
  await expect(page.locator(".bank-settings-screen")).toBeVisible();

  await page.getByRole("button", { name: "Verify this device" }).click();
  await expect(page.getByRole("heading", { name: "Verify this device" })).toBeVisible();
  await page.getByLabel("Four-digit PIN").fill("0000");
  await page.getByRole("button", { name: "Verify this device", exact: true }).click();
  await expect(page.locator(".bank-settings-error")).toHaveText("That demo PIN is incorrect.");
  await page.getByLabel("Four-digit PIN").fill("1234");
  await page.getByRole("button", { name: "Verify this device", exact: true }).click();
  await expect(page.locator(".bank-settings-success")).toHaveText("Device verified.");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".bank-settings-warning strong")).toHaveText("This device is verified");
  await page.getByRole("button", { name: "Manage device verification" }).click();
  await page.getByRole("button", { name: "Remove device verification" }).click();
  await expect(page.locator(".bank-settings-warning strong")).toHaveText("This device is unverified");

  await page.getByRole("button", { name: "Security", exact: true }).click();
  await page.getByLabel("Auto-lock after inactivity").selectOption("1");
  const biometric = page.getByRole("switch", { name: "Biometric unlock preference" });
  await expect(biometric).toHaveAttribute("aria-checked", "true");
  await biometric.click();
  await expect(biometric).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText(/Password changes are disabled in the development preview/)).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByRole("button", { name: "Manage alert preferences" }).click();
  const largePurchase = page.getByRole("switch", { name: "Large purchase alerts" });
  await largePurchase.click();
  await expect(largePurchase).toHaveAttribute("aria-checked", "false");
  await largePurchase.click();
  for (const label of ["Payment and transfer alerts", "Low balance alerts", "Payment reminders", "Deposit alerts", "Security alerts"]) {
    const toggle = page.getByRole("switch", { name: label });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
  }
  const lowBalanceThreshold = page.locator("#settings-low-balance");
  await lowBalanceThreshold.fill("60000");
  await lowBalanceThreshold.blur();
  await expect(lowBalanceThreshold).toHaveValue("50000");
  await lowBalanceThreshold.fill("40");
  const largePurchaseThreshold = page.locator("#settings-large-purchase");
  await largePurchaseThreshold.fill("60000");
  await largePurchaseThreshold.blur();
  await expect(largePurchaseThreshold).toHaveValue("50000");
  await largePurchaseThreshold.fill("400");
  await expect(largePurchaseThreshold).toHaveValue("400");
  await page.getByLabel("Default account").selectOption("money-mk");
  await page.getByLabel("Statement delivery preference").selectOption("paper");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Manage alert preferences" }).click();
  await expect(page.locator("#settings-large-purchase")).toHaveValue("400");
  await expect(page.getByLabel("Default account")).toHaveValue("money-mk");
  await expect(page.getByLabel("Statement delivery preference")).toHaveValue("paper");
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByRole("button", { name: "Travel notices", exact: true }).click();
  await page.getByLabel("Destination").fill("   ");
  await page.getByRole("button", { name: "Save travel notice" }).click();
  await expect(page.locator(".bank-settings-error")).toHaveText("Enter a travel destination.");
  await expect(page.getByText("No travel notices have been added.")).toBeVisible();
  await page.getByLabel("Destination").fill("New York, NY");
  const start = new Date().toISOString().slice(0, 10);
  const endDate = new Date();
  endDate.setUTCDate(endDate.getUTCDate() + 2);
  await page.getByLabel("Start date").fill(start);
  await page.getByLabel("End date").fill(endDate.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Save travel notice" }).click();
  await expect(page.locator(".bank-settings-travel-item")).toContainText("New York, NY");
  await page.getByRole("button", { name: "Remove travel notice for New York, NY" }).click();
  await expect(page.getByText("No travel notices have been added.")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByRole("button", { name: "Send feedback", exact: false }).click();
  await page.getByLabel("Your feedback").fill("Please add a clearer alert summary.");
  await page.getByRole("button", { name: "Send feedback", exact: true }).click();
  await expect(page.locator(".bank-settings-success")).toHaveText("Feedback saved for this local preview only; it was not sent to the bank.");
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByRole("button", { name: "User agreements", exact: true }).click();
  const termsPagePromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Terms of service/ }).click();
  const termsPage = await termsPagePromise;
  await expect(termsPage).toHaveURL(/terms-of-service/);
  await expect(termsPage.getByRole("heading", { name: "Terms of Service." })).toBeVisible();
  await termsPage.close();
  const securityPagePromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Privacy & security resources/ }).click();
  const securityPage = await securityPagePromise;
  await expect(securityPage).toHaveURL(/security-and-fraud-resources/);
  await securityPage.close();
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await expect(page.getByRole("button", { name: "Version info", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Bravera Bank", exact: true }).click();
  await expect(page).toHaveURL(/view=accounts/);
  await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
  await page.goto("/#/preview?view=settings");
  await page.getByRole("button", { name: /Add account/ }).click();
  const linkedAccounts = page.getByRole("dialog", { name: "Linked institutions" });
  await expect(linkedAccounts).toBeVisible();
  await linkedAccounts.getByRole("button", { name: "Add an institution" }).click();
  await page.locator("#linked-name").fill("Community Credit Union");
  await page.locator("#linked-account-number").fill("1234567890");
  await page.locator("#linked-routing-number").fill("091310615");
  await page.locator("#linked-balance").fill("250.00");
  await linkedAccounts.getByRole("button", { name: "Add to net worth" }).click();
  await expect(linkedAccounts).toContainText("Community Credit Union");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await expect(page.getByRole("button", { name: "Reset cached data", exact: false })).toHaveCount(0);
  await expect(page.locator(".bank-settings-warning strong")).toHaveText("This device is unverified");
});

test("eStatements enrollment validates selections, commits only on save, and unlocks current statements", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/preview?sheet=estatements");
  let dialog = page.getByRole("dialog", { name: "eStatements" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("tab", { name: "Enrollment" })).toHaveAttribute("aria-selected", "true");

  await dialog.getByRole("button", { name: "Agree to terms and enroll" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Select at least one account to enroll in eStatements.");
  await expect(page.locator(".bank-toast")).toHaveCount(0);

  await dialog.getByRole("switch", { name: /Daily x5944/ }).click();
  await dialog.getByLabel("Delivery email").fill("justine.statements@example.com");
  await expect(page.locator(".bank-toast")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Enroll Now", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "eStatements" });
  await expect(dialog.getByLabel("Delivery email")).toHaveValue("zjxiera10@example.com");
  await expect(dialog.getByRole("switch", { name: /Daily x5944/ })).toHaveAttribute("aria-checked", "false");
  await dialog.getByRole("switch", { name: /Daily x5944/ }).click();
  await dialog.getByLabel("Delivery email").fill("justine.statements@example.com");
  await dialog.getByRole("button", { name: "Agree to terms and enroll" }).click();
  await expect(page.locator(".bank-toast")).toHaveText(/eStatements enrollment saved/);
  await expect.poll(() => page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith("bravera-mobile-estmt"));
    const raw = key ? localStorage.getItem(key) : null;
    if (!raw) return false;
    const saved = JSON.parse(raw);
    return saved.enrolled && saved.email === "justine.statements@example.com" && saved.accountIds.includes("daily");
  })).toBe(true);

  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Enroll Now", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "eStatements" });
  await expect(dialog.getByRole("tab", { name: "Documents" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByText("Daily — statement", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Money MK 0001 — statement", { exact: true })).toHaveCount(0);
  await dialog.getByRole("radio", { name: "Notices" }).click();
  await expect(dialog.getByText("Overdraft coverage election", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Reg D withdrawal notice", { exact: true })).toHaveCount(0);
  await dialog.getByRole("radio", { name: "eStatements" }).click();
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.locator(".bank-stmt-preview")).toContainText("Opening balance");

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^bravera-statement-daily-.*\.txt$/);
});

test("matches the reference document density without truncating the November notice", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/preview?view=documents");
  const rows = page.locator(".bank-document-row");
  await expect(rows.first()).toHaveCSS("min-height", "53px");
  const noticeTitle = rows.nth(1).locator(".bank-document-main strong");
  await expect(noticeTitle).toHaveText("Charge Back Notices November 2026");
  expect(await noticeTitle.evaluate((title) => title.scrollWidth <= title.clientWidth)).toBe(true);
  const firstRow = await rows.nth(0).boundingBox();
  const secondRow = await rows.nth(1).boundingBox();
  expect(firstRow).not.toBeNull();
  expect(secondRow).not.toBeNull();
  expect(secondRow!.y - firstRow!.y).toBeLessThanOrEqual(56);
});

test("lets users choose the transfer date and prevents unsupported future transfers", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 853 });
  await page.goto("/#/preview?sheet=transfer");
  const dateInput = page.getByLabel("Date", { exact: true });
  await expect(dateInput).toHaveValue("");
  await expect(page.locator(".bank-transfer-date-row .bank-transfer-option-value")).toContainText("Soonest available");

  const tomorrow = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  await dateInput.fill(tomorrow);
  await expect(dateInput).toHaveValue(tomorrow);
  await expect(page.locator(".bank-transfer-date-row .bank-transfer-option-value")).not.toContainText("Soonest available");

  await page.locator("#bank-amount").fill("1.00");
  await page.getByRole("button", { name: "Submit transfer" }).click();
  await expect(page.getByRole("alert")).toHaveText("Future-dated transfers are not available here. Choose the soonest available date.");
});

test("matches standalone card-management and conversation reference landmarks", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 1280 });
  await page.goto("/#/preview?view=manage-card");
  const phone = page.locator(".bank-phone");
  const header = page.locator(".bank-manage-card-header");
  await expect(header).toHaveCSS("min-height", "76px");
  await expect(header).toHaveCSS("padding-left", "27px");
  await expect(header.getByRole("button", { name: "Go back" })).toHaveCSS("width", "60px");
  await expect(header.getByRole("button", { name: "Go back" })).toHaveCSS("height", "60px");
  await expect(phone.locator(".bank-card-services-title").first()).toHaveCSS("margin-top", "32px");
  await expect(phone.locator(".bank-card-services-title").first()).toHaveCSS("margin-bottom", "24px");
  await expect(phone.locator(".bank-card-service-row").first()).toHaveCSS("min-height", "68px");
  await expect(phone.locator(".bank-card-wallet-title")).toHaveCSS("margin-top", "28px");

  await page.goto("/#/preview?view=conversation");
  const conversationHeader = page.locator(".bank-conversation-header");
  await expect(conversationHeader).toHaveCSS("padding-left", "27px");
  await expect(conversationHeader.getByRole("button", { name: "Go back" })).toHaveCSS("width", "60px");
  await expect(conversationHeader.getByRole("button", { name: "Close conversation" })).toHaveCSS("width", "60px");
  await expect(page.locator(".bank-conversation-compose")).toHaveCSS("min-height", "122px");
  await expect(page.locator(".bank-conversation-compose")).toHaveCSS("padding-top", "28px");
  await expect(page.locator(".bank-conversation-compose")).toHaveCSS("padding-bottom", "68px");
});

test("matches the reference spacing on the standalone profile preview", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 1280 });
  await page.goto("/#/preview?view=profile");
  const profile = page.locator(".bank-profile-page");
  await expect(profile).toBeVisible();
  await expect(profile.getByRole("heading", { name: "Justine Carrillo" })).toBeVisible();
  await expect(profile.locator(".bank-profile-header")).toHaveCSS("min-height", "178px");
  await expect(profile.locator(".bank-profile-header")).toHaveCSS("padding-top", "108px");
  await expect(profile.locator(".bank-profile-content")).toHaveCSS("padding-top", "62px");
  await expect(profile.locator(".bank-profile-section-label").first()).toHaveCSS("margin-top", "44px");
  await expect(profile.locator(".bank-profile-section-label").nth(1)).toHaveCSS("margin-top", "28px");
  await expect(profile.locator(".bank-profile-note").first()).toHaveCSS("margin-left", "27px");

  const top = (selector: string, index = 0) => profile.locator(selector).nth(index).evaluate((element) => element.getBoundingClientRect().top);
  expect(Math.abs((await top(".bank-profile-initials")) - 240)).toBeLessThanOrEqual(2);
  expect(Math.abs((await top(".bank-profile-row", 0)) - 472)).toBeLessThanOrEqual(2);
  expect(Math.abs((await top(".bank-profile-contact-card")) - 621)).toBeLessThanOrEqual(2);
  expect(Math.abs((await top(".bank-profile-content > .bank-profile-row:last-of-type")) - 976)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(590);

  await page.setViewportSize({ width: 320, height: 844 });
  await expect(profile.locator(".bank-profile-row").first()).toHaveCSS("padding-left", "12px");
  await expect(profile.locator(".bank-profile-contact-card")).toHaveCSS("padding-left", "16px");
  expect(await profile.locator(".bank-profile-row").first().locator("span").first().evaluate((label) => label.getBoundingClientRect().height)).toBeLessThan(24);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await profile.locator(".bank-profile-contact-card").evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
});

test("uses the uploaded reference icons on the card-management page and home card", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 1280 });
  await page.goto("/#/preview?view=manage-card");
  const cardPage = page.locator(".bank-manage-card-page");
  await expect(cardPage).toBeVisible();
  const icons = cardPage.locator(".bank-card-service-icon");
  await expect(icons).toHaveCount(5);
  const iconSources = await icons.evaluateAll((images) => images.map((image) => image.getAttribute("src")));
  expect(iconSources).toEqual([
    "/images/mobile/card-service-icons/alerts-and-protections.png",
    "/images/mobile/card-service-icons/report-lost-stolen.png",
    "/images/mobile/card-service-icons/reorder-card.png",
    "/images/mobile/card-service-icons/activate-card.png",
    "/images/mobile/card-service-icons/apple-pay.png",
  ]);
  await expect.poll(() => icons.evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).naturalWidth === 36),
  )).toBe(true);
  await expect(cardPage.getByRole("button", { name: "Activate new card" })).toBeDisabled();
  await expect(cardPage.getByRole("button", { name: "Add to Apple Wallet" })).toBeVisible();

  await page.goto("/#/preview?view=home");
  const homeCard = page.locator(".bank-card").filter({ hasText: "JUSTINE REGINA CARRIL" });
  await expect(homeCard).toHaveCount(1);
  const homeIcons = homeCard.locator(".bank-card-management-travel-icon, .bank-card-management-card-icon");
  await expect(homeIcons).toHaveCount(2);
  const homeIconSources = await homeIcons.evaluateAll((images) => images.map((image) => image.getAttribute("src")));
  expect(homeIconSources).toEqual([
    "/images/mobile/card-management-icons/travel-notice.png",
    "/images/mobile/card-management-icons/cardholder-card.png",
  ]);
  await expect.poll(() => homeIcons.evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
  )).toBe(true);
});

test("the banking preview is clean and the sign-in shortcut opens the login page", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const authRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/auth/")) authRequests.push(request.url());
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in to online banking" }).click();
  await expect(page).toHaveURL(/login/);
  await expect(page.getByRole("heading", { name: "Sign in to online banking" })).toBeVisible();
  await expect(page.getByLabel("User ID")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  expect(authRequests).toEqual([]);

  await page.goto("/#/preview?view=home");
  await expect(page.locator(".bank-phone")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
  await expect(page.locator(".bank-preview-sidebar")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Dashboard preview" })).toHaveCount(0);
  await expect(page.getByText("Choose any page or sheet to preview it in the mobile banking app.")).toHaveCount(0);
  const nativeApp = page.locator(".bank-native");
  await expect(nativeApp).not.toHaveClass(/bank-dark/);
  const switchCard = page.locator(".bank-switchkit-card");
  await expect(switchCard).toBeVisible();
  await expect(switchCard.locator(".bank-card-subtitle")).toHaveCSS("margin-bottom", "16px");
  await expect(switchCard.locator(".bank-card-body")).toHaveCSS("margin-bottom", "24px");
  await expect(switchCard.locator(".bank-powered-by")).toHaveCSS("margin-top", "12px");
  const promoTitles = page.locator(".bank-card-title");
  await expect(promoTitles).toHaveCount(2);
  await expect(promoTitles.first()).toHaveCSS("margin-top", "18px");
  await expect(promoTitles.first()).toHaveCSS("margin-bottom", "10px");
  await expect(page.locator(".bank-card-body").nth(1)).toHaveCSS("margin-bottom", "22px");
  await expect(page.locator(".bank-card-body").nth(2)).toHaveCSS("margin-bottom", "22px");

  await page.goto("/#/preview?view=transactions");
  const transactionPage = page.locator(".bank-transactions-page");
  await expect(nativeApp).not.toHaveClass(/bank-dark/);
  await expect(transactionPage).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(transactionPage.locator(".bank-date-group h2").first()).toHaveCSS("color", "rgb(21, 23, 26)");
  await expect(transactionPage.locator(".bank-transaction-name").first()).toHaveCSS("color", "rgb(21, 23, 26)");

  for (const [view, marker] of [
    ["accounts", "Accounts"],
    ["transactions", "Transactions"],
    ["details&transaction=tx-sezzle&account=daily&from=home", "Details"],
    ["transfers", "No transfers scheduled."],
    ["documents", "Statement November 2026"],
    ["payees", "Select payee"],
    ["profile", "Justine Carrillo"],
    ["settings", "Settings"],
    ["manage-card", "Daily x5944"],
    ["conversation", "New conversation"],
    ["passcode", "Enter passcode"],
  ]) {
    const [viewName, query] = view.split("&");
    await page.goto(`/#/preview?view=${viewName}${query ? `&${query}` : ""}`);
    await expect(page).toHaveURL(new RegExp(`view=${viewName}`));
    await expect(page.locator(".bank-phone")).toContainText(marker);
    await expect(nativeApp).not.toHaveClass(/bank-dark/);
  }

  await page.goto("/#/preview?sheet=profile");
  const profileEditor = page.getByRole("dialog", { name: "Profile" });
  await expect(profileEditor).toBeVisible();
  await expect(profileEditor.locator(".bank-profile-editor-form")).toHaveCSS("padding-top", "18px");
  await expect(profileEditor.locator(".bank-profile-large-initials")).toHaveCSS("width", "88px");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.goto("/#/preview?sheet=transfer");
  const transferDialog = page.getByRole("dialog", { name: "Transfer" });
  await expect(transferDialog).toBeVisible();
  await expect(nativeApp).not.toHaveClass(/bank-dark/);
  await transferDialog.getByRole("button", { name: "Close transfer" }).click();
  await expect(transferDialog).toHaveCount(0);

  await page.goto("/#/preview?sheet=switchkit");
  await expect(page.getByRole("dialog", { name: "Switch Kit" })).toBeVisible();
  await expect(nativeApp).not.toHaveClass(/bank-dark/);

  expect(authRequests).toEqual([]);
});

test("Justine can sign in with her demo credentials and PIN", async ({ page }) => {
  await page.goto("/#/login");
  await page.getByLabel("User ID").fill("justine.carrillo");
  await page.getByLabel("Password").fill("bravera2024");
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page.getByRole("heading", { name: "Enter passcode" })).toBeVisible();
  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: `Digit ${digit}`, exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Hi, Justine" })).toBeVisible();
});
