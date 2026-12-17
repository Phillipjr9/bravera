import type { Transaction } from "../data/mobileBanking.js";

const STAFF_FUNDING_LABEL = /\bstaff\s+funding\b/i;
const SIMULATED_HISTORY_MARKER = /\bsimulated(?:\s+activity)?\b/i;
const CUSTOMER_HIDDEN_LABEL = /\bstaff\s+(?:funding|adjustment|entry)\b|\bsimulated(?:\s+activity)?\b/i;
const SIMULATED_HISTORY_REFERENCE = /^sim-/i;
const STAFF_FUNDING_DESCRIPTION = /^positive balance credit posted by authorized staff$/i;
const GENERATED_DESCRIPTION_REWRITES: Array<[RegExp, string]> = [
  [/^Payroll credit to\b/i, "Income credited to"],
  [/^Transfer between\b/i, "Between"],
  [/^(?:Card payment|Loan payment) from\b/i, "From"],
  [/^Interest earned by\b/i, "Earned by"],
  [/^Incoming transfer to\b/i, "Added to"],
  [/^Withdrawal from\b/i, "From"],
  [/^Investment movement in\b/i, "Portfolio movement in"],
  [/^Property tax disbursement for\b/i, "Paid from"],
  [/^Escrow deposit (?:for|to)\b/i, "Added to"],
  [/^Interest charged on\b/i, "Charged on"],
  [/^Principal payment on\b/i, "Applied to"],
  [/^Refund to\b/i, "Returned to"],
  [/^Dividend for\b/i, "Reinvested in"],
];

/**
 * Replace internal ledger labels in text shown to customers. This is a view-only
 * transform: it returns display text and never changes the saved transaction.
 */
export function normalizeCustomerTransactionText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\bstaff\s+funding\b/gi, "Account credit")
    .replace(/\bstaff\s+(?:adjustment|entry)\b/gi, "Account adjustment")
    .replace(/\bsimulated(?:\s+activity)?\b/gi, "")
    .replace(/(?:\s*[·•|:;—–-]\s*){2,}/g, " · ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[·•|:;—–-]+|[·•|:;—–-]+$/g, "")
    .trim();
}

function simplifyGeneratedTransactionDetails(name: string, description: string): string {
  let details = normalizeCustomerTransactionText(description);
  for (const [pattern, replacement] of GENERATED_DESCRIPTION_REWRITES) {
    if (pattern.test(details)) return details.replace(pattern, replacement);
  }

  const title = normalizeCustomerTransactionText(name);
  if (title && details.toLowerCase().startsWith(`${title.toLowerCase()} `)) {
    details = details.slice(title.length).trim();
  }
  return details;
}

type SimulatedHistoryCandidate = Partial<Pick<Transaction, "name" | "description" | "category" | "method" | "reference">> & {
  metadata?: { simulated?: unknown; generator?: unknown; eventType?: unknown; originalLogoId?: unknown } | null;
};

/**
 * True for transactions explicitly marked or labeled as simulated. A generator
 * tag alone is not sufficient: real staff-posted history can carry generator
 * metadata too.
 */
export function isSimulatedHistoryTransaction(transaction: SimulatedHistoryCandidate): boolean {
  if (
    transaction.metadata?.simulated === true
    || transaction.metadata?.simulated === "true"
  ) return true;
  return [transaction.name, transaction.description, transaction.category, transaction.method, transaction.reference]
    .some((value) => SIMULATED_HISTORY_MARKER.test(value || ""))
    || SIMULATED_HISTORY_REFERENCE.test(transaction.reference || "");
}

const CUSTOMER_VISIBLE_GENERATED_EVENT_TYPES = new Set([
  "card_purchase",
  "card_refund",
  "checking_purchase",
  "payroll",
  "atm_withdrawal",
  "cash_deposit",
  "bill_payment",
  "internal_transfer",
  "card_payment",
  "savings_interest",
  "savings_transfer_in",
  "savings_withdrawal",
]);

/** Generated everyday banking rows affect account balances, so customers need to see them. */
export function isCustomerVisibleGeneratedHistoryTransaction(transaction: SimulatedHistoryCandidate): boolean {
  return (transaction.metadata?.simulated === true || transaction.metadata?.simulated === "true")
    && transaction.metadata?.generator === "staff-history-v1"
    && CUSTOMER_VISIBLE_GENERATED_EVENT_TYPES.has(String(transaction.metadata?.eventType || ""));
}

export function withoutSimulatedHistoryTransactions<T extends SimulatedHistoryCandidate>(transactions: readonly T[]): T[] {
  return transactions.filter((transaction) =>
    !isSimulatedHistoryTransaction(transaction) || isCustomerVisibleGeneratedHistoryTransaction(transaction),
  );
}

/** Build a customer-safe display copy while preserving the underlying ledger row. */
export function toCustomerFacingTransaction(transaction: Transaction & SimulatedHistoryCandidate): Transaction {
  const originalFields = [
    transaction.name,
    transaction.description,
    transaction.category,
    transaction.method,
  ];
  const isStaffFunding = originalFields.some((value) => STAFF_FUNDING_LABEL.test(value || ""));
  const isGeneratedHistory = originalFields.some((value) => SIMULATED_HISTORY_MARKER.test(value || ""));
  const categoryHasInternalLabel = CUSTOMER_HIDDEN_LABEL.test(transaction.category || "");
  const methodHasInternalLabel = CUSTOMER_HIDDEN_LABEL.test(transaction.method || "");
  const referenceHasInternalLabel = CUSTOMER_HIDDEN_LABEL.test(transaction.reference || "");
  let displayName = normalizeCustomerTransactionText(transaction.name)
    || (isStaffFunding ? "Account credit" : "Account activity");
  if (transaction.metadata?.generator === "staff-history-v1") {
    const legacyMerchantName: Array<[RegExp, string]> = [
      [/^Grocery Store Purchase$/i, "Instacart"],
      [/^Gas Station Purchase$/i, "Shell"],
      [/^Coffee Shop Purchase$/i, "Starbucks"],
      [/^Restaurant Purchase$/i, "McDonald's"],
      [/^Public Transit Fare$/i, "Lyft"],
      [/^Retail Store Purchase$/i, "Target"],
      [/^Online Purchase$/i, "PayPal"],
    ];
    const match = legacyMerchantName.find(([pattern]) => pattern.test(displayName));
    if (match) displayName = match[1];
  }
  const description = isStaffFunding && STAFF_FUNDING_DESCRIPTION.test(transaction.description)
    ? "Account credit"
    : isGeneratedHistory
      ? simplifyGeneratedTransactionDetails(transaction.name, transaction.description)
      : normalizeCustomerTransactionText(transaction.description);

  return {
    ...transaction,
    name: displayName,
    description,
    ...(transaction.category !== undefined
      ? { category: categoryHasInternalLabel ? "Other" : normalizeCustomerTransactionText(transaction.category) || "Other" }
      : {}),
    ...(transaction.method !== undefined
      ? { method: methodHasInternalLabel ? undefined : normalizeCustomerTransactionText(transaction.method) || undefined }
      : {}),
    ...(transaction.reference !== undefined
      ? { reference: referenceHasInternalLabel ? undefined : normalizeCustomerTransactionText(transaction.reference) || undefined }
      : {}),
  };
}
