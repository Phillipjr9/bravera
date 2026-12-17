import { randomUUID } from "node:crypto";
import { ACCOUNT_BY_ID } from "./accounts.js";
import { isSimulatedHistoryTransaction } from "../src/utils/customerTransactionDisplay.js";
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

type DailySpendTransaction = Partial<Pick<Transaction, "name" | "description" | "category" | "method" | "reference">> & {
  amountCents: number;
  metadata?: { simulated?: unknown; generator?: unknown } | null;
};

export function customerDailyDebitSpendCents(transactions: readonly DailySpendTransaction[]): number {
  return transactions.reduce((spent, transaction) => {
    if (transaction.amountCents >= 0 || isSimulatedHistoryTransaction(transaction)) return spent;
    return spent + Math.abs(transaction.amountCents);
  }, 0);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export function validateOperation(operation: BankingOperation) {
  if (!["transfer", "deposit", "pay"].includes(operation.kind)) {
    return "Unsupported operation.";
  }
  if (!Number.isFinite(operation.amount) || operation.amount <= 0) {
    return "Enter an amount greater than zero.";
  }
  if (operation.amount > MAX_AMOUNT) {
    return "Transfers are capped at $50,000.";
  }
  if (!ACCOUNT_BY_ID[operation.sourceId]) {
    return "Unknown source account.";
  }
  if (operation.destinationId && !ACCOUNT_BY_ID[operation.destinationId]) {
    return "Unknown destination account.";
  }
  if (operation.kind !== "deposit" && operation.sourceId === operation.destinationId) {
    return "Choose two different accounts.";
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
    adjust(sourceId, amount);
    adjust(destinationId!, amount);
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
      accountId: destinationId!,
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
      name:
        kind === "transfer" && dest
          ? `TRANSFER TO ${dest.name.toUpperCase()}`
          : payee || "BILL PAYMENT",
      amount: -amount,
      date: now,
      description:
        kind === "transfer" && dest
          ? `INTERNAL TRANSFER TO ${dest.name.toUpperCase()}${freqSuffix}${memoNote}`
          : `BILL PAYMENT TO ${payee || "PAYEE"}${memoNote}`,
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
