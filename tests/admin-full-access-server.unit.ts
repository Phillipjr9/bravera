import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { mock } from "node:test";
import type { ErrorRequestHandler } from "express";

const previousEnvironment = {
  databaseUrl: process.env.DATABASE_URL,
  vercel: process.env.VERCEL,
  tempDirectory: process.env.TMPDIR,
};
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-admin-full-access-test-"));
process.env.DATABASE_URL = "postgres://mocked-in-test";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const store = await import("../server/store.js");

type QueryRecord = { text: string; values: unknown[] };
const queries: QueryRecord[] = [];
let currentRole: string | null = "limited_admin";

const customerRows = [
  { userId: "customer.one", first: "Jordan", last: "Lee", email: "jordan@example.com", createdByStaffId: "admin-one" },
  { userId: "customer.two", first: "Casey", last: "Park", email: "casey@example.com", createdByStaffId: "admin-two" },
];
const staffRows = [
  { id: "admin-one", name: "Test Admin", email: "admin@example.com", role: "limited_admin", active: true, createdAt: "2026-01-01" },
  { id: "admin-two", name: "Other Admin", email: "other@example.com", role: "limited_admin", active: true, createdAt: "2026-01-02" },
  { id: "super-one", name: "Super Admin", email: "super@example.com", role: "super_admin", active: true, createdAt: "2026-01-03" },
];

async function handleQuery(text: string): Promise<Array<Record<string, unknown>>> {
  if (text.includes("FROM staff_sessions sess JOIN staff_members")) {
    return currentRole ? [{ id: "admin-one", name: "Test Admin", email: "admin@example.com", role: currentRole, active: true }] : [];
  }
  if (text.includes('SELECT user_id AS "userId"') && text.includes("FROM users ORDER BY")) return customerRows;
  if (text.includes("FROM transaction_disputes d JOIN users u")) return [];
  if (text.includes("SELECT count(DISTINCT u.user_id)::int AS customers")) return [{ customers: 2, accounts: 3, deposit_cents: 125000 }];
  if (text.includes("SELECT date_trunc('month', t.transaction_date)")) return [];
  if (text.includes("FROM monitoring_cases GROUP BY status")) return [];
  if (text.includes("FROM transactions t JOIN accounts a") && text.includes("JOIN users u")) return [];
  if (text.includes("FROM transactions t WHERE t.id =") && text.includes("FOR UPDATE")) {
    return [{ id: "transaction-two", user_id: "customer.two", account_id: "account-two", name: "Original credit", amount_cents: 1000, transaction_date: "2026-12-15", description: "Before correction", status: "Posted" }];
  }
  if (text.includes("SELECT a.account_kind, a.balance_cents")) return [{ account_kind: "deposit", balance_cents: 1000, adjustment_cents: 0 }];
  if (text.includes("UPDATE transactions SET")) return [];
  if (text.includes("INSERT INTO ledger_adjustments")) return [];
  if (text.includes("FROM users u LEFT JOIN LATERAL")) return [];
  if (text.includes("FROM cards ORDER BY created_at DESC")) return [];
  if (text.includes("SELECT 1 FROM users WHERE lower(user_id)")) return [{ exists: true }];
  if (text.includes("SELECT user_id FROM users WHERE lower(user_id)") && text.includes("FOR UPDATE")) return [{ user_id: "customer.two" }];
  if (text.includes("SELECT user_id FROM users WHERE lower(email)")) return [];
  if (text.includes("UPDATE users SET first_name")) return [];
  if (text.includes("SELECT user_id, created_by_staff_id FROM users WHERE lower(user_id)")) return [{ user_id: "customer.two", created_by_staff_id: "admin-two" }];
  if (text.includes("SELECT id FROM staff_members WHERE id =") && text.includes("role = 'limited_admin'")) return [{ id: "admin-one" }];
  if (text.includes("UPDATE users SET created_by_staff_id")) return [];
  if (text.includes('created_at AS "createdAt" FROM staff_members ORDER BY')) return staffRows;
  if (text.includes("SELECT id FROM staff_members WHERE lower(email)") && text.includes("AND id <>")) return [];
  if (text.includes("SELECT id FROM staff_members WHERE lower(email)")) return [];
  if (text.includes("INSERT INTO staff_members")) return [];
  if (text.includes("SELECT id, name, email, role, active FROM staff_members WHERE id =") && text.includes("LIMIT 1")) {
    return [{ id: "admin-two", name: "Other Admin", email: "other@example.com", role: "limited_admin", active: true }];
  }
  if (text.includes("SELECT pg_advisory_xact_lock")) return [];
  if (text.includes("SELECT role, active FROM staff_members WHERE id =") && text.includes("FOR UPDATE")) return [{ role: "limited_admin", active: true }];
  if (text.includes("UPDATE staff_members SET name")) return [];
  if (text.includes("DELETE FROM staff_sessions WHERE staff_id")) return [];
  if (text.includes("INSERT INTO platform_settings")) return [];
  if (text.includes("SELECT id, name, email, role, active FROM staff_members WHERE id =") && text.includes("FOR UPDATE")) {
    return [{ id: "super-one", name: "Super Admin", email: "super@example.com", role: "super_admin", active: true }];
  }
  if (text.includes("SELECT count(*)::int AS count FROM staff_members WHERE role = 'super_admin'")) return [{ count: 0 }];
  if (text.includes("INSERT INTO audit_entries")) return [];
  throw new Error(`Unexpected mocked query: ${text}`);
}

type Sql = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<Array<Record<string, unknown>>>) & {
  begin: (callback: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
  end: () => Promise<void>;
};

const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
  const text = strings.reduce((query, part, index) => `${query}${part}${index < values.length ? ` $${index + 1}` : ""}`, "")
    .replace(/\s+/g, " ")
    .trim();
  queries.push({ text, values });
  return handleQuery(text);
}) as Sql;
sql.begin = async (callback) => callback(sql);
sql.end = async () => {};

mock.module("postgres", { cache: true, defaultExport: () => sql });
const { app } = await import("../server/index.js");
const renderMockError: ErrorRequestHandler = (error, _req, res, _next) => {
  res.status(500).json({ error: error.message });
};
app.use(renderMockError);

const scopePredicate = /(?:WHERE|AND)\s+(?:[a-z]+\.)?created_by_staff_id\s*=/i;
function assertGlobalQueries() {
  const dataQueries = queries.filter(({ text }) => !text.includes("FROM staff_sessions sess JOIN staff_members"));
  assert.ok(dataQueries.length > 0, "The route should query the database");
  for (const { text } of dataQueries) assert.doesNotMatch(text, scopePredicate, text);
}

test("limited Admins receive full super-admin API access without weakening other roles", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    mock.restoreAll();
    rmSync(isolatedTempDirectory, { recursive: true, force: true });
    if (previousEnvironment.databaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousEnvironment.databaseUrl;
    if (previousEnvironment.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousEnvironment.vercel;
    if (previousEnvironment.tempDirectory === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousEnvironment.tempDirectory;
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = { cookie: `${store.STAFF_COOKIE}=mock-staff-token`, "content-type": "application/json" };
  const request = (path: string, init: RequestInit = {}) => fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
  const expectJson = async (response: Response, status: number) => {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
  };

  await t.test("global read routes do not apply an owner predicate to a limited Admin", async () => {
    currentRole = "limited_admin";
    for (const path of [
      "/api/staff/users",
      "/api/staff/disputes",
      "/api/staff/overview",
      "/api/staff/transactions",
      "/api/staff/messages/inbox",
      "/api/staff/cards",
    ]) {
      queries.length = 0;
      const response = await request(path);
      const body = await expectJson(response, 200) as { users?: Array<{ userId: string }> };
      assertGlobalQueries();
      if (path === "/api/staff/users") {
        assert.deepEqual(body.users?.map(({ userId }) => userId), ["customer.one", "customer.two"]);
      }
    }
  });

  await t.test("a limited Admin can edit a customer owned by another Admin", async () => {
    currentRole = "limited_admin";
    queries.length = 0;
    const response = await request("/api/staff/users/customer.two/profile", {
      method: "PATCH",
      body: JSON.stringify({ first: "Casey Updated", last: "Park", email: "casey@example.com" }),
    });
    assert.deepEqual(await expectJson(response, 200), { ok: true });
    assertGlobalQueries();
    assert.ok(queries.some(({ text }) => text.includes("UPDATE users SET first_name")));
  });

  await t.test("a limited Admin can reassign any customer owner", async () => {
    currentRole = "limited_admin";
    queries.length = 0;
    const response = await request("/api/staff/users/customer.two/owner", {
      method: "PATCH",
      body: JSON.stringify({ ownerStaffId: "admin-one" }),
    });
    assert.deepEqual(await expectJson(response, 200), { ok: true, ownerStaffId: "admin-one" });
    assertGlobalQueries();
    assert.ok(queries.some(({ text }) => text.includes("UPDATE users SET created_by_staff_id")));
  });

  await t.test("a limited Admin can list, create, and update staff accounts", async () => {
    currentRole = "limited_admin";
    queries.length = 0;
    const listResponse = await request("/api/staff/members");
    const list = await expectJson(listResponse, 200) as { staff: unknown[] };
    assert.equal(list.staff.length, 3);

    const createResponse = await request("/api/staff/members", {
      method: "POST",
      body: JSON.stringify({ name: "New Admin", email: "new.admin@example.com", role: "limited_admin", password: "New-Admin-Password-42" }),
    });
    const created = await expectJson(createResponse, 201) as { role: string };
    assert.equal(created.role, "limited_admin");

    const updateResponse = await request("/api/staff/members/admin-two", {
      method: "PATCH",
      body: JSON.stringify({ name: "Other Admin", email: "other@example.com", role: "super_admin", active: true }),
    });
    const updated = await expectJson(updateResponse, 200) as { role: string; name: string; email: string };
    assert.equal(updated.role, "super_admin");
    assert.equal(updated.name, "Other Admin");
    assert.equal(updated.email, "other@example.com");
    assert.ok(queries.some(({ text }) => text.includes("INSERT INTO staff_members")));
    assert.ok(queries.some(({ text }) => text.includes("UPDATE staff_members SET name")));
  });

  await t.test("limited and Full Administrators share overdraft correction rules", async () => {
    for (const role of ["limited_admin", "super_admin"]) {
      currentRole = role;
      queries.length = 0;
      const response = await request("/api/staff/transactions/transaction-two", {
        method: "PATCH",
        body: JSON.stringify({ name: "Corrected debit", amountCents: -50000, description: "After correction", date: "2026-12-16" }),
      });
      assert.deepEqual(await expectJson(response, 200), { ok: true, balanceCents: -50000 });
      assertGlobalQueries();
      const adjustment = queries.find(({ text }) => text.includes("INSERT INTO ledger_adjustments"));
      assert.ok(adjustment, "The correction should post its balance delta");
      assert.ok(adjustment.values.includes(-51000), "The signed correction delta should be posted once");
    }
  });

  await t.test("a limited Admin can update global support contacts", async () => {
    currentRole = "limited_admin";
    queries.length = 0;
    const response = await request("/api/staff/settings/support", {
      method: "PUT",
      body: JSON.stringify({ email: "help@example.com", phone: "+1 800 555 0199" }),
    });
    assert.deepEqual(await expectJson(response, 200), { ok: true, email: "help@example.com", phone: "+1 800 555 0199" });
    assert.equal(queries.filter(({ text }) => text.includes("INSERT INTO platform_settings")).length, 2);
  });

  await t.test("the last-active-super-admin safeguard still applies to a limited Admin", async () => {
    currentRole = "limited_admin";
    queries.length = 0;
    const response = await request("/api/staff/members/super-one", { method: "DELETE" });
    assert.deepEqual(await expectJson(response, 409), { error: "At least one active Full Administrator must remain." });
    assert.equal(queries.some(({ text }) => text.includes("DELETE FROM staff_members WHERE id")), false);
  });

  await t.test("Compliance and Teller roles remain forbidden from administrative routes", async () => {
    for (const role of ["compliance", "teller"]) {
      currentRole = role;
      for (const [path, method, body] of [
        ["/api/staff/users", "GET", undefined],
        ["/api/staff/members", "GET", undefined],
        ["/api/staff/settings/support", "PUT", { email: "help@example.com", phone: "" }],
        ["/api/staff/users/customer.two/owner", "PATCH", { ownerStaffId: "admin-one" }],
        ["/api/staff/users/customer.two/profile", "PATCH", { first: "Casey", last: "Park", email: "casey@example.com" }],
        ["/api/staff/transactions/transaction-two", "PATCH", { name: "Corrected debit", amountCents: -50000, description: "After correction", date: "2026-12-16" }],
      ] as const) {
        const response = await request(path, { method, body: body ? JSON.stringify(body) : undefined });
        assert.deepEqual(await expectJson(response, 403), { error: "This action requires Full Administrator or Admin access." });
      }
    }
  });
});
