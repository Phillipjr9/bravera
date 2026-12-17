import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const previousEnvironment = {
  databaseUrl: process.env.DATABASE_URL,
  nodeEnv: process.env.NODE_ENV,
  vercel: process.env.VERCEL,
  tempDirectory: process.env.TMPDIR,
};
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-production-fallback-test-"));
delete process.env.DATABASE_URL;
process.env.NODE_ENV = "production";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const store = await import("../server/store.js");
const { app } = await import("../server/index.js");

test("production customer data never falls back to a file/demo ledger", async (t) => {
  const userId = "production.customer";
  const created = store.createUser({
    userId,
    password: "bravera2024",
    first: "Production",
    last: "Customer",
    email: "production.customer@example.com",
  });
  if (!("user" in created)) throw new Error("Could not create local test customer");
  const session = store.createSession(userId);
  store.setSessionPinVerified(session.token, true);
  store.setLedger(userId, {
    adjustments: { daily: 99 },
    transactions: [{
      id: "must-not-leak",
      accountId: "daily",
      name: "DELETED FILE HISTORY",
      amount: -25,
      date: "2026-12-01",
      description: "Must not be returned in production",
      status: "Posted",
    }],
  });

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
    if (previousEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment.nodeEnv;
    if (previousEnvironment.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousEnvironment.vercel;
    if (previousEnvironment.tempDirectory === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousEnvironment.tempDirectory;
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = { cookie: `${store.SESSION_COOKIE}=${session.token}` };

  for (const path of ["/api/accounts", "/api/ledger", "/api/transactions"]) {
    const response = await fetch(`${baseUrl}${path}`, { headers });
    assert.equal(response.status, 503, path);
    assert.deepEqual(await response.json(), { error: "Banking data is temporarily unavailable. Please try again." });
  }

  const operationResponse = await fetch(`${baseUrl}/api/operations`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      kind: "transfer",
      sourceId: "daily",
      destinationId: "money-mk",
      amount: 1,
      frequency: "One-time",
      reference: "BRV-production-fallback-test",
    }),
  });
  assert.equal(operationResponse.status, 503);
  assert.equal(store.getLedger(userId).transactions[0]?.id, "must-not-leak");
  assert.deepEqual(store.getLedger(userId).adjustments, { daily: 99 });
});
