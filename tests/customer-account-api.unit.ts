import assert from "node:assert/strict";
import test from "node:test";
import { apiCreateOwnAccount } from "../src/utils/api.js";

test("customer account creation posts only the requested product and name to the owner-scoped route", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: String(init?.method || "GET"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    return new Response(JSON.stringify({ account: { id: "acct-1", name: "Vacation savings" } }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await apiCreateOwnAccount({ name: "Vacation savings", productType: "savings" });
    assert.equal(result.account.id, "acct-1");
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(calls, [{
    url: "/api/customer/accounts",
    method: "POST",
    body: { name: "Vacation savings", productType: "savings" },
  }]);
});
