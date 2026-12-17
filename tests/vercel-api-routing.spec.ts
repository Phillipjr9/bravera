import { test, expect } from "@playwright/test";
import { normalizeApiUrl, normalizeNamespaceApiUrl } from "../server/normalizePath";

test("root Vercel catch-all retains complete API paths", () => {
  expect(normalizeApiUrl({ url: "/", query: { path: ["staff", "users", "customer.one"] } }))
    .toBe("/api/staff/users/customer.one");
  expect(normalizeApiUrl({ url: "/api/staff/users/customer.one" }))
    .toBe("/api/staff/users/customer.one");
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
    url: "/",
    query: { path: ["staff", "users", "customer.one", "accounts"] },
  }, "staff")).toBe("/api/staff/users/customer.one/accounts");
});
