import assert from "node:assert/strict";
import test from "node:test";
import {
  correctionBalanceDelta,
  isDisputeRefundEligible,
  removalBalanceReversal,
  transactionCorrectionAuditDetail,
  wouldOverdrawDeposit,
} from "../server/staffTransactionBalance.js";

test("editing posted history reconciles only the signed amount difference", () => {
  assert.equal(correctionBalanceDelta("Posted", 2500, 3050), 550);
  assert.equal(correctionBalanceDelta("Posted", 2500, -500), -3000);
  assert.equal(correctionBalanceDelta("Pending", 2500, 3050), 0);
  assert.equal(correctionBalanceDelta("Cancelled", 2500, 3050), 0);
});

test("transaction correction audit detail records before-and-after fields for imported rows", () => {
  assert.deepEqual(transactionCorrectionAuditDetail(
    "imported-transaction-1",
    "account-checking",
    "Posted",
    { name: "Imported payroll credit", amountCents: 2500, date: "2026-11-30", description: "Original uploaded memo" },
    { name: "Corrected payroll credit", amountCents: 3000, date: "2026-11-29", description: "Corrected memo" },
    500,
  ), {
    transactionId: "imported-transaction-1",
    accountId: "account-checking",
    status: "Posted",
    previous: { name: "Imported payroll credit", amountCents: 2500, date: "2026-11-30", description: "Original uploaded memo" },
    next: { name: "Corrected payroll credit", amountCents: 3000, date: "2026-11-29", description: "Corrected memo" },
    balanceDeltaCents: 500,
  });
});

test("removing history reverses only a posted transaction amount", () => {
  assert.equal(removalBalanceReversal("Posted", 2500), -2500);
  assert.equal(removalBalanceReversal("Posted", -1250), 1250);
  assert.equal(removalBalanceReversal("Pending", 2500), 0);
  assert.equal(removalBalanceReversal("Cancelled", -1250), 0);
});

test("only open or investigating disputes without a prior refund are refundable", () => {
  assert.equal(isDisputeRefundEligible("open", null), true);
  assert.equal(isDisputeRefundEligible("investigating", null), true);
  assert.equal(isDisputeRefundEligible("resolved", null), false);
  assert.equal(isDisputeRefundEligible("rejected", null), false);
  assert.equal(isDisputeRefundEligible("open", "refund-1"), false);
});

test("Full Administrators and Admins share balance permissions while other roles retain overdraft protection", () => {
  for (const role of ["super_admin", "limited_admin"]) {
    assert.equal(wouldOverdrawDeposit(role, "deposit", 1000, -1200), false);
    assert.equal(wouldOverdrawDeposit(role, "deposit", 1000, -500), false);
    assert.equal(wouldOverdrawDeposit(role, "credit", 1000, -1200), false);
    assert.equal(wouldOverdrawDeposit(role, "deposit", 1000, 0), false);
  }
  assert.equal(wouldOverdrawDeposit("compliance", "deposit", 1000, -1200), true);
  assert.equal(wouldOverdrawDeposit("teller", "deposit", 1000, -1200), true);
  assert.equal(wouldOverdrawDeposit("compliance", "credit", 1000, -1200), false);
});
