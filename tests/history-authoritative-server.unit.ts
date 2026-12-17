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
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-history-authoritative-test-"));
process.env.DATABASE_URL = "postgres://mocked-in-test";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const store = await import("../server/store.js");

let currentUserId = store.DEFAULT_USER_ID;
let accountRows: Array<Record<string, unknown>> = [];
let adjustmentRows: Array<Record<string, unknown>> = [];
let transactionRows: Array<Record<string, unknown>> = [];
let failCustomerDelete = false;
let transactionCommitted = false;
const localDeletionCalls: Array<{ userId: string; committed: boolean }> = [];

async function handleQuery(text: string): Promise<Array<Record<string, unknown>>> {
  if (text.includes("FROM staff_sessions sess JOIN staff_members")) {
    return [{ id: "staff-super-admin", name: "Super Admin", email: "admin@example.com", role: "super_admin", active: true }];
  }
  if (text.includes("FROM sessions s JOIN users u")) {
    return [{
      id: `db-${currentUserId}`,
      user_id: currentUserId,
      email: `${currentUserId}@example.com`,
      password_hash: "unused",
      password_salt: "unused",
      pin_hash: "unused",
      pin_salt: "unused",
      first_name: "Database",
      last_name: "Customer",
      member_since: "2026",
      phone_number: "",
      mailing_address: "",
      is_restricted: false,
      pin_verified: true,
    }];
  }
  if (text.includes("SELECT is_restricted FROM users")) return [{ is_restricted: false }];
  if (text.includes("a.account_kind AS kind")) return accountRows;
  if (text.includes("SELECT a.id, la.adjustment_cents FROM accounts")) return adjustmentRows;
  if (text.includes("FROM transactions t JOIN accounts a")) return transactionRows;
  if (text.includes("SELECT user_id, first_name, last_name FROM users")) {
    return [{ user_id: "deleted.customer", first_name: "Deleted", last_name: "Customer" }];
  }
  if (text.includes("SELECT count(*) AS count FROM accounts")) return [{ count: 1 }];
  if (text.includes("SELECT count(*) AS count FROM transactions")) return [{ count: 1 }];
  if (text.includes("DELETE FROM users WHERE user_id = ANY")) {
    if (failCustomerDelete) throw new Error("Mocked database deletion failure");
    return [];
  }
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
  return handleQuery(text);
}) as Sql;
sql.begin = async (callback) => {
  const result = await callback(sql);
  transactionCommitted = true;
  return result;
};
sql.end = async () => {};

mock.module("postgres", { cache: true, defaultExport: () => sql });
mock.module("../server/store.js", {
  cache: true,
  namedExports: {
    ...store,
    deleteUser(userId: string) {
      localDeletionCalls.push({ userId, committed: transactionCommitted });
      return store.deleteUser(userId);
    },
  },
});

const { app } = await import("../server/index.js");
const renderMockError: ErrorRequestHandler = (error, _req, res, _next) => {
  res.status(500).json({ error: error.message });
};
app.use(renderMockError);

test("authoritative history reads and customer deletion cannot resurrect local data", async (t) => {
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
  const customerHeaders = { cookie: `${store.SESSION_COOKIE}=mock-customer-token` };

  await t.test("empty Postgres results do not fall back to demo accounts or a stale file ledger", async () => {
    currentUserId = store.DEFAULT_USER_ID;
    accountRows = [];
    adjustmentRows = [];
    transactionRows = [];
    store.setLedger(store.DEFAULT_USER_ID, {
      adjustments: { daily: 99 },
      transactions: [{
        id: "stale-file-transaction",
        accountId: "daily",
        name: "DELETED FILE HISTORY",
        amount: -25,
        date: "2026-12-01",
        description: "Must not be returned",
        status: "Posted",
      }],
    });

    const accountsResponse = await fetch(`${baseUrl}/api/accounts`, { headers: customerHeaders });
    assert.equal(accountsResponse.status, 200);
    assert.deepEqual(await accountsResponse.json(), { accounts: [] });

    const ledgerResponse = await fetch(`${baseUrl}/api/ledger`, { headers: customerHeaders });
    assert.equal(ledgerResponse.status, 200);
    assert.deepEqual(await ledgerResponse.json(), { ledger: { adjustments: {}, transactions: [] } });

    const transactionsResponse = await fetch(`${baseUrl}/api/transactions`, { headers: customerHeaders });
    assert.equal(transactionsResponse.status, 200);
    assert.deepEqual(await transactionsResponse.json(), { transactions: [] });
  });

  await t.test("nonempty reads return database rows and metadata only", async () => {
    accountRows = [{
      id: "db-account",
      name: "Database account",
      kind: "deposit",
      type: "checking",
      number: "1234",
      account_number_ciphertext: null,
      account_number_iv: null,
      account_number_auth_tag: null,
      balance_cents: 1000,
      can_spend: true,
      is_locked: false,
      adjustment_cents: 0,
    }];
    adjustmentRows = [{ id: "db-account", adjustment_cents: 0 }];
    transactionRows = [{
      id: "db-transaction",
      account_id: "db-account",
      name: "Database transaction",
      amount_cents: -1234,
      transaction_date: "2026-12-17",
      description: "Authoritative row",
      category: "Other",
      status: "Posted",
      method: "Debit Card",
      reference: "DB-TRANSACTION-1",
      metadata: { source: "postgres" },
    }];

    const ledgerResponse = await fetch(`${baseUrl}/api/ledger`, { headers: customerHeaders });
    assert.equal(ledgerResponse.status, 200);
    const ledgerBody = await ledgerResponse.json() as { ledger: { transactions: Array<Record<string, unknown>> } };
    assert.deepEqual(ledgerBody.ledger.transactions.map((row) => row.id), ["db-transaction"]);
    assert.deepEqual(ledgerBody.ledger.transactions[0].metadata, { source: "postgres" });
    assert.equal(ledgerBody.ledger.transactions.some((row) => row.id === "stale-file-transaction"), false);
  });

  await t.test("local customer cleanup runs only after a successful deletion commit", async () => {
    const userId = "deleted.customer";
    const created = store.createUser({
      userId,
      password: "bravera2024",
      first: "Deleted",
      last: "Customer",
      email: "deleted.customer@example.com",
    });
    if (!("user" in created)) throw new Error("Could not create local test customer");
    const localSession = store.createSession(userId);
    store.setLedger(userId, {
      adjustments: { daily: 50 },
      transactions: [{ id: "local-stale", accountId: "daily", name: "Local stale", amount: 50, date: "2026-12-01", description: "Stale" }],
    });
    store.addCustomerMessage(userId, "Local stale message");
    const staffHeaders = {
      cookie: `${store.STAFF_COOKIE}=mock-staff-token`,
      "content-type": "application/json",
    };
    const request = () => fetch(`${baseUrl}/api/staff/users/bulk-access`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({ userIds: [userId], action: "delete" }),
    });

    transactionCommitted = false;
    failCustomerDelete = true;
    const failedResponse = await request();
    assert.equal(failedResponse.status, 500);
    assert.equal(localDeletionCalls.length, 0);
    assert.ok(store.findUserByLogin(userId));
    assert.ok(store.userFromToken(localSession.token));
    assert.equal(store.getLedger(userId).transactions.length, 1);
    assert.equal(store.listCustomerMessages(userId).length, 1);

    transactionCommitted = false;
    failCustomerDelete = false;
    const deletedResponse = await request();
    assert.equal(deletedResponse.status, 200);
    assert.deepEqual(await deletedResponse.json(), { ok: true, count: 1, isRestricted: false, deleted: true });
    assert.deepEqual(localDeletionCalls, [{ userId, committed: true }]);
    assert.equal(store.findUserByLogin(userId), undefined);
    assert.equal(store.userFromToken(localSession.token), null);
    assert.deepEqual(store.getLedger(userId), { adjustments: {}, transactions: [] });
    assert.deepEqual(store.listCustomerMessages(userId), []);
  });

  await t.test("orphaned local mirrors are removed even when the user row is already absent", () => {
    const userId = "orphan.customer";
    const legacyCasedId = "Orphan.Customer";
    assert.equal(store.findUserByLogin(userId), undefined);
    store.setLedger(legacyCasedId, {
      adjustments: { daily: 25 },
      transactions: [{ id: "orphaned-stale", accountId: "daily", name: "Orphaned stale", amount: 25, date: "2026-12-01", description: "Stale" }],
    });
    store.addCustomerMessage(legacyCasedId, "Orphaned stale message");
    const orphanedSession = store.createSession(legacyCasedId);

    assert.equal(store.deleteUser(userId), true);
    assert.equal(store.sessionFromToken(orphanedSession.token), null);
    assert.deepEqual(store.getLedger(legacyCasedId), { adjustments: {}, transactions: [] });
    assert.deepEqual(store.listCustomerMessages(legacyCasedId), []);
  });
});
