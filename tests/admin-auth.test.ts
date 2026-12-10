import assert from "node:assert/strict";
import test from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT_USER = "root@bravera.test";
const ROOT_PASSWORD = "Root-Only-Strong-Password-42!";
const STAFF_PASSWORD = "Staff-Only-Strong-Password-42!";

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => server.listen(0, "127.0.0.1", () => resolve()).once("error", reject));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate test port.");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

test("staff identity, customer ownership, delegated Super Admin, and audit are server-enforced", async (t) => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const temp = mkdtempSync(path.join(tmpdir(), "bravera-admin-auth-"));
  const child: ChildProcess = spawn(process.execPath, [path.join(root, "node_modules/tsx/dist/cli.mjs"), "server/index.ts"], {
    cwd: root,
    env: {
      ...process.env,
      API_PORT: String(port),
      BRAVERA_STAFF_SUPER_ADMIN_USER: ROOT_USER,
      BRAVERA_STAFF_SUPER_ADMIN_PASSWORD: ROOT_PASSWORD,
      BRAVERA_STORE_PATH: path.join(temp, "bank.json"),
      BRAVERA_ADMIN_STORE_PATH: path.join(temp, "admin.json"),
    },
    stdio: "ignore",
  });
  t.after(() => {
    child.kill("SIGTERM");
    rmSync(temp, { recursive: true, force: true });
  });

  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* server booting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (attempt === 79) throw new Error("Bravera API did not start for the authorization test.");
  }

  type ApiResponse = { status: number; data: Record<string, any>; cookie: string };
  const api = async (route: string, options: { method?: string; body?: unknown; cookie?: string; expected?: number } = {}): Promise<ApiResponse> => {
    const response = await fetch(`${base}${route}`, {
      method: options.method || "GET",
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(options.cookie ? { Cookie: options.cookie } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
    const data = await response.json().catch(() => ({})) as Record<string, any>;
    assert.equal(response.status, options.expected ?? 200, `${options.method || "GET"} ${route}: ${response.status} ${JSON.stringify(data)}`);
    const cookieHeaders = response.headers.getSetCookie?.() || [];
    const cookie = cookieHeaders.map((item) => item.split(";")[0]).find((item) => /^bravera_staff=.+/.test(item)) || response.headers.get("set-cookie")?.split(",").map((item) => item.trim().split(";")[0]).find((item) => /^bravera_staff=.+/.test(item)) || options.cookie || "";
    return { status: response.status, data, cookie };
  };
  const login = async (username: string, password: string, expected = 200) => {
    const response = await api("/api/staff/session", { method: "POST", body: { username, password, role: "super_admin" }, expected });
    assert.equal("token" in response.data, false, "staff session token must remain HttpOnly, not be returned to JavaScript");
    return response.cookie;
  };

  await api("/api/staff/users", { expected: 401 });
  await api("/api/cards", { expected: 401 });
  await api("/api/staff/session", { method: "POST", body: { username: "admin", password: "admin" }, expected: 401 });
  for (let index = 0; index < 5; index++) await api("/api/staff/session", { method: "POST", body: { username: "nonexistent.staff", password: "wrong" }, expected: 401 });
  await api("/api/staff/session", { method: "POST", body: { username: "nonexistent.staff", password: "wrong" }, expected: 429 });
  const rootCookie = await login(ROOT_USER, ROOT_PASSWORD);
  assert.match(rootCookie, /^bravera_staff=/);
  assert.equal((await api("/api/staff/me", { cookie: rootCookie })).data.staff.isRoot, true);

  const createdAdmin = await api("/api/staff/admins", { method: "POST", cookie: rootCookie, expected: 201, body: {
    username: "limited.one", fullName: "Limited One", password: STAFF_PASSWORD, role: "admin",
  } });
  const limitedId = createdAdmin.data.admin.id as string;
  assert.equal("passwordHash" in createdAdmin.data.admin, false);
  assert.equal("salt" in createdAdmin.data.admin, false);
  const auditor = await api("/api/staff/admins", { method: "POST", cookie: rootCookie, expected: 201, body: {
    username: "auditor.one", fullName: "Auditor One", password: STAFF_PASSWORD, role: "auditor",
  } });
  const auditorId = auditor.data.admin.id as string;
  await api("/api/staff/admins", { method: "POST", cookie: rootCookie, expected: 400, body: {
    username: "bad.auditor", fullName: "Invalid Auditor", password: STAFF_PASSWORD, role: "auditor", superPrivileges: { allCustomers: true },
  } });
  await api("/api/staff/users/michael.anderson/owner", { method: "PUT", cookie: rootCookie, body: { ownerAdminId: limitedId } });

  const limitedCookie = await login("limited.one", STAFF_PASSWORD);
  const limitedMe = await api("/api/staff/me", { cookie: limitedCookie });
  assert.equal(limitedMe.data.staff.role, "admin", "the browser cannot select a stronger role");
  const customerList = await api("/api/staff/users", { cookie: limitedCookie });
  assert.deepEqual(customerList.data.users.map((user: { userId: string }) => user.userId), ["michael.anderson"]);
  assert.match(customerList.data.users[0].id, /^user-/);
  assert.equal("passwordHash" in customerList.data.users[0], false);
  await api("/api/staff/users/michael.anderson/ledger", { cookie: limitedCookie });
  const limitedCards = await api("/api/staff/users/michael.anderson/cards", { cookie: limitedCookie });
  assert.equal(limitedCards.data.simulated, true);
  const limitedCardEdit = await api("/api/staff/users/michael.anderson/cards/credit-rewards", { method: "PATCH", cookie: limitedCookie, body: { holder: "Changed Name" } });
  assert.equal(limitedCardEdit.data.profile.holder, "Changed Name");
  await api("/api/staff/users/michael.anderson/pin", { method: "POST", cookie: limitedCookie, body: { pin: "9876" }, expected: 403 });

  const initialCards = await api("/api/staff/users/michael.anderson/cards", { cookie: rootCookie });
  assert.equal(initialCards.data.cardProfiles["credit-rewards"].holder, "Changed Name");
  const editedCard = await api("/api/staff/users/michael.anderson/cards/credit-rewards", {
    method: "PATCH", cookie: rootCookie, body: { holder: "Sample Cardholder", last4: "0427", expires: "12/29" },
  });
  assert.equal(editedCard.data.profile.holder, "Sample Cardholder");
  assert.equal(editedCard.data.profile.last4, "0427");
  await api("/api/staff/users/michael.anderson/cards/credit-rewards", { method: "PATCH", cookie: rootCookie, body: { number: "4111111111111111" }, expected: 400 });
  await api("/api/staff/users/michael.anderson/cards/no-such-card", { method: "PATCH", cookie: rootCookie, body: { holder: "Sample Person" }, expected: 404 });
  const savedCards = await api("/api/staff/users/michael.anderson/cards", { cookie: rootCookie });
  assert.equal(savedCards.data.cardProfiles["credit-rewards"].last4, "0427");
  const cardAudit = await api("/api/staff/audit", { cookie: rootCookie });
  assert.ok(cardAudit.data.audit.some((entry: { action: string }) => entry.action === "Updated simulated card details"));

  const createdByLimited = await api("/api/staff/users", { method: "POST", cookie: limitedCookie, body: {
    userId: "customer.limited", first: "Created", last: "By Staff", email: "created.staff@example.test", password: "Customer-Password-123!",
  }, expected: 201 });
  assert.match(createdByLimited.data.initialPin, /^\d{4}$/);
  assert.match(createdByLimited.data.customerId, /^user-/);
  assert.equal(createdByLimited.data.ownerAdminId, limitedId, "staff-created profiles are assigned to their creator");
  await api("/api/staff/users", { cookie: limitedCookie }).then(({ data }) => assert.equal(data.users.length, 2));

  const createdCustomer = await api("/api/auth/signup", { method: "POST", body: {
    userId: "customer.other", first: "Other", last: "Customer", email: "other@example.test", password: "Customer-Password-123!",
  } });
  assert.equal(createdCustomer.data.user.userId, "customer.other");
  await api("/api/staff/users/customer.other/ledger", { cookie: limitedCookie, expected: 404 });
  await api("/api/staff/users/customer.other/cards", { cookie: limitedCookie, expected: 404 });
  await api("/api/staff/users", { cookie: limitedCookie }).then(({ data }) => assert.equal(data.users.length, 2));
  await api(`/api/staff/admins/${limitedId}`, { method: "DELETE", cookie: rootCookie, expected: 409 });

  await api("/api/staff/users/customer.other/owner", { method: "PUT", cookie: rootCookie, body: { ownerAdminId: auditorId } });
  const auditorCookie = await login("auditor.one", STAFF_PASSWORD);
  await api("/api/staff/admins", { method: "POST", cookie: auditorCookie, body: {
    username: "auditor.created", fullName: "Must Not Exist", password: STAFF_PASSWORD, role: "admin",
  }, expected: 403 });
  await api("/api/staff/users", { method: "POST", cookie: auditorCookie, body: {
    userId: "auditor.customer", first: "No", last: "Write", email: "no-write@example.test", password: "Customer-Password-123!",
  }, expected: 403 });
  await api("/api/staff/users", { cookie: auditorCookie }).then(({ data }) => assert.deepEqual(data.users.map((user: { userId: string }) => user.userId), ["customer.other"]));
  await api("/api/staff/users/michael.anderson/ledger", { cookie: auditorCookie, expected: 404 });
  await api("/api/staff/users/michael.anderson/pin", { method: "POST", cookie: auditorCookie, body: { pin: "9876" }, expected: 403 });

  const partial = await api("/api/staff/admins", { method: "POST", cookie: rootCookie, expected: 201, body: {
    username: "global.reader", fullName: "Global Reader", password: STAFF_PASSWORD, role: "admin", superPrivileges: { allCustomers: true },
  } });
  const partialCookie = await login("global.reader", STAFF_PASSWORD);
  assert.equal((await api("/api/staff/users", { cookie: partialCookie })).data.users.length, 3);
  await api("/api/staff/admins", { cookie: partialCookie, expected: 403 });
  await api("/api/staff/users/michael.anderson/owner", { method: "PUT", cookie: partialCookie, body: { ownerAdminId: auditorId }, expected: 403 });

  const delegate = await api("/api/staff/admins", { method: "POST", cookie: rootCookie, expected: 201, body: {
    username: "delegate.one", fullName: "Full Delegate", password: STAFF_PASSWORD, role: "admin", superAdmin: true,
  } });
  const delegateId = delegate.data.admin.id as string;
  const delegateCookie = await login("delegate.one", STAFF_PASSWORD);
  assert.equal((await api("/api/staff/me", { cookie: delegateCookie })).data.staff.superAdmin, true);
  assert.equal((await api("/api/staff/users", { cookie: delegateCookie })).data.users.length, 3);
  const delegatePin = await api("/api/staff/users/customer.other/pin", { method: "POST", cookie: delegateCookie, body: { pin: "4826" } });
  assert.equal(delegatePin.data.user.hasPin, true);
  assert.equal("pinHash" in delegatePin.data.user, false);
  await api("/api/staff/admins", { method: "POST", cookie: delegateCookie, expected: 403, body: {
    username: "delegate.escalation", fullName: "No Escalation", password: STAFF_PASSWORD, role: "admin", superAdmin: true,
  } });
  await api(`/api/staff/admins/${delegateId}`, { method: "PATCH", cookie: delegateCookie, body: { superAdmin: false }, expected: 403 });
  await api(`/api/staff/admins/${auditorId}`, { method: "PATCH", cookie: delegateCookie, body: { active: false } });

  const audit = await api("/api/staff/audit", { cookie: rootCookie });
  assert.ok(audit.data.audit.some((entry: { action: string }) => entry.action === "Created staff account"));
  assert.ok(audit.data.audit.some((entry: { action: string }) => entry.action === "Viewed customer ledger"));
  assert.ok(audit.data.audit.some((entry: { action: string }) => entry.action === "Blocked customer ledger access"));

  await api(`/api/staff/admins/${limitedId}`, { method: "PATCH", cookie: rootCookie, body: { capabilities: { manageAccounts: false } } });
  const limitedNoLedgerCookie = await login("limited.one", STAFF_PASSWORD);
  await api("/api/staff/users/michael.anderson/ledger", { cookie: limitedNoLedgerCookie, expected: 404 });
  await api("/api/staff/users", { cookie: limitedNoLedgerCookie }).then(({ data }) => assert.equal(data.users.length, 2));
  await api(`/api/staff/admins/${limitedId}`, { method: "PATCH", cookie: rootCookie, body: { active: false } });
  await api("/api/staff/me", { cookie: limitedCookie, expected: 401 });
  await api("/api/staff/me", { cookie: limitedNoLedgerCookie, expected: 401 });
  await api("/api/staff/revoke-all-sessions", { method: "POST", cookie: partialCookie, expected: 403 });
  const revokedRoot = await api("/api/staff/revoke-all-sessions", { method: "POST", cookie: rootCookie });
  assert.equal(revokedRoot.data.ok, true);
  await api("/api/staff/me", { cookie: rootCookie, expected: 401 });
  assert.equal((await api("/api/staff/me", { cookie: revokedRoot.cookie })).data.staff.isRoot, true);
});
