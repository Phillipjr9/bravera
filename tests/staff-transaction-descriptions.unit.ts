import assert from "node:assert/strict";
import test from "node:test";
import {
  STAFF_FUNDING_DESCRIPTIONS,
  STAFF_HISTORY_DESCRIPTIONS,
  staffHistoryShortDescription,
} from "../src/data/staffTransactionDescriptions.js";

test("funding presets include more than twenty accurate credit descriptions", () => {
  assert.ok(STAFF_FUNDING_DESCRIPTIONS.length > 20);
  assert.ok(STAFF_FUNDING_DESCRIPTIONS.every((option) => option.direction === "credit"));
  for (const expected of ["Memo Deposit", "Direct Deposit", "DDA Deposit", "Interest Credit", "Refund Credit"]) {
    assert.ok(STAFF_FUNDING_DESCRIPTIONS.some((option) => option.name === expected), `${expected} should be available`);
  }
});

test("history presets cover credits, withdrawals, and fees with readable short descriptions", () => {
  assert.ok(STAFF_HISTORY_DESCRIPTIONS.length > 30);
  for (const expected of ["DDA Withdrawal", "ATM Withdrawal", "Interest Credit", "Monthly Maintenance Fee", "Overdraft Fee", "Wire Transfer Fee"]) {
    const option = STAFF_HISTORY_DESCRIPTIONS.find((item) => item.name === expected);
    assert.ok(option, `${expected} should be available`);
    assert.ok(option.shortDescription.length > 20);
    assert.doesNotMatch(option.shortDescription, /\b(?:DDA|ACH|ATM)\b/);
  }
});

test("preset descriptions are selected by transaction direction and custom entries get readable details", () => {
  assert.equal(staffHistoryShortDescription("Direct Deposit", "credit"), "Funds received electronically from the payer.");
  assert.equal(staffHistoryShortDescription("ATM Withdrawal", "debit"), "Cash withdrawal made at an automated teller machine.");
  assert.equal(staffHistoryShortDescription("Custom adjustment", "credit"), "Authorized credit recorded as Custom adjustment.");
});
