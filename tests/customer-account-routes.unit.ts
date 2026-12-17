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
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-customer-account-test-"));
process.env.DATABASE_URL = "";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const [{ app }, store] = await Promise.all([
  import("../server/index.js"),
  import("../server/store.js"),
]);

test("self-service account opening requires an unlocked customer and the shared database", async (t) => {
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
  const accountInput = { name: "Vacation savings", productType: "savings" };

  const signedOutResponse = await fetch(`${baseUrl}/api/customer/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(accountInput),
  });
  assert.equal(signedOutResponse.status, 401);

  const lockedSession = store.createSession(store.DEFAULT_USER_ID);
  const lockedResponse = await fetch(`${baseUrl}/api/customer/accounts`, {
    method: "POST",
    headers: {
      cookie: `${store.SESSION_COOKIE}=${lockedSession.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(accountInput),
  });
  assert.equal(lockedResponse.status, 403);

  const verifiedSession = store.createSession(store.DEFAULT_USER_ID);
  store.setSessionPinVerified(verifiedSession.token, true);
  const verifiedHeaders = {
    cookie: `${store.SESSION_COOKIE}=${verifiedSession.token}`,
    "content-type": "application/json",
  };

  const unsupportedProductResponse = await fetch(`${baseUrl}/api/customer/accounts`, {
    method: "POST",
    headers: verifiedHeaders,
    body: JSON.stringify({ name: "Customer credit card", productType: "credit_card" }),
  });
  assert.equal(unsupportedProductResponse.status, 400);

  const unavailableResponse = await fetch(`${baseUrl}/api/customer/accounts`, {
    method: "POST",
    headers: verifiedHeaders,
    body: JSON.stringify(accountInput),
  });
  assert.equal(unavailableResponse.status, 503);
  const unavailableBody = await unavailableResponse.json() as { error: string };
  assert.match(unavailableBody.error, /shared|available|database|profile/i);
});
