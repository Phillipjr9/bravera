/**
 * Admin-domain types and empty defaults.
 * Live customer, transaction, case, audit, and product configuration data must
 * come from the authenticated admin API; this module intentionally seeds none.
 */
export type AdminRole = "super_admin" | "limited_admin" | "compliance" | "teller";

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Full Administrator",
  limited_admin: "Admin",
  compliance: "Compliance Officer",
  teller: "Branch Teller",
};

export const ROLE_CAPABILITIES: Record<AdminRole, string[]> = {
  super_admin: ["View all customers and accounts", "Investigate and escalate AML flags", "File and dismiss review cases", "Freeze cards", "Change product limits and fee schedule", "Restrict or reinstate customer access", "Set customer PIN", "View and export the audit log"],
  compliance: ["View all customers and accounts", "Investigate and escalate AML flags", "File and dismiss review cases", "View and export the audit log"],
  teller: ["View customer directory", "View flagged transactions", "Add internal notes"],
  limited_admin: ["View all customers and accounts", "Investigate and escalate AML flags", "View and export the audit log"],
};

export function roleCan(role: AdminRole, capability: string) {
  return ROLE_CAPABILITIES[role].includes(capability);
}

export const DESTRUCTIVE_ACTIONS = ["Freeze cards", "Change product limits and fee schedule", "Restrict or reinstate customer access"];

export type Customer = {
  id: string; name: string; email: string; phone: string; city: string;
  state: "ND" | "MT" | "MN"; kyc: "verified" | "pending" | "expired";
  riskTier: "low" | "medium" | "high"; accountsCount: number; totalDeposits: number;
  openSince: string; lastActivity: string; status: "active" | "restricted" | "dormant"; advisor: string;
};
export const CUSTOMERS: Customer[] = [];
export const CUSTOMER_BY_ID: Record<string, Customer> = {};
export const CUSTOMER_ACCOUNT_IDS: Record<string, string[]> = {};

export type FlagType = "structuring" | "velocity" | "high_risk_geo" | "card_testing" | "unusual_amount" | "zelle_abuse";
export const FLAG_TYPE_LABELS: Record<FlagType, string> = {
  structuring: "Structuring", velocity: "Transaction velocity", high_risk_geo: "High-risk geography",
  card_testing: "Card testing", unusual_amount: "Unusual amount", zelle_abuse: "Zelle® in-and-out",
};
export type CaseNote = { id: string; author: string; at: string; text: string; action?: string };
export type AmlFlag = {
  id: string; customerId: string; customerName: string; type: FlagType;
  severity: "low" | "medium" | "high"; description: string; amount: number; txIds: string[];
  detectedAt: string; status: "open" | "investigating" | "escalated" | "dismissed";
  assignee: string; typologyNote: string; notes: CaseNote[];
  sar?: { filedAt: string; dueDate: string; narrative: string; filedBy: string };
};
export const SAR_FILING_DAYS = 30;
export const STAFF_MEMBERS = ["Unassigned"];
export function sarDeadline(detectedAt: string) {
  const date = new Date(`${detectedAt}T12:00:00`);
  date.setDate(date.getDate() + SAR_FILING_DAYS);
  return date.toISOString().slice(0, 10);
}
export function caseDaysRemaining(detectedAt: string) {
  const deadline = new Date(`${sarDeadline(detectedAt)}T12:00:00`);
  return Math.ceil((deadline.getTime() - Date.now()) / 86_400_000);
}
export const AML_FLAGS: AmlFlag[] = [];

export type Transaction = {
  id: string; accountId: string; name: string; amount: number; date: string; description: string;
  category?: string; status?: "Posted" | "Pending" | "Cancelled"; method?: string; reference?: string;
};
export const ADMIN_TRANSACTIONS: Transaction[] = [];
export const ALL_ADMIN_TXNS: Transaction[] = [];

export type LimitKey = "zelleDaily" | "mobileDepositDaily" | "overdraftFee" | "stopPaymentFee" | "dailyAtmWithdrawal";
export type LimitConfig = Partial<Record<LimitKey, number>>;
export const LIMIT_LABELS: Record<LimitKey, { label: string; unit: string; hint: string }> = {
  zelleDaily: { label: "Zelle® daily send limit", unit: "USD", hint: "Per customer, across all enrolled contacts" },
  mobileDepositDaily: { label: "Mobile check deposit daily limit", unit: "USD", hint: "Rolling 24-hour aggregate per customer" },
  dailyAtmWithdrawal: { label: "Daily ATM withdrawal limit", unit: "USD", hint: "Per debit card" },
  overdraftFee: { label: "Overdraft / NSF fee per item", unit: "USD", hint: "Charged per paid or returned item" },
  stopPaymentFee: { label: "Stop payment order fee", unit: "USD", hint: "Per order, effective 6 months" },
};
/** Limits and fees are intentionally unset until loaded from the authorized product configuration API. */
export const DEFAULT_LIMITS: LimitConfig = {};

export type AuditEntry = { id: string; actor: string; role: AdminRole; action: string; target: string; detail: string; at: string };
export const SEED_AUDIT: AuditEntry[] = [];

export function portfolioSummary(
  accounts: { id: string; kind: string }[],
  balance: (id: string) => number,
  transactions: Transaction[] = [],
  flags: AmlFlag[] = [],
  customers: Customer[] = [],
) {
  const deposits = accounts.filter((account) => account.kind === "deposit").reduce((sum, account) => sum + balance(account.id), 0);
  const wealth = accounts.filter((account) => account.kind === "wealth").reduce((sum, account) => sum + balance(account.id), 0);
  const loans = accounts.filter((account) => account.kind === "loan").reduce((sum, account) => sum + balance(account.id), 0);
  const credit = accounts.filter((account) => account.kind === "credit").reduce((sum, account) => sum + balance(account.id), 0);
  const escrow = accounts.filter((account) => account.kind === "escrow").reduce((sum, account) => sum + balance(account.id), 0);
  const today = new Date().toISOString().slice(0, 10);
  const volumeToday = transactions.filter((transaction) => transaction.date === today).reduce((sum, transaction) => sum + Math.abs(transaction.amount), 0);
  return {
    deposits, wealth, loans, credit, escrow, totalAssets: deposits + wealth,
    totalLiabilities: loans + credit, volumeToday,
    openFlags: flags.filter((flag) => flag.status !== "dismissed").length,
    highFlags: flags.filter((flag) => flag.severity === "high" && flag.status !== "dismissed").length,
    kycPending: customers.filter((customer) => customer.kyc !== "verified").length,
    restricted: customers.filter((customer) => customer.status === "restricted").length,
  };
}
