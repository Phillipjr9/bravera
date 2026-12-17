import assert from "node:assert/strict";
import test from "node:test";
import { apiGetCustomerCards, apiSetCustomerCardOn } from "../src/utils/api.js";

test("customer card helpers use only the authenticated customer card routes", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown; credentials: RequestCredentials | undefined }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: String(init?.method || "GET"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
      credentials: init?.credentials,
    });
    const payload = String(input) === "/api/customer/cards"
      ? { cards: [], persistent: true }
      : { ok: true, id: "card-1", on: false, active: false };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await apiGetCustomerCards();
    assert.deepEqual(result, { cards: [], persistent: true });
    await apiSetCustomerCardOn("card / one", false);
    await apiSetCustomerCardOn("card-lost", false, true);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(calls, [
    {
      url: "/api/customer/cards",
      method: "GET",
      body: undefined,
      credentials: "include",
    },
    {
      url: "/api/customer/cards/card%20%2F%20one",
      method: "PATCH",
      body: { on: false },
      credentials: "include",
    },
    {
      url: "/api/customer/cards/card-lost",
      method: "PATCH",
      body: { on: false, reportedLost: true },
      credentials: "include",
    },
  ]);
});
