import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import rootApi from "../api/[...path].js";
import customerApi from "../api/customer/[...path].js";
import customerTransactionsApi from "../api/staff/users/[userId]/transactions.js";
import staffApi from "../api/staff/[...path].js";
import staffAccountApi from "../api/staff/users/[userId]/accounts.js";
import staffFundingApi from "../api/staff/users/[userId]/fund.js";
import staffCustomerActionApi from "../api/staff/users/[userId]/[...action].js";
import staffAccountItemApi from "../api/staff/users/[userId]/accounts/[accountId].js";
import staffCustomerMessagesApi from "../api/staff/users/[userId]/messages.js";
import { normalizeApiUrl, normalizeNamespaceApiUrl } from "../server/normalizePath.js";

function countApiFunctions(directory: string): number {
  return readdirSync(directory, { withFileTypes: true }).reduce((count, entry) => {
    const path = join(directory, entry.name);
    return count + (entry.isDirectory() ? countApiFunctions(path) : entry.isFile() && entry.name.endsWith(".ts") ? 1 : 0);
  }, 0);
}

test("Vercel API functions stay within the Hobby plan's 12-function cap", () => {
  expect(countApiFunctions(join(process.cwd(), "api"))).toBeLessThanOrEqual(12);
});

test("root Vercel catch-all retains complete API paths", () => {
  expect(normalizeApiUrl({ url: "/", query: { path: ["staff", "users", "customer.one"] } }))
    .toBe("/api/staff/users/customer.one");
  expect(normalizeApiUrl({ url: "/api/staff/users/customer.one" }))
    .toBe("/api/staff/users/customer.one");
  expect(normalizeApiUrl({
    url: "/api/[...path]?path=staff/users/customer.one/generate-transactions",
    query: { path: "staff/users/customer.one/generate-transactions" },
  })).toBe("/api/staff/users/customer.one/generate-transactions");
  expect(normalizeApiUrl({
    url: "/api/[...path]?...path=staff/users/customer.one/generate-transactions",
    query: { "...path": ["staff", "users", "customer.one", "generate-transactions"] },
  })).toBe("/api/staff/users/customer.one/generate-transactions");
});

test("Vercel explicitly routes multi-segment API paths to the root dispatcher", () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as {
    rewrites: Array<{ source: string; destination: string }>;
  };
  expect(config.rewrites[0]).toEqual({
    source: "/api/:path*",
    destination: "/api/[...path]",
  });
  expect(config.rewrites.at(-1)?.destination).toBe("/index.html");
});

test("the root Vercel rewrite target dispatches nested generated-history paths", async () => {
  const server = createServer((req, res) => {
    // This is the destination shape emitted by Vercel's routing compiler for
    // the explicit /api/:path* rewrite, including its captured path parameter.
    req.url = "/api/[...path]?path=staff/users/customer.one/generate-transactions";
    (req as typeof req & { query: Record<string, string> }).query = {
      path: "staff/users/customer.one/generate-transactions",
    };
    rootApi(req as never, res as never);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("staff namespace catch-all restores the prefix when Vercel gives only the route tail", () => {
  expect(normalizeNamespaceApiUrl({
    url: "/users/customer.one/accounts",
    query: { path: ["users", "customer.one", "accounts"] },
  }, "staff")).toBe("/api/staff/users/customer.one/accounts");

  expect(normalizeNamespaceApiUrl({
    url: "/api/staff",
    query: { path: ["users", "customer.one", "fund"], amount: "10" },
  }, "staff")).toBe("/api/staff/users/customer.one/fund");
});

test("staff namespace catch-all accepts a full API path without duplicating its prefix", () => {
  expect(normalizeNamespaceApiUrl({
    url: "/api/staff/users/customer.one/transactions?limit=50",
    query: { path: ["users", "customer.one", "transactions"], limit: "50" },
  }, "staff")).toBe("/api/staff/users/customer.one/transactions?limit=50");

  expect(normalizeNamespaceApiUrl({
    url: "/api/staff/users/customer.one/transactions/txn-123",
    query: { path: ["users", "customer.one", "transactions", "txn-123"] },
  }, "staff")).toBe("/api/staff/users/customer.one/transactions/txn-123");

  expect(normalizeNamespaceApiUrl({
    url: "/",
    query: { path: ["staff", "users", "customer.one", "accounts"] },
  }, "staff")).toBe("/api/staff/users/customer.one/accounts");
});

test("customer namespace catch-all preserves the customer support message route", () => {
  expect(normalizeNamespaceApiUrl({
    url: "/messages",
    query: { path: ["messages"] },
  }, "customer")).toBe("/api/customer/messages");

  expect(normalizeNamespaceApiUrl({
    url: "/api/customer/messages?limit=25",
    query: { path: ["messages"], limit: "25" },
  }, "customer")).toBe("/api/customer/messages?limit=25");
});

test("the customer Vercel catch-all reaches the card-reissue API instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/cards/card-123/reissue";
    customerApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, { method: "POST" });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the customer Vercel catch-all reaches the support API instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/messages";
    customerApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the explicit Vercel messages function dispatches the selected customer conversation", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/messages";
    staffCustomerMessagesApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the staff catch-all still routes customer PIN updates after consolidating functions", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/pin";
    staffApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "1234" }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the staff collection route reaches customer-scoped transaction correction instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/transactions";
    staffApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactionId: "txn-123", name: "Corrected imported row", amountCents: 74000, date: "2026-11-29", description: "Corrected details" }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the staff collection route reaches customer-scoped transaction removal instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/transactions";
    staffApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactionId: "txn-123", confirm: true }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the explicit customer transaction function dispatches correction and removal instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/transactions";
    customerTransactionsApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    for (const request of [
      {
        method: "PATCH",
        body: { transactionId: "txn-123", name: "Corrected imported row", amountCents: 74000, date: "2026-11-29", description: "Corrected details" },
      },
      { method: "DELETE", body: { transactionId: "txn-123", confirm: true } },
    ]) {
      const response = await fetch(`http://127.0.0.1:${address.port}/`, {
        method: request.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the staff catch-all reaches the generic transaction-correction route instead of returning 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/transactions/txn-imported-1";
    staffApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Corrected imported row", amountCents: 74000, date: "2026-11-29", description: "Corrected details" }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("explicit staff account and funding functions dispatch to their Express routes", async () => {
  const cases = [
    { handler: staffAccountApi, url: "/users/customer.one/accounts", method: "GET" },
    { handler: staffAccountApi, url: "/users/customer.one/accounts", method: "POST" },
    { handler: staffFundingApi, url: "/users/customer.one/fund", method: "POST" },
  ];

  for (const request of cases) {
    const server = createServer((req, res) => {
      req.url = request.url;
      request.handler(req as never, res as never);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/`, {
        method: request.method,
        headers: { "Content-Type": "application/json" },
        body: request.method === "POST" ? JSON.stringify({}) : undefined,
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
});

test("explicit account-item Vercel function dispatches edits and deletes instead of returning a route 404", async () => {
  for (const method of ["PATCH", "DELETE"]) {
    const server = createServer((req, res) => {
      req.url = "/users/customer.one/accounts/account-123";
      staffAccountItemApi(req as never, res as never);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Checking", reason: "test correction", balanceCents: 100 }),
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
});

test("staff catch-all dispatches account edits and deletes rather than returning a route 404", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/accounts/account-123";
    staffApi(req as never, res as never);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    for (const method of ["PATCH", "DELETE"]) {
      const response = await fetch(`http://127.0.0.1:${address.port}/`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Checking", reason: "test correction", balanceCents: 100 }),
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the customer-scoped staff catch-all dispatches generated-history actions", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/marleyxiera16/generate-transactions";
    staffCustomerActionApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("the staff catch-all routes history generation without a dedicated function", async () => {
  const server = createServer((req, res) => {
    req.url = "/users/customer.one/generate-transactions";
    staffApi(req as never, res as never);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API server did not bind to a port.");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in to the staff console first." });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
