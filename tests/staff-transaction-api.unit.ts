import assert from "node:assert/strict";
import test from "node:test";
import { apiStaffCorrectCustomerTransaction, apiStaffRemoveCustomerTransaction } from "../src/utils/api.js";

test("customer history corrections use the deployed transaction collection route", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: String(init?.method || "GET"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    await apiStaffCorrectCustomerTransaction("customer.one", "txn-imported-1", {
      name: "Corrected imported row",
      amountCents: 74000,
      date: "2026-11-29",
      description: "Corrected details",
    });
    await apiStaffRemoveCustomerTransaction("customer.one", "txn-imported-1");
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(calls, [
    {
      url: "/api/staff/users/customer.one/transactions",
      method: "PATCH",
      body: {
        name: "Corrected imported row",
        amountCents: 74000,
        date: "2026-11-29",
        description: "Corrected details",
        transactionId: "txn-imported-1",
      },
    },
    {
      url: "/api/staff/users/customer.one/transactions",
      method: "DELETE",
      body: { transactionId: "txn-imported-1", confirm: true },
    },
  ]);
});
