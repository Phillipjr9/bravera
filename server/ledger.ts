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
  rail?: "billpay" | "zelle" | "wire";
  pending?: boolean;
  zelleRecipient?: string;
  reference: string;
};

const MAX_AMOUNT = 50_000;
const CREDIT_LIMITS: Record<string, number> = {
  "business-credit": 150_000,
  heloc: 60_000,
};
const DAILY_MOBILE_DEPOSIT_LIMIT = 5_000;
const DAILY_WIRE_LIMIT = 100_000;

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
  nowMs = Date.now(),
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
  if (operation.rail && !["billpay", "zelle", "wire"].includes(operation.rail)) return "Unsupported payment type.";
  if (operation.pending && operation.rail !== "zelle") return "Only a Zelle demo payment may be pending.";
  if (operation.rail && operation.kind === "transfer") return "External payment types cannot be internal transfers.";
  if (!ACCOUNT_BY_ID[operation.sourceId]) return "Unknown source account.";
  if (operation.destinationId && !ACCOUNT_BY_ID[operation.destinationId]) {
    return "Unknown destination account.";
  }
  if (operation.destinationId && operation.rail) return "External payment types cannot target an internal account.";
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
      return "Deposits must go to an eligible checking or savings account.";
    }
    if (operation.rail === "zelle") {
      if (!operation.payee?.trim() || operation.payee.length > 80) return "Enter a valid Zelle sender name.";
      if (!operation.zelleRecipient?.trim() || operation.zelleRecipient.length > 254) return "Enter a valid Zelle sender handle.";
    } else {
      if (operation.rail || operation.payee) return "A mobile deposit cannot include payment details.";
      const windowStart = nowMs - 24 * 60 * 60 * 1000;
      const depositedInWindow = currentLedger.transactions
        .filter((transaction) => transaction.method?.startsWith("Mobile Check Deposit") && transaction.status !== "Cancelled")
        .filter((transaction) => {
          if (!transaction.createdAt) {
            // The old ledger kept only a calendar date. Count the whole date if
            // it overlaps the rolling window, avoiding a limit bypass due to
            // missing intra-day timestamps during the data migration period.
            const firstIncludedDate = new Date(windowStart).toISOString().slice(0, 10);
            const today = new Date(nowMs).toISOString().slice(0, 10);
            return transaction.date >= firstIncludedDate && transaction.date <= today;
          }
          const timestamp = Date.parse(transaction.createdAt);
          return Number.isFinite(timestamp) && timestamp >= windowStart && timestamp <= nowMs;
        })
        .reduce((total, transaction) => total + Math.max(0, transaction.amount), 0);
      if (depositedInWindow + operation.amount > DAILY_MOBILE_DEPOSIT_LIMIT) return "The $5,000 rolling 24-hour mobile deposit limit would be exceeded.";
    }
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
    if (source.kind !== "deposit" || !source.canSpend) return "Payments must be sent from an eligible deposit account.";
    if (destination && destination.kind !== "credit" && destination.kind !== "loan") return "A payment can only target a loan or credit account.";
    if (!destination && (typeof operation.payee !== "string" || !operation.payee.trim())) return "Enter a payment recipient.";
    if (operation.payee && operation.payee.length > 80) return "Recipient name must be 80 characters or fewer.";
    if (operation.rail === "zelle" && (!operation.zelleRecipient?.trim() || operation.zelleRecipient.length > 254)) return "Enter a valid Zelle recipient handle.";
    if (operation.rail !== "zelle" && operation.zelleRecipient) return "Unexpected Zelle recipient details.";
    if (operation.rail === "wire") {
      if (!operation.payee?.startsWith("WIRE OUT — ")) return "Enter a wire beneficiary.";
      const today = new Date(nowMs).toISOString().slice(0, 10);
      const dailyTotal = currentLedger.transactions
        .filter((transaction) => transaction.category === "Wire" && transaction.date === today && transaction.status !== "Cancelled")
        .reduce((total, transaction) => total + Math.abs(transaction.amount), 0);
      if (dailyTotal + operation.amount > DAILY_WIRE_LIMIT) return "The $100,000 daily wire limit would be exceeded.";
    }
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
  const createdAt = new Date().toISOString();
  const now = createdAt.slice(0, 10);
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
    const incomingZelle = operation.rail === "zelle";
    items.push({
      id,
      accountId: sourceId,
      name: incomingZelle ? `ZELLE FROM ${operation.payee!.toUpperCase()}` : "MOBILE DEPOSIT",
      amount,
      date: now,
      createdAt,
      description: incomingZelle
        ? `ZELLE PAYMENT RECEIVED FROM ${operation.payee!.toUpperCase()} (${operation.zelleRecipient})${memoNote}`
        : "MOBILE CHECK DEPOSIT • BRAVERA BANK",
      category: incomingZelle ? "Zelle®" : "Deposit",
      status: "Posted",
      method: incomingZelle ? "Zelle® P2P (simulated)" : "Mobile Check Deposit (simulated)",
      reference,
      ...(incomingZelle ? { zelleRecipient: operation.zelleRecipient } : {}),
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
      createdAt,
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
      createdAt,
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
      createdAt,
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
      createdAt,
      description: `PAYMENT RECEIVED FROM ${src.name.toUpperCase()} X${src.number}${memoNote}`,
      category: dest.type === "mortgages" ? "Mortgage Payment" : "Payment",
      status: "Posted",
      method: "Internal Payment",
      reference,
    });
  } else {
    adjust(sourceId, -amount);
    const isZelle = kind === "pay" && operation.rail === "zelle";
    const isWire = kind === "pay" && operation.rail === "wire";
    items.push({
      id,
      accountId: sourceId,
      name: kind === "transfer" ? `TRANSFER TO ${dest!.name.toUpperCase()}` : isZelle ? `ZELLE TO ${payee!.trim().toUpperCase()}` : payee!.trim(),
      amount: -amount,
      date: now,
      createdAt,
      description: kind === "transfer"
        ? `INTERNAL TRANSFER TO ${dest!.name.toUpperCase()}${freqSuffix}${memoNote}`
        : isZelle
          ? `ZELLE PAYMENT TO ${payee!.trim().toUpperCase()} (${operation.zelleRecipient})${memoNote}`
          : isWire
            ? `${payee!.trim()}${memoNote}`
            : `BILL PAYMENT TO ${payee!.trim()}${memoNote}`,
      category: kind === "transfer" ? "Transfer" : isZelle ? "Zelle®" : isWire ? "Wire" : "Bill Pay",
      status: isZelle && operation.pending ? "Pending" : "Posted",
      method: kind === "transfer" ? "Internal Transfer" : isZelle ? "Zelle® P2P (simulated)" : isWire ? "Fedwire (simulated)" : "Simulated Bill Pay",
      reference,
      ...(isZelle ? { cancellableZelle: Boolean(operation.pending), zelleRecipient: operation.zelleRecipient } : {}),
    });
    if (kind === "transfer" && dest) {
      adjust(dest.id, amount);
      items.push({
        id: `${id}-credit`,
        accountId: dest.id,
        name: `TRANSFER FROM ${src.name.toUpperCase()}`,
        amount,
        date: now,
        createdAt,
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
