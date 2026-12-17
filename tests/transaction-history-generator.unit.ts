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
    endDate: "2020-04-30",
    cadence: "monthly",
    perPeriod: 5,
    randomize: false,
    today: "2020-04-30",
  });

  assert.equal(result.periods, 4);
  assert.ok(result.eventsGenerated > 0);
  assert.ok(result.entries.length >= result.eventsGenerated);
  const eventTypes = new Set(result.entries.map((entry) => entry.eventType));
  assert.ok(eventTypes.has("payroll"));
  assert.ok(eventTypes.has("card_purchase"));
  assert.ok(eventTypes.has("card_payment"));
  const repeatedActivityWords: Record<string, RegExp> = {
    card_purchase: /\bpurchase\b/i,
    card_refund: /\brefund\b/i,
    checking_purchase: /\bpurchase\b/i,
    payroll: /\bpayroll\b/i,
    atm_withdrawal: /\bwithdrawal\b/i,
    cash_deposit: /\bdeposit\b/i,
    bill_payment: /\bpayment\b/i,
    internal_transfer: /\btransfer\b/i,
    card_payment: /\bpayment\b/i,
    savings_interest: /\binterest\b/i,
    savings_transfer_in: /\btransfer\b/i,
    savings_withdrawal: /\bwithdrawal\b/i,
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
    assert.ok(entry.date <= "2020-04-30");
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

test("three weekly events produce more than one hundred entries over eleven months", () => {
  const checking = account({ id: "checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 500_000 });
  const result = generateSimulatedHistory([checking], {
    startDate: "2025-01-01",
    endDate: "2025-12-01",
    cadence: "weekly",
    perPeriod: 3,
    randomize: false,
    today: "2025-12-01",
  });

  assert.ok(result.eventsGenerated > 100, `Expected over 100 events, got ${result.eventsGenerated}`);
  assert.ok(result.entries.length >= result.eventsGenerated);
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
    endDate: "2020-01-03",
    cadence: "daily",
    perPeriod: 5,
    randomize: false,
    today: "2020-01-03",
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

test("history generation uses everyday U.S. transactions and skips specialized account activity", () => {
  const checking = account({ id: "checking", accountKind: "deposit", dashboardType: "checking", balanceCents: 1_000_000 });
  const specializedAccounts = [
    account({ id: "loan", accountKind: "loan", dashboardType: "loans", balanceCents: 500_000 }),
    account({ id: "wealth", accountKind: "wealth", dashboardType: "private-banking", balanceCents: 300_000 }),
    account({ id: "escrow", accountKind: "escrow", dashboardType: "mortgages", balanceCents: 150_000 }),
  ];
  const everydayHistory = generateSimulatedHistory([checking, ...specializedAccounts], {
    startDate: "2020-01-01",
    endDate: "2020-01-05",
    cadence: "daily",
    perPeriod: 5,
    randomize: false,
    today: "2020-01-05",
  });

  const eventTypes = new Set(everydayHistory.entries.map((entry) => entry.eventType));
  const everydayEventTypes = new Set([
    "card_purchase", "card_refund", "checking_purchase", "payroll", "atm_withdrawal",
    "cash_deposit", "bill_payment", "internal_transfer", "card_payment", "savings_interest",
    "savings_transfer_in", "savings_withdrawal",
  ]);
  assert.ok([...eventTypes].every((eventType) => everydayEventTypes.has(eventType)));
  assert.ok(everydayHistory.entries.every((entry) => entry.accountId === checking.id));
  assert.ok(eventTypes.has("payroll"));
  assert.ok(eventTypes.has("atm_withdrawal"));
  assert.ok(eventTypes.has("checking_purchase"));
  assert.ok(eventTypes.has("bill_payment"));
  assert.ok(eventTypes.has("cash_deposit"));
  assert.ok(everydayHistory.entries.some((entry) => entry.name.startsWith("DIRECT DEPOSIT")));
  assert.ok(everydayHistory.entries.some((entry) => entry.name.startsWith("ATM WITHDRAWAL")));
  assert.ok(everydayHistory.entries.some((entry) => entry.eventType === "bill_payment"));
  assert.ok(everydayHistory.entries.every((entry) => !/investment|escrow|principal payment|property tax/i.test(`${entry.name} ${entry.category} ${entry.description}`)));

  const specializedHistory = generateSimulatedHistory(specializedAccounts, {
    startDate: "2020-01-01",
    endDate: "2020-01-01",
    cadence: "daily",
    perPeriod: 2,
    randomize: false,
    today: "2020-01-01",
  });
  assert.deepEqual(specializedHistory.entries, []);
  for (const item of specializedAccounts) assert.equal(specializedHistory.finalBalances.get(item.id), item.balanceCents);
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
