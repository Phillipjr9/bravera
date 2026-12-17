import { randomUUID } from "node:crypto";

export type HistoryCadence = "daily" | "weekly" | "monthly" | "yearly";

export const MAX_GENERATED_HISTORY_EVENTS = 25_000;
export const HISTORY_TRANSACTION_INSERT_BATCH_SIZE = 2_000;

const DAY_MS = 24 * 60 * 60 * 1_000;
const MINIMUM_CHECKING_BUFFER_CENTS = 2_500;
const MAX_SIMULATED_CARD_BALANCE_CENTS = 10_000_000;

export type HistoryPeriod = {
  firstDay: number;
  lastDay: number;
};

export type HistoryAccount = {
  id: string;
  name: string;
  accountKind: string;
  dashboardType: string;
  openedOn: string;
  balanceCents: number;
};

export type HistoryGeneratorOptions = {
  startDate: string;
  endDate: string;
  cadence: HistoryCadence;
  perPeriod: number;
  randomize: boolean;
  today?: string;
  random?: () => number;
};

export type GeneratedHistoryEntry = {
  eventId: string;
  accountId: string;
  name: string;
  amountCents: number;
  date: string;
  description: string;
  category: string;
  eventType: string;
  counterpartyAccountId?: string;
};

export type GeneratedHistory = {
  entries: GeneratedHistoryEntry[];
  finalBalances: Map<string, number>;
  eventsGenerated: number;
  periods: number;
};

export function isValidHistoryDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isoToDay(value: string): number {
  if (!isValidHistoryDate(value)) throw new RangeError("Choose valid start and end dates.");
  return Math.floor(Date.parse(`${value}T00:00:00.000Z`) / DAY_MS);
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function anchoredMonthDay(year: number, month: number, anchorDay: number): number {
  return Math.floor(Date.UTC(year, month, Math.min(anchorDay, daysInMonth(year, month))) / DAY_MS);
}

/** Build a calendar-accurate cadence grid without drifting after short months. */
export function buildHistoryPeriods(
  startDate: string,
  endDate: string,
  cadence: HistoryCadence,
  perPeriod: number,
  maxEvents = MAX_GENERATED_HISTORY_EVENTS,
): HistoryPeriod[] {
  const firstDay = isoToDay(startDate);
  const lastDay = isoToDay(endDate);
  if (firstDay > lastDay) throw new RangeError("The start date must be on or before the end date.");
  if (!( ["daily", "weekly", "monthly", "yearly"] as string[]).includes(cadence)) {
    throw new RangeError("Choose a supported history cadence.");
  }
  if (!Number.isInteger(perPeriod) || perPeriod < 1 || perPeriod > 5) {
    throw new RangeError("Choose between 1 and 5 events per period.");
  }

  const periods: HistoryPeriod[] = [];
  const pushPeriod = (periodFirstDay: number, nextPeriodFirstDay: number) => {
    if ((periods.length + 1) * perPeriod > maxEvents) {
      throw new RangeError(
        `That date range exceeds the ${maxEvents.toLocaleString("en-US")} event limit. Choose a slower cadence or a shorter range.`,
      );
    }
    periods.push({ firstDay: periodFirstDay, lastDay: Math.min(nextPeriodFirstDay - 1, lastDay) });
  };

  if (cadence === "daily" || cadence === "weekly") {
    const stepDays = cadence === "daily" ? 1 : 7;
    for (let cursor = firstDay; cursor <= lastDay; cursor += stepDays) {
      pushPeriod(cursor, cursor + stepDays);
    }
    return periods;
  }

  const start = new Date(firstDay * DAY_MS);
  const anchorDay = start.getUTCDate();
  const anchorMonth = start.getUTCMonth();
  const anchorYear = start.getUTCFullYear();
  for (let index = 0; ; index += 1) {
    const monthOffset = cadence === "yearly" ? index * 12 : index;
    const absoluteMonth = anchorYear * 12 + anchorMonth + monthOffset;
    const year = Math.floor(absoluteMonth / 12);
    const month = absoluteMonth % 12;
    const current = anchoredMonthDay(year, month, anchorDay);
    if (current > lastDay) break;
    const nextOffset = cadence === "yearly" ? (index + 1) * 12 : index + 1;
    const nextAbsoluteMonth = anchorYear * 12 + anchorMonth + nextOffset;
    const next = anchoredMonthDay(
      Math.floor(nextAbsoluteMonth / 12),
      nextAbsoluteMonth % 12,
      anchorDay,
    );
    pushPeriod(current, next);
  }
  return periods;
}

const purchases = [
  { merchant: "Whole Foods Market", category: "Groceries", minCents: 1_800, maxCents: 18_500 },
  { merchant: "Local Market", category: "Groceries", minCents: 1_200, maxCents: 9_200 },
  { merchant: "Neighborhood Cafe", category: "Dining", minCents: 800, maxCents: 6_800 },
  { merchant: "City Transit", category: "Transportation", minCents: 290, maxCents: 4_500 },
  { merchant: "Fuel Stop", category: "Transportation", minCents: 2_200, maxCents: 8_800 },
  { merchant: "Online Retail", category: "Shopping", minCents: 1_600, maxCents: 21_000 },
  { merchant: "Electric Utility", category: "Bills", minCents: 4_500, maxCents: 24_000 },
  { merchant: "Mobile Carrier", category: "Bills", minCents: 3_500, maxCents: 12_000 },
  { merchant: "Streaming Service", category: "Subscriptions", minCents: 800, maxCents: 2_400 },
  { merchant: "Pharmacy", category: "Health", minCents: 900, maxCents: 9_500 },
  { merchant: "Fitness Studio", category: "Health", minCents: 2_000, maxCents: 9_000 },
] as const;

const payrollNames = ["Northstar Payroll", "Harbor Works Payroll", "Summit Health Payroll"] as const;

const periodYearFraction: Record<HistoryCadence, number> = {
  daily: 1 / 365,
  weekly: 7 / 365,
  monthly: 1 / 12,
  yearly: 1,
};

type AccountState = HistoryAccount & { openedDay: number; startingBalanceCents: number };
type EventKind =
  | "card_purchase"
  | "card_refund"
  | "checking_purchase"
  | "payroll"
  | "internal_transfer"
  | "card_payment"
  | "loan_payment"
  | "savings_interest"
  | "savings_incoming"
  | "savings_withdrawal"
  | "investment_movement"
  | "escrow_movement"
  | "loan_movement";

const EVENT_KIND_BY_ENTRY_TYPE: Record<string, EventKind> = {
  card_purchase: "card_purchase",
  card_refund: "card_refund",
  checking_purchase: "checking_purchase",
  payroll: "payroll",
  internal_transfer: "internal_transfer",
  card_payment: "card_payment",
  loan_payment: "loan_payment",
  savings_interest: "savings_interest",
  savings_transfer_in: "savings_incoming",
  savings_withdrawal: "savings_withdrawal",
  investment_movement: "investment_movement",
  investment_dividend: "investment_movement",
  escrow_movement: "escrow_movement",
  escrow_deposit: "escrow_movement",
  loan_interest: "loan_movement",
  loan_principal_payment: "loan_movement",
};

function isSavings(account: AccountState): boolean {
  return account.accountKind === "deposit" && account.dashboardType === "savings";
}

function isChecking(account: AccountState): boolean {
  return account.accountKind === "deposit" && account.dashboardType !== "savings";
}

function choose<T>(items: readonly T[], randomize: boolean, random: () => number, sequence: number): T {
  const index = randomize
    ? Math.min(items.length - 1, Math.floor(Math.max(0, Math.min(0.999999999, random())) * items.length))
    : sequence % items.length;
  return items[index];
}

function amountBetween(
  minCents: number,
  maxCents: number,
  randomize: boolean,
  random: () => number,
): number {
  const min = Math.max(1, Math.ceil(Math.min(minCents, maxCents)));
  const max = Math.max(min, Math.floor(Math.max(minCents, maxCents)));
  if (!randomize) return Math.floor((min + max) / 2);
  const sample = Math.max(0, Math.min(0.999999999, random()));
  return min + Math.floor(sample * (max - min + 1));
}

function availableCash(account: AccountState): number {
  return Math.max(0, account.balanceCents - MINIMUM_CHECKING_BUFFER_CENTS);
}

function checkedNextBalance(account: AccountState, amountCents: number): number | null {
  const next = account.balanceCents + amountCents;
  return Number.isSafeInteger(amountCents) && amountCents !== 0 && Number.isSafeInteger(next) ? next : null;
}

/** Generate clearly flagged, cents-based ledger entries and their resulting balances. */
export function generateSimulatedHistory(
  accounts: HistoryAccount[],
  options: HistoryGeneratorOptions,
  periods = buildHistoryPeriods(options.startDate, options.endDate, options.cadence, options.perPeriod),
): GeneratedHistory {
  const today = options.today || new Date().toISOString().slice(0, 10);
  const todayDay = isoToDay(today);
  const endDay = Math.min(isoToDay(options.endDate), todayDay);
  const random = options.random || Math.random;
  const randomize = options.randomize;
  const state: AccountState[] = accounts.map((account) => {
    const openedDay = isoToDay(account.openedOn);
    if (!Number.isSafeInteger(account.balanceCents)) {
      throw new RangeError("An account balance is outside the supported range for history generation.");
    }
    return { ...account, openedDay, startingBalanceCents: account.balanceCents };
  });
  const entries: GeneratedHistoryEntry[] = [];
  let eventsGenerated = 0;
  let previousEventKind: EventKind | null = null;
  let previousPurchaseMerchant: string | null = null;

  const choosePurchase = (sequence: number) => {
    const available = randomize && previousPurchaseMerchant
      ? purchases.filter((purchase) => purchase.merchant !== previousPurchaseMerchant)
      : purchases;
    const selected = choose(available.length ? available : purchases, randomize, random, sequence);
    previousPurchaseMerchant = selected.merchant;
    return selected;
  };

  const record = (
    eventId: string,
    account: AccountState,
    dateDay: number,
    name: string,
    amountCents: number,
    category: string,
    eventType: string,
    description: string,
    counterpartyAccountId?: string,
  ): boolean => {
    const nextBalance = checkedNextBalance(account, amountCents);
    if (nextBalance === null) return false;
    account.balanceCents = nextBalance;
    entries.push({
      eventId,
      accountId: account.id,
      name: `${name} · simulated`,
      amountCents,
      date: dayToIso(Math.min(dateDay, endDay)),
      description: `Simulated activity · ${description}`,
      category,
      eventType,
      ...(counterpartyAccountId ? { counterpartyAccountId } : {}),
    });
    return true;
  };

  const recordPair = (
    eventId: string,
    first: AccountState,
    firstAmountCents: number,
    firstName: string,
    firstCategory: string,
    second: AccountState,
    secondAmountCents: number,
    secondName: string,
    secondCategory: string,
    dateDay: number,
    eventType: string,
    firstDescription: string,
    secondDescription: string,
  ): boolean => {
    if (first.id === second.id) return false;
    const firstNext = checkedNextBalance(first, firstAmountCents);
    const secondNext = checkedNextBalance(second, secondAmountCents);
    if (firstNext === null || secondNext === null) return false;
    first.balanceCents = firstNext;
    second.balanceCents = secondNext;
    const date = dayToIso(Math.min(dateDay, endDay));
    entries.push({
      eventId,
      accountId: first.id,
      name: `${firstName} · simulated`,
      amountCents: firstAmountCents,
      date,
      description: `Simulated activity · ${firstDescription}`,
      category: firstCategory,
      eventType,
      counterpartyAccountId: second.id,
    });
    entries.push({
      eventId,
      accountId: second.id,
      name: `${secondName} · simulated`,
      amountCents: secondAmountCents,
      date,
      description: `Simulated activity · ${secondDescription}`,
      category: secondCategory,
      eventType,
      counterpartyAccountId: first.id,
    });
    return true;
  };

  const creditCardPurchase = (account: AccountState, dateDay: number, sequence: number, eventId: string) => {
    const purchase = choosePurchase(sequence);
    const available = Math.max(0, MAX_SIMULATED_CARD_BALANCE_CENTS - Math.max(0, account.balanceCents));
    if (available < 1) return false;
    const amount = Math.min(
      amountBetween(purchase.minCents, purchase.maxCents, randomize, random),
      available,
    );
    return record(
      eventId,
      account,
      dateDay,
      purchase.merchant,
      amount,
      purchase.category,
      "card_purchase",
      `Purchase on ${account.name}`,
    );
  };

  const payrollCredit = (account: AccountState, dateDay: number, sequence: number, eventId: string) => {
    const payroll = choose(payrollNames, randomize, random, sequence);
    const amount = amountBetween(85_000, 340_000, randomize, random);
    const name = `Direct deposit · ${payroll}`;
    return record(eventId, account, dateDay, name, amount, "Income", "payroll", `Income credited to ${account.name}`);
  };

  const checkingPurchase = (account: AccountState, dateDay: number, sequence: number, eventId: string) => {
    const purchase = choosePurchase(sequence);
    const available = availableCash(account);
    if (available < 1) return false;
    const amount = Math.min(
      amountBetween(purchase.minCents, purchase.maxCents, randomize, random),
      available,
    );
    return record(
      eventId,
      account,
      dateDay,
      purchase.merchant,
      -amount,
      purchase.category,
      "checking_purchase",
      `Purchase from ${account.name}`,
    );
  };

  const transferBetweenDepositAccounts = (
    checking: AccountState,
    savings: AccountState,
    dateDay: number,
    eventId: string,
  ) => {
    const available = availableCash(checking);
    if (available < 1) return false;
    const amount = Math.min(amountBetween(5_000, 42_500, randomize, random), available);
    return recordPair(
      eventId,
      checking,
      -amount,
      `Transfer to ${savings.name}`,
      "Transfer",
      savings,
      amount,
      `Transfer from ${checking.name}`,
      "Transfer",
      dateDay,
      "internal_transfer",
      `From ${checking.name}`,
      `To ${savings.name}`,
    );
  };

  const cardPayment = (
    checking: AccountState,
    card: AccountState,
    dateDay: number,
    eventId: string,
  ) => {
    const available = availableCash(checking);
    if (available < 1 || card.balanceCents < 1) return false;
    const amount = Math.min(amountBetween(3_500, 25_000, randomize, random), available, card.balanceCents);
    return recordPair(
      eventId,
      checking,
      -amount,
      `Payment to ${card.name}`,
      "Credit Card Payment",
      card,
      -amount,
      "Payment received",
      "Payment",
      dateDay,
      "card_payment",
      `From ${checking.name}`,
      `From ${checking.name}`,
    );
  };

  const loanPayment = (
    checking: AccountState,
    loan: AccountState,
    dateDay: number,
    eventId: string,
  ) => {
    const available = availableCash(checking);
    if (available < 1 || loan.balanceCents < 1) return false;
    const typicalPayment = loan.dashboardType === "mortgages" ? 120_000 : 35_000;
    const amount = Math.min(
      amountBetween(Math.round(typicalPayment * 0.75), Math.round(typicalPayment * 1.25), randomize, random),
      available,
      loan.balanceCents,
    );
    return recordPair(
      eventId,
      checking,
      -amount,
      `Payment to ${loan.name}`,
      "Loan Payment",
      loan,
      -amount,
      "Loan payment received",
      "Loan Payment",
      dateDay,
      "loan_payment",
      `From ${checking.name}`,
      `From ${checking.name}`,
    );
  };

  const eligibleEventKinds = (
    active: AccountState[],
    cadence: HistoryCadence,
  ): EventKind[] => {
    const checkings = active.filter(isChecking);
    const savings = active.filter(isSavings);
    const cards = active.filter((account) => account.accountKind === "credit");
    const loans = active.filter((account) => account.accountKind === "loan");
    const wealth = active.filter((account) => account.accountKind === "wealth");
    const escrow = active.filter((account) => account.accountKind === "escrow");
    const kinds: EventKind[] = [];
    const add = (kind: EventKind, weight = 1) => {
      for (let index = 0; index < weight; index += 1) kinds.push(kind);
    };

    if (cards.some((account) => account.balanceCents < MAX_SIMULATED_CARD_BALANCE_CENTS)) add("card_purchase", 3);
    if (cards.some((account) => account.balanceCents > 0)) add("card_refund");
    if (checkings.length) {
      add("checking_purchase", 3);
      add("payroll", 4);
    }
    if (savings.length) add("savings_interest", 2);
    if (checkings.length && savings.length) add("internal_transfer");
    else if (savings.length) {
      add("savings_incoming");
      if (savings.some((account) => account.balanceCents > MINIMUM_CHECKING_BUFFER_CENTS)) add("savings_withdrawal");
    }
    if (checkings.length && cards.some((account) => account.balanceCents > 0)) add("card_payment");
    if (checkings.length && cadence === "monthly" && loans.some((account) => account.balanceCents > 0)) add("loan_payment");
    if (wealth.length) add("investment_movement");
    if (escrow.length) add("escrow_movement");
    if (loans.length) add("loan_movement");
    return kinds;
  };

  const applyEvent = (kind: EventKind, active: AccountState[], dateDay: number, sequence: number): boolean => {
    const checkings = active.filter(isChecking);
    const savings = active.filter(isSavings);
    const cards = active.filter((account) => account.accountKind === "credit");
    const loans = active.filter((account) => account.accountKind === "loan");
    const wealth = active.filter((account) => account.accountKind === "wealth");
    const escrow = active.filter((account) => account.accountKind === "escrow");
    const eventId = randomUUID();

    switch (kind) {
      case "card_purchase": {
        const availableCards = cards.filter((account) => account.balanceCents < MAX_SIMULATED_CARD_BALANCE_CENTS);
        const card = choose(availableCards, randomize, random, sequence);
        return creditCardPurchase(card, dateDay, sequence, eventId);
      }
      case "card_refund": {
        const refundableCards = cards.filter((account) => account.balanceCents > 0);
        const card = choose(refundableCards, randomize, random, sequence);
        const amount = Math.min(amountBetween(500, 9_500, randomize, random), card.balanceCents);
        return record(eventId, card, dateDay, "Merchant refund", -amount, "Refund", "card_refund", `Returned to ${card.name}`);
      }
      case "checking_purchase": {
        const spendable = checkings.filter((account) => availableCash(account) > 0);
        if (!spendable.length) return false;
        return checkingPurchase(choose(spendable, randomize, random, sequence), dateDay, sequence, eventId);
      }
      case "payroll": {
        if (!checkings.length) return false;
        return payrollCredit(choose(checkings, randomize, random, sequence), dateDay, sequence, eventId);
      }
      case "internal_transfer": {
        const pairs = checkings.flatMap((checking) => savings.map((saving) => [checking, saving] as const))
          .filter(([checking]) => availableCash(checking) > 0);
        if (!pairs.length) return false;
        const [checking, saving] = choose(pairs, randomize, random, sequence);
        return transferBetweenDepositAccounts(checking, saving, dateDay, eventId);
      }
      case "card_payment": {
        const pairs = checkings.flatMap((checking) => cards.map((card) => [checking, card] as const))
          .filter(([checking, card]) => availableCash(checking) > 0 && card.balanceCents > 0);
        if (!pairs.length) return false;
        const [checking, card] = choose(pairs, randomize, random, sequence);
        return cardPayment(checking, card, dateDay, eventId);
      }
      case "loan_payment": {
        const pairs = checkings.flatMap((checking) => loans.map((loan) => [checking, loan] as const))
          .filter(([checking, loan]) => availableCash(checking) > 0 && loan.balanceCents > 0);
        if (!pairs.length) return false;
        const [checking, loan] = choose(pairs, randomize, random, sequence);
        return loanPayment(checking, loan, dateDay, eventId);
      }
      case "savings_interest": {
        if (!savings.length) return false;
        const account = choose(savings, randomize, random, sequence);
        const variation = randomize ? 0.7 + random() * 0.6 : 1;
        const amount = Math.max(1, Math.round((Math.max(0, account.balanceCents) * 0.04 * periodYearFraction[options.cadence] * variation) / options.perPeriod));
        return record(eventId, account, dateDay, "Interest credit", amount, "Interest", "savings_interest", `Earned by ${account.name}`);
      }
      case "savings_incoming": {
        if (!savings.length) return false;
        const account = choose(savings, randomize, random, sequence);
        const amount = amountBetween(2_500, 30_000, randomize, random);
        return record(eventId, account, dateDay, "Transfer received", amount, "Transfer", "savings_transfer_in", `Added to ${account.name}`);
      }
      case "savings_withdrawal": {
        const withdrawable = savings.filter((account) => account.balanceCents > MINIMUM_CHECKING_BUFFER_CENTS);
        if (!withdrawable.length) return false;
        const account = choose(withdrawable, randomize, random, sequence);
        const amount = Math.min(amountBetween(1_000, 18_000, randomize, random), availableCash(account));
        return record(eventId, account, dateDay, "Savings withdrawal", -amount, "Withdrawal", "savings_withdrawal", `From ${account.name}`);
      }
      case "investment_movement": {
        if (!wealth.length) return false;
        const account = choose(wealth, randomize, random, sequence);
        const annualRate = 0.07;
        const movement = Math.max(1, Math.round((Math.max(0, account.balanceCents) * annualRate * periodYearFraction[options.cadence]) / options.perPeriod));
        const isLoss = account.balanceCents > 0 && (randomize ? random() < 0.24 : sequence % 4 === 3);
        const amount = isLoss ? -Math.min(movement, account.balanceCents) : movement;
        const name = amount < 0 ? "Market loss" : "Market gain";
        return record(eventId, account, dateDay, name, amount, "Investment Activity", "investment_movement", `Portfolio movement in ${account.name}`);
      }
      case "escrow_movement": {
        if (!escrow.length) return false;
        const account = choose(escrow, randomize, random, sequence);
        const isDisbursement = account.balanceCents > 0 && (randomize ? random() < 0.35 : sequence % 3 === 2);
        const amount = isDisbursement
          ? -Math.min(amountBetween(15_000, 120_000, randomize, random), account.balanceCents)
          : amountBetween(20_000, 75_000, randomize, random);
        const name = amount < 0 ? "Property tax disbursement" : "Escrow deposit";
        const category = amount < 0 ? "Property Tax" : "Escrow";
        return record(eventId, account, dateDay, name, amount, category, "escrow_movement", amount < 0 ? `Paid from ${account.name}` : `Added to ${account.name}`);
      }
      case "loan_movement": {
        if (!loans.length) return false;
        const account = choose(loans, randomize, random, sequence);
        const hasDebt = account.balanceCents > 0;
        const chargeInterest = hasDebt && (randomize ? random() < 0.3 : sequence % 3 === 0);
        if (chargeInterest) {
          const amount = Math.max(1, Math.round((account.balanceCents * 0.065 * periodYearFraction[options.cadence]) / options.perPeriod));
          return record(eventId, account, dateDay, "Interest charge", amount, "Interest", "loan_interest", `Charged on ${account.name}`);
        }
        if (hasDebt) {
          const amount = Math.min(amountBetween(10_000, 50_000, randomize, random), account.balanceCents);
          return record(eventId, account, dateDay, "Principal payment", -amount, "Loan Payment", "loan_principal_payment", `Applied to ${account.name}`);
        }
        return false;
      }
    }
  };

  const fallbackEvent = (active: AccountState[], dateDay: number, sequence: number): boolean => {
    const eventId = randomUUID();
    const checking = active.filter(isChecking);
    if (checking.length) return payrollCredit(choose(checking, randomize, random, sequence), dateDay, sequence, eventId);
    const savings = active.filter(isSavings);
    if (savings.length) {
      const account = choose(savings, randomize, random, sequence);
      return record(eventId, account, dateDay, "Interest credit", 1, "Interest", "savings_interest", `Earned by ${account.name}`);
    }
    const cards = active.filter((account) => account.accountKind === "credit" && account.balanceCents < MAX_SIMULATED_CARD_BALANCE_CENTS);
    if (cards.length) return creditCardPurchase(choose(cards, randomize, random, sequence), dateDay, sequence, eventId);
    const wealth = active.filter((account) => account.accountKind === "wealth");
    if (wealth.length) {
      const account = choose(wealth, randomize, random, sequence);
      return record(eventId, account, dateDay, "Dividend reinvestment", 1, "Investment Income", "investment_dividend", `Reinvested in ${account.name}`);
    }
    const escrow = active.filter((account) => account.accountKind === "escrow");
    if (escrow.length) {
      const account = choose(escrow, randomize, random, sequence);
      return record(eventId, account, dateDay, "Escrow deposit", 1, "Escrow", "escrow_deposit", `Added to ${account.name}`);
    }
    const loans = active.filter((account) => account.accountKind === "loan" && account.balanceCents > 0);
    if (loans.length) {
      const account = choose(loans, randomize, random, sequence);
      const amount = Math.min(1, account.balanceCents);
      return record(eventId, account, dateDay, "Principal payment", -amount, "Loan Payment", "loan_principal_payment", `Applied to ${account.name}`);
    }
    return false;
  };

  for (const period of periods) {
    const lastUsableDay = Math.min(period.lastDay, endDay);
    if (period.firstDay > lastUsableDay) continue;
    for (let slot = 0; slot < options.perPeriod; slot += 1) {
      const spanDays = lastUsableDay - period.firstDay + 1;
      const offset = randomize
        ? Math.floor(Math.max(0, Math.min(0.999999999, random())) * spanDays)
        : Math.min(spanDays - 1, Math.floor(((slot + 0.5) / options.perPeriod) * spanDays));
      let dateDay = period.firstDay + offset;
      let active = state.filter((account) => account.openedDay <= dateDay);
      if (!active.length) {
        const nextOpening = state
          .map((account) => account.openedDay)
          .filter((openedDay) => openedDay > dateDay && openedDay <= Math.min(period.lastDay, endDay))
          .sort((a, b) => a - b)[0];
        if (nextOpening !== undefined) {
          dateDay = nextOpening;
          active = state.filter((account) => account.openedDay <= dateDay);
        }
      }
      if (!active.length || dateDay > todayDay) continue;

      const kinds = eligibleEventKinds(active, options.cadence);
      const availableKinds: EventKind[] = randomize && previousEventKind
        ? kinds.filter((kind) => kind !== previousEventKind)
        : kinds;
      const candidateKinds: EventKind[] = availableKinds.length ? availableKinds : kinds;
      const before = entries.length;
      const kind: EventKind | null = candidateKinds.length
        ? choose(candidateKinds, randomize, random, eventsGenerated)
        : null;
      const generated: boolean = kind ? applyEvent(kind, active, dateDay, eventsGenerated) : false;
      if (!generated) fallbackEvent(active, dateDay, eventsGenerated);
      if (entries.length > before) {
        eventsGenerated += 1;
        previousEventKind = generated && kind
          ? kind
          : EVENT_KIND_BY_ENTRY_TYPE[entries[before].eventType] || null;
      }
    }
  }

  return {
    entries,
    finalBalances: new Map(state.map((account) => [account.id, account.balanceCents])),
    eventsGenerated,
    periods: periods.length,
  };
}
