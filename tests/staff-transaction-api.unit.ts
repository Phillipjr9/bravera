import assert from "node:assert/strict";
import test from "node:test";
import {
  apiGenerateCustomerHistory,
  apiStaffCorrectCustomerTransaction,
  apiStaffRemoveCustomerTransaction,
  apiStaffTransactions,
} from "../src/utils/api.js";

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

test("a history-injected transaction can be loaded and corrected through the collection route", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const injectedRows: Array<{
    id: string;
    name: string;
    amountCents: number;
    date: string;
    description: string | null;
    category: string | null;
    status: string;
    method: string | null;
    accountName: string;
  }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method || "GET");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });

    if (url === "/api/staff/users/customer.one/generate-transactions" && method === "POST") {
      injectedRows.push({
        id: "injected-transaction-1",
        name: "Direct deposit · Northstar Payroll",
        amountCents: 125000,
        date: "2026-11-30",
        description: "Payroll credit",
        category: "Income",
        status: "Posted",
        method: "ACH",
        accountName: "Everyday Checking",
      });
      return new Response(JSON.stringify({ ok: true, eventsGenerated: 1, transactionsAdded: 1, periods: 1, accountsAffected: ["account-checking"] }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url === "/api/staff/users/customer.one/transactions" && method === "GET") {
      return new Response(JSON.stringify({ transactions: injectedRows }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url === "/api/staff/users/customer.one/transactions" && method === "PATCH") {
      const row = injectedRows.find((transaction) => transaction.id === body?.transactionId);
      if (!row) return new Response(JSON.stringify({ error: "Transaction not found." }), { status: 404 });
      Object.assign(row, {
        name: body.name,
        amountCents: body.amountCents,
        date: body.date,
        description: body.description,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Unexpected mock request: ${method} ${url}`);
  }) as typeof fetch;

  try {
    const generation = await apiGenerateCustomerHistory("customer.one", {
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      cadence: "monthly",
      perPeriod: 1,
      accountId: "account-checking",
      randomize: false,
    });
    assert.equal(generation.transactionsAdded, 1);

    const { transactions } = await apiStaffTransactions("customer.one");
    assert.equal(transactions[0]?.id, "injected-transaction-1");

    await apiStaffCorrectCustomerTransaction("customer.one", transactions[0].id, {
      name: "Corrected injected payroll",
      amountCents: 130000,
      date: "2026-11-30",
      description: "Corrected injected payroll details",
    });

    assert.deepEqual(injectedRows[0], {
      id: "injected-transaction-1",
      name: "Corrected injected payroll",
      amountCents: 130000,
      date: "2026-11-30",
      description: "Corrected injected payroll details",
      category: "Income",
      status: "Posted",
      method: "ACH",
      accountName: "Everyday Checking",
    });
    assert.deepEqual(calls.map(({ url, method }) => ({ url, method })), [
      { url: "/api/staff/users/customer.one/generate-transactions", method: "POST" },
      { url: "/api/staff/users/customer.one/transactions", method: "GET" },
      { url: "/api/staff/users/customer.one/transactions", method: "PATCH" },
    ]);
    assert.deepEqual(calls[2].body, {
      name: "Corrected injected payroll",
      amountCents: 130000,
      date: "2026-11-30",
      description: "Corrected injected payroll details",
      transactionId: "injected-transaction-1",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
