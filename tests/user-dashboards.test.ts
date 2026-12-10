import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCOUNTS,
  ACCOUNT_GROUPS,
  DASHBOARD_TYPES,
  recentAccountTransactions,
  type Transaction,
} from "../src/data/mobileBanking.js";

const accountIds = new Set(ACCOUNTS.map((account) => account.id));

test("every customer dashboard has at least one valid account", () => {
  for (const dashboard of DASHBOARD_TYPES) {
    const ids = ACCOUNT_GROUPS[dashboard];
    assert.ok(ids.length > 0, `${dashboard} dashboard must not be empty`);
    for (const id of ids) assert.ok(accountIds.has(id), `${dashboard} references unknown account ${id}`);
  }
});

test("dashboard recent activity is limited to the selected account and ordered newest-first", () => {
  const transaction = (id: string, accountId: string, date: string): Transaction => ({
    id,
    accountId,
    name: id,
    amount: -1,
    date,
    description: id,
  });
  const transactions = [
    transaction("old", "checking", "2025-01-01"),
    transaction("other-account", "savings", "2026-12-10"),
    transaction("new", "checking", "2026-12-10"),
    transaction("middle", "checking", "2026-01-01"),
  ];

  assert.deepEqual(
    recentAccountTransactions(transactions, "checking", 2).map(({ id }) => id),
    ["new", "middle"],
  );
  assert.deepEqual(recentAccountTransactions(transactions, "missing"), []);
});
