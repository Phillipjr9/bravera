import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { mock } from "node:test";
import type { ErrorRequestHandler } from "express";

const previousEnvironment = {
  databaseUrl: process.env.DATABASE_URL,
  vercel: process.env.VERCEL,
  tempDirectory: process.env.TMPDIR,
};
const isolatedTempDirectory = mkdtempSync(join(tmpdir(), "bravera-history-generation-test-"));
process.env.DATABASE_URL = "postgres://mocked-in-test";
process.env.VERCEL = "1";
process.env.TMPDIR = isolatedTempDirectory;

const store = await import("../server/store.js");

type QueryRecord = { text: string; values: unknown[] };
type InsertHelper = { rows: Array<Record<string, unknown>>; columns: readonly string[] };
type JsonParameter = { value: unknown; json: true };
const queries: QueryRecord[] = [];
let currentRole: string | null = "limited_admin";
let currentStaffId = "admin-one";

const accountRows = [
  {
    id: "checking-one",
    name: "Everyday Checking",
    account_kind: "deposit",
    dashboard_type: "checking",
    opened_on: "2025-01-01",
  },
];

async function handleQuery(text: string): Promise<Array<Record<string, unknown>>> {
  if (text.includes("FROM staff_sessions sess JOIN staff_members")) {
    return currentRole ? [{ id: currentStaffId, name: "Test Admin", email: "admin@example.com", role: currentRole, active: true }] : [];
  }
  if (text.includes("SELECT 1 FROM users WHERE lower(user_id)")) return [{ exists: true }];
  if (text.includes("FROM accounts a WHERE a.user_id") && text.includes("FOR UPDATE OF a")) return accountRows;
  if (text.includes("INSERT INTO ledger_adjustments") && text.includes("SELECT id, 0 FROM accounts")) return [];
  if (text.includes("SELECT account_id FROM ledger_adjustments") && text.includes("FOR UPDATE")) {
    return [{ account_id: "checking-one" }];
  }
  if (text.includes("SELECT a.id, a.balance_cents + la.adjustment_cents")) {
    return [{ id: "checking-one", balance_cents: 500000 }];
  }
  if (text.includes("INSERT INTO transactions")) return [];
  if (text.includes("INSERT INTO ledger_adjustments")) return [];
  if (text.includes("INSERT INTO audit_entries")) return [];
  throw new Error(`Unexpected mocked query: ${text}`);
}

type Sql = {
  (strings: TemplateStringsArray | Array<Record<string, unknown>>, ...values: unknown[]): any;
  json: (value: unknown) => JsonParameter;
  begin: (callback: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
  end: () => Promise<void>;
};

const sql = ((strings: TemplateStringsArray | Array<Record<string, unknown>>, ...values: unknown[]) => {
  // postgres.js helper call: tx(rows, columns). Unlike a query, this helper
  // returns its descriptor synchronously rather than a promise.
  if (!("raw" in strings)) {
    return { rows: strings, columns: values[0] } as InsertHelper;
  }

  const queryValues: unknown[] = [];
  let text = "";
  strings.forEach((part, index) => {
    text += part;
    if (index >= values.length) return;
    const value = values[index];
    if (typeof value === "object" && value !== null && "rows" in value && "columns" in value) {
      const helper = value as InsertHelper;
      const tuples = helper.rows.map((row) => {
        const placeholders = helper.columns.map((column) => {
          queryValues.push(row[column]);
          return `$${queryValues.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });
      text += tuples.join(", ");
    } else {
      queryValues.push(value);
      text += ` $${queryValues.length}`;
    }
  });
  text = text.replace(/\s+/g, " ").trim();
  queries.push({ text, values: queryValues });
  return handleQuery(text);
}) as Sql;
sql.json = (value) => ({ value, json: true });
sql.begin = async (callback) => callback(sql);
sql.end = async () => {};

mock.module("postgres", { cache: true, defaultExport: () => sql });
const { app } = await import("../server/index.js");
const renderMockError: ErrorRequestHandler = (error, _req, res, _next) => {
  res.status(500).json({ error: error.message });
};
app.use(renderMockError);
const { default: rootApi } = await import("../api/[...path].js");

const validGeneration = {
  startDate: "2026-12-01",
  endDate: "2026-12-02",
  cadence: "daily",
  perPeriod: 1,
  accountId: "all",
  randomize: false,
};

test("generated history succeeds for every admin through the deployed dispatcher", async (t) => {
  // Match the destination shape emitted by Vercel's routing compiler for the
  // explicit multi-segment API rewrite. The root function restores the original
  // URL and invokes the same real Express app used in production.
  const server = createServer((req, res) => {
    req.url = "/api/[...path]?path=staff/users/customer.one/generate-transactions";
    (req as typeof req & { query: Record<string, unknown> }).query = {
      path: "staff/users/customer.one/generate-transactions",
    };
    rootApi(req as never, res as never);
  });
  server.listen(0, "127.0.0.1");
  t.after(async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    mock.restoreAll();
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
  const endpoint = `http://127.0.0.1:${address.port}/`;
  const request = () => fetch(endpoint, {
    method: "POST",
    headers: { cookie: `${store.STAFF_COOKIE}=mock-staff-token`, "content-type": "application/json" },
    body: JSON.stringify(validGeneration),
  });

  for (const [role, staffId] of [
    ["limited_admin", "admin-one"],
    ["limited_admin", "admin-two"],
    ["super_admin", "super-one"],
  ] as const) {
    await t.test(`${staffId} (${role}) can generate history without an owner-scope restriction`, async () => {
      currentRole = role;
      currentStaffId = staffId;
      queries.length = 0;
      const response = await request();
      const body = await response.json();
      assert.equal(response.status, 201, JSON.stringify(body));
      assert.equal(body.ok, true);
      assert.equal(body.eventsGenerated, 2);
      assert.equal(body.transactionsAdded, 2);
      assert.deepEqual(body.accountsAffected, ["checking-one"]);

      const inserts = queries.filter(({ text }) => text.includes("INSERT INTO transactions"));
      assert.equal(inserts.length, 1, "The two rows should use one batch insert");
      assert.equal(inserts[0].values.filter((value) => typeof value === "object" && value !== null && "json" in value).length, 2);
      for (const value of inserts[0].values) {
        if (typeof value !== "object" || value === null || !("json" in value)) continue;
        const metadata = (value as JsonParameter).value as { simulated: boolean; generator: string; staffId: string };
        assert.equal(metadata.simulated, true);
        assert.equal(metadata.generator, "staff-history-v1");
        assert.equal(metadata.staffId, staffId);
      }
      assert.ok(queries.some(({ text }) => text.includes("INSERT INTO ledger_adjustments") && text.includes("DO UPDATE")));
      assert.equal(queries.filter(({ text }) => text.includes("INSERT INTO audit_entries")).length, 1);
      assert.ok(queries.every(({ text }) => !/created_by_staff_id\s*=/.test(text)));
    });
  }

  await t.test("Compliance and Teller remain forbidden from generated history", async () => {
    for (const role of ["compliance", "teller"]) {
      currentRole = role;
      queries.length = 0;
      const response = await request();
      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), { error: "This action requires Full Administrator or Admin access." });
      assert.equal(queries.some(({ text }) => text.includes("INSERT INTO transactions")), false);
    }
  });
});
