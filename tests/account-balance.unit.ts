import assert from "node:assert/strict";
import test from "node:test";
import { accountBalanceWithAdjustment } from "../src/utils/accountBalance.js";

test("server-backed balances do not add a ledger adjustment twice", () => {
  // /api/accounts already returns the $1,500 total, while /api/ledger separately
  // exposes the $500 adjustment for transaction reconciliation.
  assert.equal(accountBalanceWithAdjustment(1500, 500, true), 1500);
});

test("local preview balances still include their in-memory ledger adjustment", () => {
  assert.equal(accountBalanceWithAdjustment(1000, 500, false), 1500);
});
