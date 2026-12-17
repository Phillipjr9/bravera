import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const previousEnvironment = {
  databaseUrl: process.env.DATABASE_URL,
  vercel: process.env.VERCEL,
  tempDirectory: process.env.TMPDIR,
};
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-customer-ledger-test-"));
process.env.DATABASE_URL = "";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const [{ app }, store] = await Promise.all([
  import("../server/index.js"),
  import("../server/store.js"),
]);

test("customer ledger exposes genuine staff injections while hiding simulated rows", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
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
  const session = store.createSession(store.DEFAULT_USER_ID);
  store.setSessionPinVerified(session.token, true);

  const savedLedger = {
    adjustments: { daily: 17.66 },
    transactions: [
      {
        id: "customer-visible-row",
        accountId: "daily",
        name: "Market purchase",
        amount: -12.34,
        date: "2026-12-10",
        description: "Card purchase",
        category: "Shopping",
        status: "Posted" as const,
        method: "Debit Card",
        reference: "BRV-123456",
      },
      {
        id: "staff-injected-row",
        accountId: "daily",
        name: "Account credit",
        amount: 25,
        date: "2026-12-10",
        description: "Account credit posted to the account",
        category: "Account credit",
        status: "Posted" as const,
        method: "Account credit",
        reference: "BRV-STAFF-CREDIT-1",
        metadata: { generator: "staff-history-v1" },
      },
      {
        id: "simulated-metadata-row",
        accountId: "daily",
        name: "Account credit",
        amount: 150,
        date: "2026-12-10",
        description: "Account credit posted to the account",
        category: "Account credit",
        status: "Posted" as const,
        method: "ACH",
        reference: "BRV-SAMPLE-2",
        metadata: { generator: "staff-history-v1", simulated: true },
      },
      {
        id: "simulated-method-row",
        accountId: "daily",
        name: "Direct deposit · Northstar Payroll",
        amount: 1500,
        date: "2026-12-10",
        description: "Payroll credit",
        category: "Income",
        status: "Posted" as const,
        method: "Simulated Activity",
        reference: "BRV-generated-1",
      },
      {
        id: "simulated-reference-row",
        accountId: "daily",
        name: "Local market",
        amount: -8,
        date: "2026-12-09",
        description: "Card purchase",
        category: "Groceries",
        status: "Posted" as const,
        method: "Debit Card",
        reference: "sim-event-2",
      },
    ],
  };
  const savedSnapshot = structuredClone(savedLedger);
  store.setLedger(store.DEFAULT_USER_ID, savedLedger);
  const headers = { cookie: `${store.SESSION_COOKIE}=${session.token}` };

  const ledgerResponse = await fetch(`${baseUrl}/api/ledger`, { headers });
  assert.equal(ledgerResponse.status, 200);
  const ledgerBody = await ledgerResponse.json() as {
    ledger: { adjustments: Record<string, number>; transactions: Array<{ id: string }> };
  };
  assert.deepEqual(ledgerBody.ledger.adjustments, savedSnapshot.adjustments);
  assert.deepEqual(ledgerBody.ledger.transactions.map((transaction) => transaction.id), ["customer-visible-row", "staff-injected-row"]);

  const transactionsResponse = await fetch(`${baseUrl}/api/transactions?accountId=daily`, { headers });
  assert.equal(transactionsResponse.status, 200);
  const transactionsBody = await transactionsResponse.json() as { transactions: Array<{ id: string }> };
  assert.deepEqual(transactionsBody.transactions.map((transaction) => transaction.id), ["customer-visible-row", "staff-injected-row"]);
  assert.deepEqual(store.getLedger(store.DEFAULT_USER_ID), savedSnapshot);

  const operationResponse = await fetch(`${baseUrl}/api/operations`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      kind: "deposit",
      sourceId: "daily",
      amount: 1.25,
      reference: "BRV-CUSTOMER-OPERATION-TEST",
    }),
  });
  assert.equal(operationResponse.status, 200);
  const operationBody = await operationResponse.json() as {
    ledger: { adjustments: Record<string, number>; transactions: Array<{ id: string; name: string }> };
  };
  assert.equal(operationBody.ledger.transactions.length, 3);
  assert.match(operationBody.ledger.transactions[0].id, /^txn-/);
  assert.equal(operationBody.ledger.transactions[0].name, "MOBILE DEPOSIT");
  assert.deepEqual(operationBody.ledger.transactions.slice(1).map((transaction) => transaction.id), ["customer-visible-row", "staff-injected-row"]);
  assert.equal(operationBody.ledger.transactions.some((transaction) => transaction.id.startsWith("simulated-")), false);
  assert.deepEqual(operationBody.ledger.adjustments, { daily: 18.91 });

  const storedAfterOperation = store.getLedger(store.DEFAULT_USER_ID);
  for (const originalTransaction of savedSnapshot.transactions) {
    assert.deepEqual(
      storedAfterOperation.transactions.find((transaction) => transaction.id === originalTransaction.id),
      originalTransaction,
    );
  }
  assert.equal(storedAfterOperation.transactions.length, savedSnapshot.transactions.length + 1);
  assert.equal(storedAfterOperation.adjustments.daily, 18.91);
});
