import assert from "node:assert/strict";
import test from "node:test";
import { applyOperation, debitAvailable, validateOperation } from "../server/ledger.js";
import type { Ledger } from "../server/store.js";

const empty: Ledger = { adjustments: {}, transactions: [] };
const op = (overrides: Partial<Parameters<typeof validateOperation>[0]> = {}) => ({
  kind: "transfer" as const,
  sourceId: "checking",
  destinationId: "savings",
  amount: 100,
  reference: "test-reference-1",
  ...overrides,
});

test("internal transfers require distinct supported accounts and valid cents", () => {
  assert.equal(validateOperation(op()), null);
  assert.match(validateOperation(op({ destinationId: "checking" })) || "", /different accounts/);
  assert.match(validateOperation(op({ destinationId: undefined })) || "", /destination/);
  assert.match(validateOperation(op({ amount: 1.001 })) || "", /cents/);
  assert.match(validateOperation(op({ amount: 50_000.01 })) || "", /capped/);
  assert.match(validateOperation(op({ destinationId: "portfolio" })) || "", /cannot receive/);
});

test("deposit-to-deposit transfer moves the same amount in both ledger directions", () => {
  const next = applyOperation(empty, op());
  assert.equal(next.adjustments.checking, -100);
  assert.equal(next.adjustments.savings, 100);
  assert.equal(next.transactions.length, 2);
  assert.equal(next.transactions[0].amount, -100);
  assert.equal(next.transactions[1].amount, 100);
});

test("internal loan/card payment reduces both source cash and liability", () => {
  const payment = op({ destinationId: "rewards-card" });
  assert.equal(validateOperation(payment), null);
  const next = applyOperation(empty, payment);
  assert.equal(next.adjustments.checking, -100);
  assert.equal(next.adjustments["rewards-card"], -100);
  assert.equal(next.transactions.length, 2);
});

test("external bill pay debits the account and records one payable transaction", () => {
  const payment = op({ kind: "pay", destinationId: undefined, payee: "Electric utility" });
  assert.equal(validateOperation(payment), null);
  const next = applyOperation(empty, payment);
  assert.equal(next.adjustments.checking, -100);
  assert.equal(next.transactions.length, 1);
  assert.equal(next.transactions[0].category, "Bill Pay");
  assert.match(next.transactions[0].description, /Electric utility/);
});

test("credit line draw is bounded by the configured available credit and deposits to checking", () => {
  const advance = op({ sourceId: "business-credit", destinationId: "business", amount: 1_000 });
  assert.equal(validateOperation(advance), null);
  assert.equal(debitAvailable("business-credit", empty), 95_000);
  const next = applyOperation(empty, advance);
  assert.equal(next.adjustments["business-credit"], 1_000);
  assert.equal(next.adjustments.business, 1_000);
  assert.match(validateOperation(op({ sourceId: "rewards-card", destinationId: "checking" })) || "", /cannot fund/);
});

test("mobile deposit enforces a daily total limit on the server-side ledger", () => {
  const deposit = op({ kind: "deposit", destinationId: undefined });
  assert.equal(validateOperation(deposit), null);
  const prior: Ledger = {
    adjustments: {},
    transactions: [{
      id: "prior-deposit", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: new Date().toISOString().slice(0, 10), description: "Sample", method: "Mobile Check Deposit",
    }],
  };
  assert.match(validateOperation({ ...deposit, amount: 501 }, prior) || "", /daily mobile deposit limit/);
});

test("bill pay cannot debit a liability account or target a deposit account", () => {
  assert.match(validateOperation(op({ kind: "pay", sourceId: "rewards-card", destinationId: undefined, payee: "Utility" })) || "", /eligible deposit/);
  assert.match(validateOperation(op({ kind: "pay", destinationId: "savings", payee: undefined })) || "", /only target a loan or credit/);
});
