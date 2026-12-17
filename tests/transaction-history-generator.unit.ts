import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHistoryPeriods,
  generateSimulatedHistory,
  isValidHistoryDate,
  type HistoryAccount,
} from "../server/transactionHistoryGenerator.js";

const dayToIso = (day: number) => new Date(day * 24 * 60 * 60 * 1_000).toISOString().slice(0, 10);

function account(overrides: Partial<HistoryAccount> & Pick<HistoryAccount, "id" | "accountKind" | "dashboardType">): HistoryAccount {
  return {
    id: overrides.id,
    name: overrides.name || overrides.id,
    accountKind: overrides.accountKind,
    dashboardType: overrides.dashboardType,
    openedOn: overrides.openedOn || "2020-01-01",
    balanceCents: overrides.balanceCents ?? 100_000,
  };
}

test("monthly and yearly periods preserve the original calendar day", () => {
  const monthly = buildHistoryPeriods("2024-01-31", "2024-04-30", "monthly", 1);
  assert.deepEqual(monthly.map((period) => dayToIso(period.firstDay)), [
    "2024-01-31",
    "2024-02-29",
    "2024-03-31",
    "2024-04-30",
  ]);

  const yearly = buildHistoryPeriods("2024-02-29", "2027-03-01", "yearly", 1);
  assert.deepEqual(yearly.map((period) => dayToIso(period.firstDay)), [
    "2024-02-29",
    "2025-02-28",
    "2026-02-28",
    "2027-02-28",
  ]);
});

test("date validation and the per-run event safety ceiling reject unsafe ranges", () => {
  assert.equal(isValidHistoryDate("2024-02-29"), true);
  assert.equal(isValidHistoryDate("2023-02-29"), false);
  assert.equal(isValidHistoryDate("not-a-date"), false);
  assert.throws(
    () => buildHistoryPeriods("1900-01-01", "2000-01-01", "daily", 5),
    /event limit/,
  );
});

test("generation creates labeled, cents-accurate entries without overdrawing deposit accounts", () => {
  const accounts = [
    account({ id: "checking", name: "Everyday Checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 250_000 }),
    account({ id: "savings", name: "Rainy Day Savings", accountKind: "deposit", dashboardType: "savings", balanceCents: 100_000 }),
    account({ id: "card", name: "Rewards Card", accountKind: "credit", dashboardType: "credit-cards", balanceCents: 80_000 }),
    account({ id: "loan", name: "Home Loan", accountKind: "loan", dashboardType: "mortgages", balanceCents: 900_000 }),
  ];
  const result = generateSimulatedHistory(accounts, {
    startDate: "2020-01-01",
    endDate: "2020-03-31",
    cadence: "monthly",
    perPeriod: 5,
    randomize: false,
    today: "2020-03-31",
  });

  assert.equal(result.periods, 3);
  assert.ok(result.eventsGenerated > 0);
  assert.ok(result.entries.length >= result.eventsGenerated);
  const eventTypes = new Set(result.entries.map((entry) => entry.eventType));
  assert.ok(eventTypes.has("payroll"));
  assert.ok(eventTypes.has("card_purchase"));
  assert.ok(eventTypes.has("internal_transfer"));
  assert.ok(eventTypes.has("card_payment"));
  const repeatedActivityWords: Record<string, RegExp> = {
    payroll: /\bpayroll\b/i,
    internal_transfer: /\btransfer\b/i,
    card_payment: /\bpayment\b/i,
    loan_payment: /\bpayment\b/i,
    savings_interest: /\binterest\b/i,
    savings_transfer_in: /\btransfer\b/i,
    savings_withdrawal: /\bwithdrawal\b/i,
    card_refund: /\brefund\b/i,
    loan_interest: /\binterest\b/i,
    loan_principal_payment: /\bprincipal\s+payment\b/i,
  };
  for (const entry of result.entries) {
    assert.ok(entry.name.includes("simulated"));
    assert.ok(entry.description.startsWith("Simulated activity"));
    const activityWord = repeatedActivityWords[entry.eventType];
    const title = entry.name.replace(/\s*·\s*simulated$/i, "");
    const details = entry.description.replace(/^Simulated activity\s*·\s*/i, "");
    assert.ok(!(activityWord?.test(title) && activityWord.test(details)), `${title} should not repeat its activity in ${details}`);
    assert.ok(Number.isSafeInteger(entry.amountCents));
    assert.ok(entry.date >= accounts.find((item) => item.id === entry.accountId)!.openedOn);
    assert.ok(entry.date <= "2020-03-31");
  }

  for (const item of accounts) {
    const net = result.entries
      .filter((entry) => entry.accountId === item.id)
      .reduce((total, entry) => total + entry.amountCents, 0);
    assert.equal(result.finalBalances.get(item.id), item.balanceCents + net);
  }

  for (const deposit of accounts.filter((item) => item.accountKind === "deposit")) {
    let balance = deposit.balanceCents;
    for (const entry of result.entries.filter((item) => item.accountId === deposit.id)) {
      balance += entry.amountCents;
      assert.ok(balance >= 0, `${deposit.id} should not be overdrawn on ${entry.date}`);
    }
  }
});

test("randomized runs vary the activity, dates, amounts, and merchants without immediate repeats", () => {
  const checking = account({ id: "checking", name: "Everyday Checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 500_000 });
  let seed = 17;
  const random = () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const result = generateSimulatedHistory([checking], {
    startDate: "2020-01-01",
    endDate: "2020-01-21",
    cadence: "weekly",
    perPeriod: 3,
    randomize: true,
    today: "2020-01-21",
    random,
  });

  assert.ok(result.entries.length >= 6);
  for (let index = 1; index < result.entries.length; index += 1) {
    assert.notEqual(result.entries[index].eventType, result.entries[index - 1].eventType);
  }
  assert.ok(new Set(result.entries.map((entry) => entry.date)).size > 1);
  assert.ok(new Set(result.entries.map((entry) => entry.amountCents)).size > 1);

  const merchants = result.entries
    .filter((entry) => entry.eventType === "checking_purchase")
    .map((entry) => entry.name.replace(/\s*·\s*simulated$/i, ""));
  assert.ok(merchants.length > 1);
  for (let index = 1; index < merchants.length; index += 1) {
    assert.notEqual(merchants[index], merchants[index - 1]);
  }
});

test("internal transfers create paired entries and a single-account run stays in scope", () => {
  const checking = account({ id: "checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 100_000 });
  const savings = account({ id: "savings", accountKind: "deposit", dashboardType: "savings", balanceCents: 50_000 });
  const paired = generateSimulatedHistory([checking, savings], {
    startDate: "2020-01-01",
    endDate: "2020-01-02",
    cadence: "daily",
    perPeriod: 5,
    randomize: false,
    today: "2020-01-02",
  });
  const transfers = paired.entries.filter((entry) => entry.eventType === "internal_transfer");
  assert.equal(transfers.length, 2);
  assert.equal(transfers[0].eventId, transfers[1].eventId);
  assert.equal(transfers[0].amountCents + transfers[1].amountCents, 0);
  assert.equal(transfers[0].counterpartyAccountId, transfers[1].accountId);
  assert.equal(transfers[1].counterpartyAccountId, transfers[0].accountId);

  const singleAccountRun = generateSimulatedHistory([checking], {
    startDate: "2020-01-01",
    endDate: "2020-01-03",
    cadence: "daily",
    perPeriod: 2,
    randomize: false,
    today: "2020-01-03",
  });
  assert.ok(singleAccountRun.entries.length > 0);
  assert.ok(singleAccountRun.entries.every((entry) => entry.accountId === checking.id));
  assert.ok(singleAccountRun.entries.every((entry) => !entry.counterpartyAccountId));
});

test("loan payments are paired, while wealth and escrow get their own labeled activity", () => {
  const checking = account({ id: "checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 200_000 });
  const loan = account({ id: "loan", accountKind: "loan", dashboardType: "loans", balanceCents: 500_000 });
  const loanHistory = generateSimulatedHistory([checking, loan], {
    startDate: "2020-01-01",
    endDate: "2020-04-01",
    cadence: "monthly",
    perPeriod: 5,
    randomize: false,
    today: "2020-04-01",
  });
  const payment = loanHistory.entries.filter((entry) => entry.eventType === "loan_payment");
  assert.equal(payment.length, 4);
  const paymentGroups = new Map<string, typeof payment>();
  for (const entry of payment) paymentGroups.set(entry.eventId, [...(paymentGroups.get(entry.eventId) || []), entry]);
  assert.equal(paymentGroups.size, 2);
  for (const pair of paymentGroups.values()) {
    assert.equal(pair.length, 2);
    assert.equal(pair[0].amountCents, pair[1].amountCents);
    assert.equal(pair[0].counterpartyAccountId, pair[1].accountId);
    assert.equal(pair[1].counterpartyAccountId, pair[0].accountId);
  }

  const wealth = account({ id: "wealth", accountKind: "wealth", dashboardType: "private-banking", balanceCents: 300_000 });
  const escrow = account({ id: "escrow", accountKind: "escrow", dashboardType: "mortgages", balanceCents: 150_000 });
  const otherHistory = generateSimulatedHistory([wealth, escrow], {
    startDate: "2020-01-01",
    endDate: "2020-01-01",
    cadence: "daily",
    perPeriod: 2,
    randomize: false,
    today: "2020-01-01",
  });
  assert.ok(otherHistory.entries.some((entry) => entry.eventType === "investment_movement"));
  assert.ok(otherHistory.entries.some((entry) => entry.eventType === "escrow_movement"));
  assert.ok(otherHistory.entries.every((entry) => entry.name.includes("simulated")));
});

test("entries respect account opening dates and never land after the current day", () => {
  const savings = account({
    id: "late-savings",
    accountKind: "deposit",
    dashboardType: "savings",
    openedOn: "2020-02-15",
    balanceCents: 40_000,
  });
  const result = generateSimulatedHistory([savings], {
    startDate: "2020-01-01",
    endDate: "2020-03-31",
    cadence: "monthly",
    perPeriod: 2,
    randomize: false,
    today: "2020-03-15",
  });
  assert.ok(result.entries.length > 0);
  assert.ok(result.entries.every((entry) => entry.date >= savings.openedOn));
  assert.ok(result.entries.every((entry) => entry.date <= "2020-03-15"));

  const futureOnly = generateSimulatedHistory([savings], {
    startDate: "2020-04-01",
    endDate: "2020-04-30",
    cadence: "monthly",
    perPeriod: 2,
    randomize: false,
    today: "2020-03-31",
  });
  assert.equal(futureOnly.entries.length, 0);
});
