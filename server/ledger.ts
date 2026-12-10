import { randomUUID } from "node:crypto";
import { ACCOUNT_BY_ID } from "./accounts.js";
import type { Transaction, Ledger } from "./store.js";

export type BankingOperation = {
  kind: "transfer" | "deposit" | "pay";
  sourceId: string;
  destinationId?: string;
  amount: number;
  payee?: string;
  memo?: string;
  frequency?: "One-time" | "Weekly" | "Monthly";
  reference: string;
};

const MAX_AMOUNT = 50_000;
const CREDIT_LIMITS: Record<string, number> = {
  "business-credit": 150_000,
  heloc: 60_000,
};
const DAILY_MOBILE_DEPOSIT_LIMIT = 5_000;

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function isMoney(value: number) {
  return Number.isFinite(value) && value > 0 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
}

/** Available funds for debiting, including only the configured part of a credit line. */
export function debitAvailable(accountId: string, ledger: Ledger) {
  const account = ACCOUNT_BY_ID[accountId];
  if (!account) return 0;
  const balance = roundMoney(account.balance + (ledger.adjustments[accountId] || 0));
  if (account.kind === "deposit" && account.canSpend) return Math.max(0, balance);
  if (account.kind === "credit" && CREDIT_LIMITS[accountId]) {
    return Math.max(0, roundMoney(CREDIT_LIMITS[accountId] - balance));
  }
  return 0;
}

export function validateOperation(
  operation: BankingOperation,
  currentLedger: Ledger = { adjustments: {}, transactions: [] },
) {
  if (!operation || typeof operation !== "object") return "Invalid operation.";
  if (!["transfer", "deposit", "pay"].includes(operation.kind)) {
    return "Unsupported operation.";
  }
  if (!isMoney(operation.amount)) {
    return "Enter a positive amount in cents (for example, 12.34).";
  }
  if (operation.amount > MAX_AMOUNT) {
    return "Transfers are capped at $50,000.";
  }
  if (!ACCOUNT_BY_ID[operation.sourceId]) return "Unknown source account.";
  if (operation.destinationId && !ACCOUNT_BY_ID[operation.destinationId]) {
    return "Unknown destination account.";
  }
  if (typeof operation.reference !== "string" || !operation.reference.trim() || operation.reference.length > 80) {
    return "Enter a valid transaction reference.";
  }
  if (operation.memo !== undefined && (typeof operation.memo !== "string" || operation.memo.length > 140)) {
    return "Memo must be 140 characters or fewer.";
  }
  if (operation.frequency !== undefined && !["One-time", "Weekly", "Monthly"].includes(operation.frequency)) {
    return "Choose a supported payment frequency.";
  }

  const source = ACCOUNT_BY_ID[operation.sourceId];
  const destination = operation.destinationId ? ACCOUNT_BY_ID[operation.destinationId] : undefined;
  if (operation.kind === "deposit") {
    if (source.kind !== "deposit" || !source.canSpend || destination) {
      return "Mobile deposits must go to an eligible checking or savings account.";
    }
    if (operation.payee) return "A deposit cannot include a payee.";
    const today = new Date().toISOString().slice(0, 10);
    const dayTotal = currentLedger.transactions
      .filter((transaction) => transaction.method === "Mobile Check Deposit" && transaction.date === today && transaction.status !== "Cancelled")
      .reduce((total, transaction) => total + transaction.amount, 0);
    if (dayTotal + operation.amount > DAILY_MOBILE_DEPOSIT_LIMIT) return "The $5,000 daily mobile deposit limit would be exceeded.";
  } else if (operation.kind === "transfer") {
    if (!destination) return "Choose a destination account.";
    if (source.id === destination.id) return "Choose two different accounts.";
    if (source.kind === "deposit" && !source.canSpend) return "This account cannot send transfers.";
    if (source.kind === "credit" && !CREDIT_LIMITS[source.id]) return "This credit account cannot fund a transfer.";
    if (source.kind !== "deposit" && source.kind !== "credit") return "This account cannot fund a transfer.";
    if (source.kind === "credit" && destination.kind !== "deposit") return "Credit line advances can only go to an eligible deposit account.";
    if (destination.kind === "deposit" && !destination.canSpend) return "This destination cannot receive transfers.";
    if (destination.kind === "credit" && !CREDIT_LIMITS[destination.id] && destination.type !== "credit-cards") return "This destination cannot receive a payment.";
    if (destination.kind !== "deposit" && destination.kind !== "credit" && destination.kind !== "loan") return "This destination cannot receive a payment.";
    if (operation.payee) return "Internal transfers cannot include an external payee.";
  } else {
    if (source.kind !== "deposit" || !source.canSpend) return "Bill payments must be sent from an eligible deposit account.";
    if (destination && destination.kind !== "credit" && destination.kind !== "loan") return "A bill payment can only target a loan or credit account.";
    if (!destination && (typeof operation.payee !== "string" || !operation.payee.trim())) return "Enter a bill payee.";
    if (operation.payee && operation.payee.length > 80) return "Payee name must be 80 characters or fewer.";
  }
  return null;
}

export function applyOperation(current: Ledger, operation: BankingOperation): Ledger {
  const {
    kind,
    sourceId,
    destinationId,
    amount,
    payee,
    memo,
    frequency,
    reference,
  } = operation;
  const now = new Date().toISOString().slice(0, 10);
  const id = `txn-${randomUUID()}`;
  const src = ACCOUNT_BY_ID[sourceId];
  const dest = destinationId ? ACCOUNT_BY_ID[destinationId] : undefined;
  const freqSuffix =
    frequency === "Monthly" ? " (MONTHLY)" : frequency === "Weekly" ? " (WEEKLY)" : "";
  const memoNote = memo ? ` • ${memo}` : "";
  const adjustments = { ...current.adjustments };
  const items: Transaction[] = [];
  const adjust = (accountId: string, delta: number) => {
    adjustments[accountId] = roundMoney((adjustments[accountId] || 0) + delta);
  };

  if (kind === "deposit") {
    adjust(sourceId, amount);
    items.push({
      id,
      accountId: sourceId,
      name: "MOBILE DEPOSIT",
      amount,
      date: now,
      description: "MOBILE CHECK DEPOSIT • BRAVERA BANK",
      category: "Deposit",
      status: "Posted",
      method: "Mobile Check Deposit",
      reference,
    });
  } else if (kind === "transfer" && src.kind === "credit" && dest) {
    // Drawing on a credit line increases the outstanding liability and funds the deposit account.
    adjust(sourceId, amount);
    adjust(dest.id, amount);
    items.push({
      id,
      accountId: sourceId,
      name: `ADVANCE TO ${dest.name.toUpperCase()}`,
      amount: -amount,
      date: now,
      description: `CREDIT LINE DRAW TO ${dest.name.toUpperCase()}${freqSuffix}${memoNote}`,
      category: "Credit Advance",
      status: "Posted",
      method: "Internal Advance",
      reference,
    });
    items.push({
      id: `${id}-credit`,
      accountId: dest.id,
      name: `DRAW FROM ${src.name.toUpperCase()}`,
      amount,
      date: now,
      description: `CREDIT LINE ADVANCE FROM ${src.name.toUpperCase()}${memoNote}`,
      category: "Transfer",
      status: "Posted",
      method: "Internal Transfer",
      reference,
    });
  } else if (dest && (dest.kind === "credit" || dest.kind === "loan")) {
    adjust(sourceId, -amount);
    adjust(dest.id, -amount);
    items.push({
      id,
      accountId: sourceId,
      name: `PAYMENT TO ${dest.name.toUpperCase()}`,
      amount: -amount,
      date: now,
      description: `INTERNAL PAYMENT TO ${dest.name.toUpperCase()} X${dest.number}${freqSuffix}${memoNote}`,
      category: dest.type === "mortgages" ? "Mortgage Payment" : "Loan Payment",
      status: "Posted",
      method: "Internal Payment",
      reference,
    });
    items.push({
      id: `${id}-credit`,
      accountId: dest.id,
      name: `PAYMENT FROM ${src.name.toUpperCase()}`,
      amount,
      date: now,
      description: `PAYMENT RECEIVED FROM ${src.name.toUpperCase()} X${src.number}${memoNote}`,
      category: dest.type === "mortgages" ? "Mortgage Payment" : "Payment",
      status: "Posted",
      method: "Internal Payment",
      reference,
    });
  } else {
    adjust(sourceId, -amount);
    items.push({
      id,
      accountId: sourceId,
      name: kind === "transfer" ? `TRANSFER TO ${dest!.name.toUpperCase()}` : payee!.trim(),
      amount: -amount,
      date: now,
      description:
        kind === "transfer"
          ? `INTERNAL TRANSFER TO ${dest!.name.toUpperCase()}${freqSuffix}${memoNote}`
          : `BILL PAYMENT TO ${payee!.trim()}${memoNote}`,
      category: kind === "transfer" ? "Transfer" : "Bill Pay",
      status: "Posted",
      method: kind === "transfer" ? "Internal Transfer" : "ACH Bill Pay",
      reference,
    });
    if (kind === "transfer" && dest) {
      adjust(dest.id, amount);
      items.push({
        id: `${id}-credit`,
        accountId: dest.id,
        name: `TRANSFER FROM ${src.name.toUpperCase()}`,
        amount,
        date: now,
        description: `INTERNAL TRANSFER FROM ${src.name.toUpperCase()}${freqSuffix}${memoNote}`,
        category: "Transfer",
        status: "Posted",
        method: "Internal Transfer",
        reference,
      });
    }
  }

  return { adjustments, transactions: [...items, ...current.transactions] };
}

export function availableBalance(accountId: string, ledger: Ledger) {
  const seed = ACCOUNT_BY_ID[accountId];
  if (!seed) return 0;
  return Math.max(0, roundMoney(seed.balance + (ledger.adjustments[accountId] || 0)));
}
