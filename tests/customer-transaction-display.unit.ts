import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStatementLines,
  statementText,
  type Account,
  type Transaction,
} from "../src/data/mobileBanking.js";
import {
  isSimulatedHistoryTransaction,
  normalizeCustomerTransactionText,
  toCustomerFacingTransaction,
  withoutSimulatedHistoryTransactions,
} from "../src/utils/customerTransactionDisplay.js";
import { apiCustomerDisputes, apiGetLedger, apiPostOperation, apiResetLedger } from "../src/utils/api.js";
import { staffTransactionDisplay } from "../src/utils/staffTransactionDisplay.js";
import { customerDailyDebitSpendCents } from "../server/ledger.js";

const account: Account = {
  id: "checking-test",
  name: "Everyday Checking",
  type: "checking",
  kind: "deposit",
  number: "1842",
  balance: 100,
  balanceLabel: "Available",
  description: "Everyday checking account",
};

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "transaction-test",
    accountId: account.id,
    name: "Market purchase",
    amount: -12.34,
    date: "2026-12-10",
    description: "Card purchase",
    category: "Shopping",
    status: "Posted",
    method: "Debit Card",
    reference: "BRV-123456",
    ...overrides,
  };
}

function expectNoInternalLabels(values: Array<string | undefined>) {
  const visibleText = values.filter((value): value is string => Boolean(value)).join(" ");
  assert.doesNotMatch(visibleText, /\bstaff\s+funding\b/i);
  assert.doesNotMatch(visibleText, /\bstaff\s+entry\b/i);
  assert.doesNotMatch(visibleText, /\bstaff\s+adjustment\b/i);
  assert.doesNotMatch(visibleText, /\bsimulated(?:\s+activity)?\b/i);
}

test("funding labels and internal details are neutralized without mutating the saved row", () => {
  const saved = transaction({
    name: "STAFF FUNDING",
    description: "Positive balance credit posted by authorized staff",
    category: "Staff Funding",
    method: "Staff Funding",
    reference: "STAFF FUNDING",
  });
  const savedSnapshot = structuredClone(saved);
  const displayed = toCustomerFacingTransaction(saved);

  assert.equal(displayed.name, "Account credit");
  assert.equal(displayed.description, "Account credit");
  assert.equal(displayed.category, "Other");
  assert.equal(displayed.method, undefined);
  assert.equal(displayed.reference, undefined);
  assert.deepEqual(saved, savedSnapshot);
  expectNoInternalLabels([displayed.name, displayed.description, displayed.category, displayed.method, displayed.reference]);
});

test("manual history uses neutral customer labels and hides staff-only methods", () => {
  const displayed = toCustomerFacingTransaction(transaction({
    name: "Staff adjustment — courtesy credit",
    description: "Staff entry for a balance correction",
    category: "Staff adjustment",
    method: "Staff Entry",
  }));

  assert.equal(displayed.name, "Account adjustment — courtesy credit");
  assert.equal(displayed.description, "Account adjustment for a balance correction");
  assert.equal(displayed.category, "Other");
  assert.equal(displayed.method, undefined);
  expectNoInternalLabels([displayed.name, displayed.description, displayed.category, displayed.method, displayed.reference]);
});

test("legacy generated purchase labels are resolved to real merchant logos for display", () => {
  const displayed = toCustomerFacingTransaction({
    ...transaction({ name: "Grocery Store Purchase · simulated", description: "Simulated activity · Debit card transaction from Everyday Checking" }),
    metadata: { simulated: true, generator: "staff-history-v1", eventType: "checking_purchase" },
  });
  assert.equal(displayed.name, "Instacart");
});

test("simulated marker text is normalized in customer transaction display copies", () => {
  const displayed = toCustomerFacingTransaction(transaction({
    name: "Direct deposit · Northstar Payroll · simulated",
    description: "Simulated activity · Payroll credit",
    category: "Income",
    method: "Simulated Activity",
    amount: 1500,
  }));

  assert.equal(displayed.name, "Direct deposit · Northstar Payroll");
  assert.equal(displayed.description, "Payroll credit");
  assert.equal(displayed.category, "Income");
  assert.equal(displayed.method, undefined);

  expectNoInternalLabels([
    displayed.name,
    displayed.description,
    displayed.category,
    displayed.method,
    displayed.reference,
  ]);
});

test("everyday generated history is customer-visible while unrelated simulated rows stay hidden", () => {
  const ordinary = transaction({ id: "ordinary" });
  const marker = transaction({ id: "marker", method: "Simulated Activity" });
  const reference = transaction({ id: "reference", reference: "sim-event-1" });
  const staffInjected = {
    ...transaction({ id: "staff-injected", name: "Account credit", amount: 25 }),
    metadata: { generator: "staff-history-v1" },
  };
  const generatedEveryday = {
    ...transaction({ id: "generated-everyday", name: "Grocery Store Purchase · simulated", amount: -35, method: "Simulated Activity", reference: "sim-event-everyday" }),
    metadata: { generator: "staff-history-v1", simulated: true, eventType: "checking_purchase" },
  };
  const generatedSavingsIncoming = {
    ...transaction({ id: "generated-savings-incoming", name: "Transfer received · simulated", amount: 40, method: "Simulated Activity", reference: "sim-event-savings-incoming" }),
    metadata: { generator: "staff-history-v1", simulated: true, eventType: "savings_incoming" },
  };
  const explicitlySimulated = {
    ...transaction({ id: "explicitly-simulated", name: "Portfolio purchase · simulated", amount: -150, method: "Simulated Activity", reference: "sim-event-specialized" }),
    metadata: { generator: "staff-history-v1", simulated: true, eventType: "investment_purchase" },
  };
  const saved = [ordinary, marker, reference, staffInjected, generatedEveryday, generatedSavingsIncoming, explicitlySimulated];
  const snapshot = structuredClone(saved);

  assert.equal(isSimulatedHistoryTransaction(ordinary), false);
  assert.equal(isSimulatedHistoryTransaction(marker), true);
  assert.equal(isSimulatedHistoryTransaction(reference), true);
  assert.equal(isSimulatedHistoryTransaction(staffInjected), false);
  assert.equal(isSimulatedHistoryTransaction(explicitlySimulated), true);
  assert.deepEqual(withoutSimulatedHistoryTransactions(saved), [ordinary, staffInjected, generatedEveryday, generatedSavingsIncoming]);
  assert.deepEqual(saved, snapshot);
});

test("only simulated rows are excluded from customer daily debit limits", () => {
  assert.equal(customerDailyDebitSpendCents([
    { amountCents: -2500, name: "Market purchase", method: "Debit Card" },
    { amountCents: -3000, name: "Card purchase", method: "Simulated Activity" },
    { amountCents: -4000, name: "Card purchase", reference: "sim-event-3" },
    { amountCents: -5000, name: "Card purchase", metadata: { simulated: true } },
    { amountCents: -6000, name: "Card purchase", metadata: { generator: "staff-history-v1" } },
    { amountCents: -7000, name: "Card purchase", metadata: { generator: "staff-history-v1", simulated: true } },
    { amountCents: 1000, name: "Refund", method: "ACH" },
  ]), 8500);
});

test("customer history and statements include everyday generated rows but omit unrelated simulation", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    ledger: {
      adjustments: { [account.id]: 0 },
      transactions: [
        transaction({ id: "customer-visible", accountId: account.id }),
        {
          ...transaction({
            id: "staff-injected-history",
            accountId: account.id,
            name: "Account credit",
            amount: 25,
            description: "Account credit posted to the account",
            category: "Account credit",
            method: "Account credit",
            reference: "BRV-STAFF-CREDIT-1",
          }),
          metadata: { generator: "staff-history-v1" },
        },
        {
          ...transaction({
            id: "explicitly-simulated-test",
            accountId: account.id,
            name: "Account credit",
            amount: 1500,
            description: "Account credit posted to the account",
            category: "Account credit",
            method: "ACH",
            reference: "BRV-SAMPLE-CREDIT-1",
          }),
          metadata: { generator: "staff-history-v1", simulated: true },
        },
        transaction({
          id: "simulated-test",
          accountId: account.id,
          name: "Direct deposit · Northstar Payroll",
          amount: 1500,
          description: "Payroll credit",
          category: "Income",
          method: "ACH",
          reference: "sim-event-1",
          metadata: { generator: "staff-history-v1", simulated: true, eventType: "payroll" },
        }),
      ],
    },
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;

  try {
    const ledger = await apiGetLedger();
    assert.ok(ledger);
    assert.deepEqual(ledger.transactions.map((entry) => entry.id), ["customer-visible", "staff-injected-history", "simulated-test"]);

    const statement = buildStatementLines(account.id, "2026-12", ledger.transactions, 100);
    const exportedStatement = statementText({
      account,
      period: "2026-12",
      holder: "Customer",
      openingBalance: 100,
      closingBalance: statement.closingBalance,
      lines: statement.lines,
    });
    assert.match(exportedStatement, /Northstar Pay/);
    assert.doesNotMatch(exportedStatement, /simulated/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("customer operation and reset client responses filter rows without changing adjustments", async () => {
  const originalFetch = globalThis.fetch;
  const response = {
    ledger: {
      adjustments: { [account.id]: 17.66 },
      transactions: [
        transaction({ id: "customer-visible" }),
        transaction({ id: "simulated-operation", method: "Simulated Activity" }),
      ],
    },
  };
  globalThis.fetch = (async () => new Response(JSON.stringify(response), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })) as typeof fetch;

  try {
    const operation = await apiPostOperation({
      kind: "deposit",
      sourceId: account.id,
      amount: 1.25,
      reference: "BRV-OPERATION-TEST",
    });
    const reset = await apiResetLedger();

    assert.deepEqual(operation.ledger.transactions.map((entry) => entry.id), ["customer-visible"]);
    assert.deepEqual(operation.ledger.adjustments, { [account.id]: 17.66 });
    assert.ok(reset);
    assert.deepEqual(reset.transactions.map((entry) => entry.id), ["customer-visible"]);
    assert.deepEqual(reset.adjustments, { [account.id]: 17.66 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("customer dispute history omits disputes linked to simulated transactions", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    disputes: [
      {
        id: "dispute-visible",
        transactionId: "customer-visible",
        transactionName: "Market purchase",
        amountCents: -1234,
        transactionDate: "2026-12-10",
        reason: "Unauthorized transaction",
        details: "I do not recognize this purchase.",
        status: "open",
        resolution: null,
        createdAt: "2026-12-11T12:00:00.000Z",
      },
      {
        id: "dispute-simulated",
        transactionId: "simulated-test",
        transactionName: "Direct deposit · Northstar Payroll · simulated",
        amountCents: 150000,
        transactionDate: "2026-12-10",
        reason: "Incorrect amount",
        details: "This transaction amount does not match.",
        status: "open",
        resolution: null,
        createdAt: "2026-12-11T13:00:00.000Z",
      },
    ],
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;

  try {
    const result = await apiCustomerDisputes();
    assert.deepEqual(result.disputes.map((dispute) => dispute.id), ["dispute-visible"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("legacy generated details no longer repeat the activity named in the title", () => {
  const examples: Array<[string, string, string]> = [
    ["Transfer to Rainy Day Savings", "Transfer between Everyday Checking and Rainy Day Savings", "Between Everyday Checking and Rainy Day Savings"],
    ["Interest credit", "Interest earned by Rainy Day Savings", "Earned by Rainy Day Savings"],
    ["Principal payment", "Principal payment on Home Loan", "Applied to Home Loan"],
    ["Property tax disbursement", "Property tax disbursement for Home Escrow", "Paid from Home Escrow"],
    ["Direct deposit · Northstar Payroll", "Payroll credit to Everyday Checking", "Income credited to Everyday Checking"],
    ["Payment to Rewards Card", "Card payment from Everyday Checking to Rewards Card", "From Everyday Checking to Rewards Card"],
  ];

  for (const [name, details, expectedDetails] of examples) {
    const displayed = toCustomerFacingTransaction(transaction({
      name: `${name} · simulated`,
      description: `Simulated activity · ${details}`,
      method: "Simulated Activity",
    }));
    assert.equal(displayed.description, expectedDetails);
  }
});

test("old dispute names and ordinary transactions are handled safely", () => {
  assert.equal(normalizeCustomerTransactionText("Direct deposit · simulated"), "Direct deposit");
  assert.equal(normalizeCustomerTransactionText("STAFF FUNDING"), "Account credit");

  const ordinary = transaction();
  assert.deepEqual(toCustomerFacingTransaction(ordinary), ordinary);
});

test("staff history displays and exports neutralize internal funding labels", () => {
  const displayed = staffTransactionDisplay({
    name: "STAFF FUNDING",
    description: "Positive balance credit posted by authorized staff",
    category: "Staff Funding",
    method: "Staff Funding",
  });
  assert.deepEqual(displayed, {
    name: "Account credit",
    description: "Account credit",
    category: "Account credit",
    method: "Account credit",
    isStaffFunding: true,
  });
  assert.deepEqual(
    staffTransactionDisplay({ name: "Salary", description: "Monthly pay", category: "Income", method: "ACH" }),
    { name: "Salary", description: "Monthly pay", category: "Income", method: "ACH", isStaffFunding: false },
  );
});
