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
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-customer-card-test-"));
process.env.DATABASE_URL = "";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const [{ app }, store] = await Promise.all([
  import("../server/index.js"),
  import("../server/store.js"),
]);

test("customer card routes require an unlocked customer and never share the demo customer's cards", async (t) => {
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

  const signedOutResponse = await fetch(`${baseUrl}/api/customer/cards`);
  assert.equal(signedOutResponse.status, 401);
  const signedOutPatchResponse = await fetch(`${baseUrl}/api/customer/cards/debit-daily`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ on: false }),
  });
  assert.equal(signedOutPatchResponse.status, 401);

  const lockedSession = store.createSession(store.DEFAULT_USER_ID);
  const lockedHeaders = { cookie: `${store.SESSION_COOKIE}=${lockedSession.token}` };
  const lockedResponse = await fetch(`${baseUrl}/api/customer/cards`, { headers: lockedHeaders });
  assert.equal(lockedResponse.status, 403);
  const lockedPatchResponse = await fetch(`${baseUrl}/api/customer/cards/debit-daily`, {
    method: "PATCH",
    headers: { ...lockedHeaders, "content-type": "application/json" },
    body: JSON.stringify({ on: false }),
  });
  assert.equal(lockedPatchResponse.status, 403);

  const verifiedSession = store.createSession(store.DEFAULT_USER_ID);
  store.setSessionPinVerified(verifiedSession.token, true);
  const verifiedHeaders = { cookie: `${store.SESSION_COOKIE}=${verifiedSession.token}` };
  const demoResponse = await fetch(`${baseUrl}/api/customer/cards`, { headers: verifiedHeaders });
  assert.equal(demoResponse.status, 200);
  const demoBody = await demoResponse.json() as {
    cards: Array<{ id: string; accountName: string; last4: string; active: boolean }>;
    persistent: boolean;
  };
  assert.equal(demoBody.persistent, false);
  assert.deepEqual(demoBody.cards.map(({ id, accountName, last4, active }) => ({ id, accountName, last4, active })), [
    { id: "debit-daily", accountName: "Daily", last4: "5944", active: true },
  ]);

  const created = store.createUser({
    userId: "card-test-customer",
    password: "StrongPass123!",
    first: "Card",
    last: "Customer",
    email: "card-customer@example.com",
  });
  assert.ok(created.user);
  const otherCustomerSession = store.createSession("card-test-customer");
  store.setSessionPinVerified(otherCustomerSession.token, true);
  const otherCustomerResponse = await fetch(`${baseUrl}/api/customer/cards`, {
    headers: { cookie: `${store.SESSION_COOKIE}=${otherCustomerSession.token}` },
  });
  assert.equal(otherCustomerResponse.status, 200);
  assert.deepEqual(await otherCustomerResponse.json(), { cards: [], persistent: false });

  const invalidPatchResponse = await fetch(`${baseUrl}/api/customer/cards/debit-daily`, {
    method: "PATCH",
    headers: { ...verifiedHeaders, "content-type": "application/json" },
    body: JSON.stringify({ on: "false" }),
  });
  assert.equal(invalidPatchResponse.status, 400);

  const unavailablePatchResponse = await fetch(`${baseUrl}/api/customer/cards/debit-daily`, {
    method: "PATCH",
    headers: { ...verifiedHeaders, "content-type": "application/json" },
    body: JSON.stringify({ on: false }),
  });
  assert.equal(unavailablePatchResponse.status, 503);
});
