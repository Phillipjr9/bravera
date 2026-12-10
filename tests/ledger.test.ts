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

test("mobile deposit enforces the rolling 24-hour total on the server-side ledger", () => {
  const deposit = op({ kind: "deposit", destinationId: undefined });
  assert.equal(validateOperation(deposit), null);
  const prior: Ledger = {
    adjustments: {},
    transactions: [{
      id: "prior-deposit", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: new Date().toISOString().slice(0, 10), description: "Sample", method: "Mobile Check Deposit",
    }],
  };
  assert.match(validateOperation({ ...deposit, amount: 501 }, prior) || "", /rolling 24-hour mobile deposit limit/);

  const fixedNow = Date.parse("2026-12-10T00:15:00.000Z");
  const crossedMidnightDeposit: Ledger = {
    adjustments: {},
    transactions: [{
      id: "crossed-midnight", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: "2026-12-09", createdAt: "2026-12-09T23:30:00.000Z",
      description: "Simulated check", method: "Mobile Check Deposit (simulated)",
    }],
  };
  assert.match(validateOperation({ ...deposit, amount: 501 }, crossedMidnightDeposit, fixedNow) || "", /rolling 24-hour mobile deposit limit/);

  const now = Date.now();
  const recentDeposit: Ledger = {
    adjustments: {},
    transactions: [{
      id: "recent-deposit", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: new Date(now - 2 * 60 * 60 * 1000).toISOString().slice(0, 10),
      createdAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      description: "Simulated check", method: "Mobile Check Deposit (simulated)",
    }],
  };
  assert.match(validateOperation({ ...deposit, amount: 501 }, recentDeposit) || "", /rolling 24-hour mobile deposit limit/);

  const legacyRecentDeposit: Ledger = {
    adjustments: {},
    transactions: [{
      id: "legacy-date-only", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: new Date(now - 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      description: "Legacy simulated check", method: "Mobile Check Deposit",
    }],
  };
  assert.match(validateOperation({ ...deposit, amount: 501 }, legacyRecentDeposit) || "", /rolling 24-hour mobile deposit limit/);

  const expiredDeposit: Ledger = {
    adjustments: {},
    transactions: [{
      id: "expired-deposit", accountId: "checking", name: "MOBILE DEPOSIT", amount: 4_500,
      date: new Date(now - 24 * 60 * 60 * 1000 - 1_000).toISOString().slice(0, 10),
      createdAt: new Date(now - 24 * 60 * 60 * 1000 - 1_000).toISOString(),
      description: "Older simulated check", method: "Mobile Check Deposit (simulated)",
    }],
  };
  assert.equal(validateOperation({ ...deposit, amount: 5_000 }, expiredDeposit), null);

  const cancelledDeposit: Ledger = {
    ...recentDeposit,
    transactions: [{ ...recentDeposit.transactions[0], status: "Cancelled" }],
  };
  assert.equal(validateOperation({ ...deposit, amount: 5_000 }, cancelledDeposit), null);
});

test("bill pay cannot debit a liability account or target a deposit account", () => {
  assert.match(validateOperation(op({ kind: "pay", sourceId: "rewards-card", destinationId: undefined, payee: "Utility" })) || "", /eligible deposit/);
  assert.match(validateOperation(op({ kind: "pay", destinationId: "savings", payee: undefined })) || "", /only target a loan or credit/);
});

test("simulated Zelle send is recorded as pending and remains cancellable", () => {
  const zelle = op({
    kind: "pay", destinationId: undefined, payee: "Taylor Example", rail: "zelle",
    pending: true, zelleRecipient: "taylor@example.test", reference: "zelle-test-1",
  });
  assert.equal(validateOperation(zelle), null);
  const next = applyOperation(empty, zelle);
  assert.equal(next.adjustments.checking, -100);
  assert.equal(next.transactions[0].category, "Zelle®");
  assert.equal(next.transactions[0].status, "Pending");
  assert.equal(next.transactions[0].cancellableZelle, true);
  assert.equal(next.transactions[0].zelleRecipient, "taylor@example.test");
  assert.match(validateOperation({ ...zelle, pending: true, rail: "wire" }) || "", /Only a Zelle/);
});

test("simulated wire debits amount plus fee through the server ledger", () => {
  const wire = op({
    kind: "pay", destinationId: undefined, payee: "WIRE OUT — SAMPLE BENEFICIARY",
    rail: "wire", amount: 125,
  });
  assert.equal(validateOperation(wire), null);
  const next = applyOperation(empty, wire);
  assert.equal(next.adjustments.checking, -125);
  assert.equal(next.transactions[0].category, "Wire");
  assert.equal(next.transactions[0].method, "Fedwire (simulated)");
});

test("server enforces the aggregate daily wire limit", () => {
  const wire = op({
    kind: "pay", destinationId: undefined, payee: "WIRE OUT — SAMPLE BENEFICIARY",
    rail: "wire", amount: 1_001,
  });
  const today = new Date().toISOString().slice(0, 10);
  const prior: Ledger = {
    adjustments: {},
    transactions: [{
      id: "prior-wire", accountId: "checking", name: "WIRE OUT", amount: -99_000,
      date: today, description: "Sample wire", category: "Wire",
    }],
  };
  assert.match(validateOperation(wire, prior) || "", /daily wire limit/);
});

test("simulated incoming Zelle is posted as a Zelle credit", () => {
  const incoming = op({
    kind: "deposit", destinationId: undefined, payee: "Taylor Example", rail: "zelle",
    zelleRecipient: "taylor@example.test", amount: 75, reference: "zelle-test-in-1",
  });
  assert.equal(validateOperation(incoming), null);
  const next = applyOperation(empty, incoming);
  assert.equal(next.adjustments.checking, 75);
  assert.equal(next.transactions[0].category, "Zelle®");
  assert.equal(next.transactions[0].method, "Zelle® P2P (simulated)");
});
