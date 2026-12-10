import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_TRANSACTIONS,
  ALL_ADMIN_TXNS,
  AML_FLAGS,
  CUSTOMER_ACCOUNT_IDS,
} from "../src/data/admin.js";

const transactionById = new Map(ALL_ADMIN_TXNS.map((transaction) => [transaction.id, transaction]));

test("every admin AML flag links to existing transactions owned by that customer", () => {
  for (const flag of AML_FLAGS) {
    const customerAccounts = CUSTOMER_ACCOUNT_IDS[flag.customerId] || [];
    assert.ok(customerAccounts.length > 0, `${flag.id} must map to a customer with accounts`);
    assert.ok(flag.txIds.length > 0, `${flag.id} must reference at least one transaction`);

    for (const transactionId of flag.txIds) {
      const transaction = transactionById.get(transactionId);
      assert.ok(transaction, `${flag.id} references missing transaction ${transactionId}`);
      assert.ok(
        customerAccounts.includes(transaction.accountId),
        `${flag.id} links ${transactionId} from unowned account ${transaction.accountId}`,
      );
    }
  }
});

test("AML fixture totals match linked transactions, with Zelle risk measured by outbound amount", () => {
  for (const flag of AML_FLAGS) {
    const linked = flag.txIds.map((id) => transactionById.get(id)!);
    const measured = flag.type === "zelle_abuse"
      ? linked.filter((transaction) => transaction.amount < 0).reduce((sum, transaction) => sum + Math.abs(transaction.amount), 0)
      : linked.reduce((sum, transaction) => sum + Math.abs(transaction.amount), 0);
    assert.equal(measured, flag.amount, `${flag.id} amount should match its linked activity`);
  }
});

test("card purchases are debits and wire fixtures identify the correct rail", () => {
  const byId = new Map(ADMIN_TRANSACTIONS.map((transaction) => [transaction.id, transaction]));
  for (const id of ["aml-5", "aml-6", "aml-7", "aml-8"]) {
    assert.ok((byId.get(id)?.amount ?? 0) < 0, `${id} should be shown as a card debit`);
  }
  assert.equal(byId.get("aml-9")?.method, "Fedwire");
});
