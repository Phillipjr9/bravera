import assert from "node:assert/strict";
import test from "node:test";
import { selectCustomerHistoryRows, selectDashboardOverviewTransactions } from "../src/utils/transactionOverview.js";

test("full transaction history includes every account while account history stays scoped", () => {
  const rows = [
    { id: "checking-row", accountId: "checking" },
    { id: "savings-row", accountId: "savings" },
    { id: "card-row", accountId: "card" },
  ];

  assert.deepEqual(selectCustomerHistoryRows(rows, "checking", true), rows);
  assert.deepEqual(selectCustomerHistoryRows(rows, "checking", false), [rows[0]]);
});

test("home overview shows newest activity across all customer accounts", () => {
  const rows = [
    { id: "older-checking", accountId: "checking", date: "2026-12-01" },
    { id: "new-savings", accountId: "savings", date: "2026-12-12" },
    { id: "new-checking", accountId: "checking", date: "2026-12-10" },
    { id: "unowned", accountId: "unknown", date: "2026-12-14" },
  ];

  assert.deepEqual(
    selectDashboardOverviewTransactions(rows, ["checking", "savings"]),
    [rows[1], rows[2], rows[0]],
  );
});

test("home overview respects its six-row display limit", () => {
  const rows = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    accountId: "checking",
    date: `2026-12-${String(index + 1).padStart(2, "0")}`,
  }));

  assert.deepEqual(
    selectDashboardOverviewTransactions(rows, ["checking"]).map((row) => row.id),
    ["7", "6", "5", "4", "3", "2"],
  );
});
