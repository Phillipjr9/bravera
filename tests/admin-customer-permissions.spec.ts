import { test, expect } from "@playwright/test";

const customers = [
  {
    userId: "customer.one",
    first: "Jordan",
    last: "Lee",
    email: "jordan.lee@example.com",
    memberSince: "2024",
    hasPin: true,
    isRestricted: false,
    createdByStaffId: "admin-one",
  },
  {
    userId: "customer.two",
    first: "Casey",
    last: "Park",
    email: "casey.park@example.com",
    memberSince: "2025",
    hasPin: false,
    isRestricted: false,
    createdByStaffId: "admin-two",
  },
];

const staff = [
  { id: "admin-one", name: "Test Admin", email: "admin@example.com", role: "limited_admin", active: true },
  { id: "admin-two", name: "Other Admin", email: "other.admin@example.com", role: "limited_admin", active: true },
  { id: "super-one", name: "Super Admin", email: "super@example.com", role: "super_admin", active: true },
];

test("Admin has full super-admin customer, ownership, staff, and platform permissions", async ({ page }) => {
  const profileUpdates: Array<{ userId: string; body: Record<string, unknown> }> = [];
  const ownerUpdates: Array<{ userId: string; body: Record<string, unknown> }> = [];
  const passwordResets: Record<string, unknown>[] = [];
  const customerDeletions: Record<string, unknown>[] = [];
  const staffCreates: Record<string, unknown>[] = [];
  const staffUpdates: Array<{ id: string; body: Record<string, unknown> }> = [];
  const supportUpdates: Record<string, unknown>[] = [];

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
      return json({ ok: true, role: "limited_admin", name: "Test Admin", email: "admin@example.com" });
    }
    if (pathname === "/api/staff/users" && method === "GET") return json({ users: customers });
    if (pathname === "/api/staff/members" && method === "GET") return json({ staff });
    if (pathname === "/api/staff/members" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      staffCreates.push(body);
      return json({ id: "new-staff", active: true, ...body }, 201);
    }
    const staffMatch = pathname.match(/^\/api\/staff\/members\/([^/]+)$/);
    if (staffMatch && method === "PATCH") {
      staffUpdates.push({ id: decodeURIComponent(staffMatch[1]), body: request.postDataJSON() as Record<string, unknown> });
      return json({ ok: true });
    }
    if (pathname === "/api/staff/overview") {
      return json({ summary: { customers: 2, accounts: 2, deposit_cents: 125000 }, monthly: [], cases: [] });
    }
    if (pathname === "/api/staff/cases") return json({ cases: [] });
    if (pathname === "/api/staff/cards") return json({ cards: [] });
    if (pathname === "/api/staff/transactions" && method === "GET") {
      return json({ transactions: [{
        id: "transaction-one",
        userId: customers[1].userId,
        first: customers[1].first,
        last: customers[1].last,
        name: "ATM Withdrawal",
        amountCents: -2500,
        date: "2024-03-10",
        description: "Customer transaction",
        category: "Cash",
        status: "Posted",
        method: "Debit card",
        accountName: "Everyday Checking",
      }], limit: 50, offset: 0 });
    }
    if (pathname === "/api/staff/disputes") {
      return json({ disputes: [{
        id: "dispute-one",
        userId: customers[1].userId,
        first: customers[1].first,
        last: customers[1].last,
        transactionId: "transaction-one",
        transactionName: "ATM Withdrawal",
        amountCents: -2500,
        transactionDate: "2024-03-11T00:00:00.000Z",
        reason: "Incorrect amount",
        details: "The transaction amount does not match the receipt.",
        status: "open",
        resolution: null,
        createdAt: "2024-03-11T00:00:00.000Z",
        updatedAt: "2024-03-11T00:00:00.000Z",
      }] });
    }
    if (pathname === "/api/config/support" && method === "GET") return json({ email: "support@example.com", phone: "8005550100" });
    if (pathname === "/api/staff/settings/support" && method === "PUT") {
      const body = request.postDataJSON() as Record<string, unknown>;
      supportUpdates.push(body);
      return json({ ok: true, ...body });
    }
    const profileMatch = pathname.match(/^\/api\/staff\/users\/([^/]+)\/profile$/);
    if (profileMatch && method === "PATCH") {
      profileUpdates.push({ userId: decodeURIComponent(profileMatch[1]), body: request.postDataJSON() as Record<string, unknown> });
      return json({ ok: true });
    }
    const ownerMatch = pathname.match(/^\/api\/staff\/users\/([^/]+)\/owner$/);
    if (ownerMatch && method === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      ownerUpdates.push({ userId: decodeURIComponent(ownerMatch[1]), body });
      return json({ ok: true, ownerStaffId: body.ownerStaffId });
    }
    if (pathname === "/api/staff/users/customer.one/password" && method === "POST") {
      passwordResets.push(request.postDataJSON() as Record<string, unknown>);
      return json({ ok: true, sessionsRevoked: true });
    }
    if (pathname === "/api/staff/users/bulk-access" && method === "POST") {
      customerDeletions.push(request.postDataJSON() as Record<string, unknown>);
      return json({ ok: true, count: 1, isRestricted: false, deleted: true });
    }
    return json({ ok: true });
  });

  const navigation = page.getByRole("navigation", { name: "Admin navigation" });
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { name: "Welcome back, Test" })).toBeVisible();
  await navigation.getByRole("button", { name: "Customers", exact: true }).click();

  const firstCustomerRow = page.getByRole("row").filter({ hasText: customers[0].userId });
  const otherAdminCustomerRow = page.getByRole("row").filter({ hasText: customers[1].userId });
  await expect(firstCustomerRow).toBeVisible();
  await expect(otherAdminCustomerRow).toBeVisible();
  await expect(firstCustomerRow.getByRole("button", { name: "Edit profile" })).toBeEnabled();
  await expect(otherAdminCustomerRow.getByRole("button", { name: "Edit profile" })).toBeEnabled();
  await expect(firstCustomerRow.getByRole("button", { name: "Reset password" })).toBeEnabled();
  await expect(firstCustomerRow.getByRole("button", { name: "Delete", exact: true })).toBeEnabled();

  const ownerSelect = otherAdminCustomerRow.getByLabel(/Customer owner for/);
  await expect(ownerSelect).toBeEnabled();
  await ownerSelect.selectOption("admin-one");
  await otherAdminCustomerRow.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => ownerUpdates.length).toBe(1);
  expect(ownerUpdates[0]).toEqual({ userId: customers[1].userId, body: { ownerStaffId: "admin-one" } });

  await otherAdminCustomerRow.getByRole("button", { name: "Edit profile" }).click();
  const profileDialog = page.locator(".ac-edit-dialog");
  await profileDialog.getByLabel("First name").fill("Casey Updated");
  await profileDialog.getByRole("button", { name: "Save profile" }).click();
  await expect.poll(() => profileUpdates.length).toBe(1);
  expect(profileUpdates[0]).toEqual({
    userId: customers[1].userId,
    body: { first: "Casey Updated", last: customers[1].last, email: customers[1].email },
  });

  await firstCustomerRow.getByRole("button", { name: "Reset password" }).click();
  const resetDialog = page.locator(".ac-edit-dialog");
  await resetDialog.getByLabel(/Temporary password/).fill("Temporary-Password-42");
  await resetDialog.getByRole("button", { name: "Reset password" }).click();
  await expect.poll(() => passwordResets.length).toBe(1);
  expect(passwordResets[0]).toEqual({ password: "Temporary-Password-42" });

  page.once("dialog", (dialog) => dialog.accept());
  await firstCustomerRow.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => customerDeletions.length).toBe(1);
  expect(customerDeletions[0]).toEqual({ userIds: [customers[0].userId], action: "delete" });

  await navigation.getByRole("button", { name: "Transactions", exact: true }).click();
  const transactionRow = page.getByRole("row").filter({ hasText: "ATM Withdrawal" });
  await expect(transactionRow.getByRole("button", { name: "Edit" })).toBeEnabled();
  await expect(transactionRow.getByRole("button", { name: "Remove" })).toBeEnabled();

  await navigation.getByRole("button", { name: "Disputes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Issue refund" })).toBeEnabled();

  await navigation.getByRole("button", { name: "Settings", exact: true }).click();
  const staffPanel = page.locator("section.ac-panel").filter({ has: page.getByRole("heading", { name: "Staff & permissions" }) });
  await expect(staffPanel.getByRole("heading", { name: "Staff & permissions" })).toBeVisible();
  await expect(staffPanel.getByRole("button", { name: "Create staff account" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save support contacts" })).toBeEnabled();
  await expect(page.getByLabel("Support email")).toBeEnabled();

  const otherStaffRow = staffPanel.getByLabel("Role for Other Admin").locator("xpath=ancestor::tr");
  await expect(otherStaffRow.getByLabel("Role for Other Admin")).toBeEnabled();
  await expect(otherStaffRow.getByLabel("Status for Other Admin")).toBeEnabled();
  await expect(otherStaffRow.getByLabel("New password for Other Admin")).toBeEnabled();
  await otherStaffRow.getByLabel("Role for Other Admin").selectOption("super_admin");
  await otherStaffRow.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => staffUpdates.length).toBe(1);
  expect(staffUpdates[0]).toEqual({
    id: "admin-two",
    body: { name: "Other Admin", email: "other.admin@example.com", role: "super_admin", active: true },
  });

  await staffPanel.getByLabel("Staff name").fill("New Admin");
  await staffPanel.getByLabel("Staff email").fill("new.admin@example.com");
  await staffPanel.getByLabel("Initial role").selectOption("limited_admin");
  await staffPanel.getByLabel(/Initial password/).fill("New-Admin-Password-42");
  await staffPanel.getByRole("button", { name: "Create staff account" }).click();
  await expect.poll(() => staffCreates.length).toBe(1);
  expect(staffCreates[0]).toEqual({
    name: "New Admin",
    email: "new.admin@example.com",
    role: "limited_admin",
    password: "New-Admin-Password-42",
  });

  await page.getByLabel("Support email").fill("help@example.com");
  await page.getByLabel("Support phone").fill("+1 800 555 0199");
  await page.getByRole("button", { name: "Save support contacts" }).click();
  await expect.poll(() => supportUpdates.length).toBe(1);
  expect(supportUpdates[0]).toEqual({ email: "help@example.com", phone: "+1 800 555 0199" });
});
