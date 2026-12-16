import { SAMPLE_TRANSACTIONS, ACCOUNTS, type Transaction } from "./mobileBanking";

/* ================================================================== */
/*  Internal staff console — FICTIONAL operational data only.          */
/*  No real customer records exist in this build.                      */
/* ================================================================== */

export type AdminRole = "super_admin" | "limited_admin" | "compliance" | "teller";

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Full Administrator",
  limited_admin: "Admin",
  compliance: "Compliance Officer",
  teller: "Branch Teller",
};

/** Staff capabilities reflect the server-enforced role and customer-scope checks. */
export const ROLE_CAPABILITIES: Record<AdminRole, string[]> = {
  super_admin: [
    "View and manage all customers and accounts",
    "Edit profiles and reset customer passwords",
    "Open, fund, and manage customer accounts and history",
    "Correct or remove transactions and issue dispute refunds",
    "Restrict, reinstate, or delete customers",
    "Reassign customer ownership and manage staff roles",
    "Investigate and dismiss review cases",
    "Freeze or reissue cards",
    "Change product limits and fee schedule",
    "Change global customer-support contacts",
    "View and export the audit log",
  ],
  compliance: [
    "Investigate and escalate AML flags",
    "Create and dismiss review cases",
    "View and export the audit log",
  ],
  teller: [
    "View flagged transactions",
    "Add internal case notes",
  ],
  limited_admin: [
    "View and manage assigned customers and accounts",
    "Edit customer profiles and reset passwords in assigned scope",
    "Open, fund, and manage accounts and history in assigned scope",
    "Correct or remove transactions and refund disputes in assigned scope",
    "Restrict, reinstate, or delete assigned customers",
    "Investigate and dismiss review cases",
    "Freeze or reissue cards in assigned scope",
    "Change product limits and fee schedule",
    "View and export the audit log",
  ],
};

export function roleCan(role: AdminRole, capability: string) {
  return ROLE_CAPABILITIES[role].includes(capability);
}

export const DESTRUCTIVE_ACTIONS = [
  "Freeze or reissue cards",
  "Change product limits and fee schedule",
  "Restrict or reinstate customer access",
];

export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  state: "ND" | "MT" | "MN";
  kyc: "verified" | "pending" | "expired";
  riskTier: "low" | "medium" | "high";
  accountsCount: number;
  totalDeposits: number;
  openSince: string;
  lastActivity: string;
  status: "active" | "restricted" | "dormant";
  advisor: string;
};

export const CUSTOMERS: Customer[] = [
  { id: "c-1", name: "Michael Anderson", email: "michael.anderson@example.com", phone: "(701) 555-0148", city: "Dickinson", state: "ND", kyc: "verified", riskTier: "low", accountsCount: 6, totalDeposits: 34250, openSince: "2019-03-14", lastActivity: "2024-11-25", status: "active", advisor: "K. Boehm" },
  { id: "c-2", name: "Dakota Ag & Home LLC", email: "ops@dakotaag.example.com", phone: "(701) 555-0172", city: "Carrington", state: "ND", kyc: "verified", riskTier: "medium", accountsCount: 3, totalDeposits: 134556, openSince: "2017-08-02", lastActivity: "2024-11-25", status: "active", advisor: "T. Riedel" },
  { id: "c-3", name: "Sarah Miller", email: "sarah.miller@example.com", phone: "(701) 555-0119", city: "Bismarck", state: "ND", kyc: "verified", riskTier: "low", accountsCount: 2, totalDeposits: 8720, openSince: "2021-11-19", lastActivity: "2024-11-24", status: "active", advisor: "K. Boehm" },
  { id: "c-4", name: "J. Nguyen", email: "j.nguyen@example.com", phone: "(701) 555-0192", city: "Fargo", state: "ND", kyc: "pending", riskTier: "high", accountsCount: 2, totalDeposits: 24890, openSince: "2024-09-30", lastActivity: "2024-11-25", status: "active", advisor: "T. Riedel" },
  { id: "c-5", name: "Alex Rivera", email: "alex.rivera@example.com", phone: "(701) 555-0155", city: "Minot", state: "ND", kyc: "expired", riskTier: "medium", accountsCount: 1, totalDeposits: 1140, openSince: "2020-05-08", lastActivity: "2024-11-12", status: "dormant", advisor: "K. Boehm" },
  { id: "c-6", name: "Prairie Trails Farms Inc", email: "ap@prairietrails.example.com", phone: "(406) 555-0138", city: "Billings", state: "MT", kyc: "verified", riskTier: "medium", accountsCount: 4, totalDeposits: 268400, openSince: "2015-04-22", lastActivity: "2024-11-25", status: "active", advisor: "D. Volk" },
  { id: "c-7", name: "Loretta Vance", email: "loretta.vance@example.com", phone: "(320) 555-0164", city: "Kerkhoven", state: "MN", kyc: "verified", riskTier: "low", accountsCount: 3, totalDeposits: 41260, openSince: "2012-01-11", lastActivity: "2024-11-21", status: "active", advisor: "D. Volk" },
  { id: "c-8", name: "Red River Metals Co", email: "ar@redrivermetals.example.com", phone: "(701) 555-0102", city: "West Fargo", state: "ND", kyc: "verified", riskTier: "high", accountsCount: 3, totalDeposits: 96500, openSince: "2023-02-17", lastActivity: "2024-11-25", status: "restricted", advisor: "T. Riedel" },
];

export const CUSTOMER_BY_ID = Object.fromEntries(
  CUSTOMERS.map((c) => [c.id, c]),
) as Record<string, Customer>;

/** Maps accounts to a customer so the console can show holdings. */
export const CUSTOMER_ACCOUNT_IDS: Record<string, string[]> = {
  "c-1": ["checking", "savings", "high-yield", "vacation", "rewards-card", "auto-loan"],
  "c-2": ["business", "business-savings", "business-credit"],
  "c-3": ["savings", "mortgage"],
  "c-4": ["private-checking", "portfolio"],
  "c-5": ["checking"],
  "c-6": ["business", "business-savings", "heloc", "business-card"],
  "c-7": ["savings", "personal-loan", "escrow"],
  "c-8": ["business", "business-credit", "business-card"],
};

/* ================================================================== */
/*  AML / BSA transaction monitoring                                   */
/* ================================================================== */

export type FlagType =
  | "structuring"
  | "velocity"
  | "high_risk_geo"
  | "card_testing"
  | "unusual_amount"
  | "zelle_abuse";

export const FLAG_TYPE_LABELS: Record<FlagType, string> = {
  structuring: "Structuring",
  velocity: "Transaction velocity",
  high_risk_geo: "High-risk geography",
  card_testing: "Card testing",
  unusual_amount: "Unusual amount",
  zelle_abuse: "Zelle® in-and-out",
};

export type AmlFlag = {
  id: string;
  customerId: string;
  customerName: string;
  type: FlagType;
  severity: "low" | "medium" | "high";
  description: string;
  amount: number;
  txIds: string[];
  detectedAt: string;
  status: "open" | "investigating" | "escalated" | "dismissed";
  assignee: string;
  typologyNote: string;
  notes: CaseNote[];
  sar?: {
    filedAt: string;
    dueDate: string;
    narrative: string;
    filedBy: string;
  };
};

export type CaseNote = {
  id: string;
  author: string;
  at: string;
  text: string;
  /** Whether the note changed the case status. */
  action?: string;
};

export const SAR_FILING_DAYS = 30;

export const STAFF_MEMBERS = [
  "T. Riedel", "D. Volk", "K. Boehm", "Compliance", "Unassigned",
];

export function sarDeadline(detectedAt: string) {
  const d = new Date(`${detectedAt}T12:00:00`);
  d.setDate(d.getDate() + SAR_FILING_DAYS);
  return d.toISOString().slice(0, 10);
}

export function caseDaysRemaining(detectedAt: string) {
  const deadline = new Date(`${sarDeadline(detectedAt)}T12:00:00`);
  return Math.ceil((deadline.getTime() - Date.now()) / 86_400_000);
}

/** Classic AML typologies used for the sample review queue. */
export const AML_FLAGS: AmlFlag[] = [
  {
    id: "f-1", customerId: "c-4", customerName: "J. Nguyen", type: "structuring",
    severity: "high",
    description:
      "Four cash deposits of $9,200-$9,850 across four consecutive business days at three different branches. Aggregate $37,410 in 96 hours, each below the $10,000 CTR threshold.",
    amount: 37410, txIds: ["aml-1", "aml-2", "aml-3", "aml-4"],
    detectedAt: "2024-11-25", status: "open", assignee: "Unassigned",
    typologyNote:
      "Pattern consistent with structuring under 31 CFR 1010.313. Multiple-branch depositing across consecutive days is a recognized indicator of deliberate CTR avoidance.",
    notes: [{ id: "n-f-1", author: "T. Riedel", at: "2024-11-25T09:30", text: "Branch staff confirmed the deposits were cash proceeds from three separate equipment sales. Requesting the sales invoices before clearance."}],
      },
  {
    id: "f-2", customerId: "c-8", customerName: "Red River Metals Co", type: "velocity",
    severity: "high",
    description:
      "Twelve card-present authorizations in 118 minutes across three states, four of which were declines followed by approvals at lower amounts.",
    amount: 8214, txIds: ["aml-5", "aml-6"],
    detectedAt: "2024-11-25", status: "investigating", assignee: "T. Riedel",
    typologyNote:
      "Rapid geographic impossibility plus decline-then-lower-amount behaviour is characteristic of a compromised card being validated before resale.",
    notes: [{ id: "n-f-2", author: "T. Riedel", at: "2024-11-25T09:20", text: "Cardholder reached by phone. Confirmed travel to Minneapolis the same day. Card remains active pending the multi-state authorization review.", action: "investigating"}],
      },
  {
    id: "f-3", customerId: "c-8", customerName: "Red River Metals Co", type: "high_risk_geo",
    severity: "medium",
    description:
      "Card-present authorization originated from a jurisdiction on the FATF grey list while the same card was used in North Dakota 40 minutes earlier.",
    amount: 1980, txIds: ["aml-7"],
    detectedAt: "2024-11-24", status: "open", assignee: "Unassigned",
    typologyNote:
      "Geographic impossibility paired with a high-risk jurisdiction warrants confirmation with the cardholder before clearance.",
    notes: [{ id: "n-f-3", author: "Compliance", at: "2024-11-24T16:40", text: "Awaiting cardholder confirmation on the offshore authorization. No callback completed yet."}],
      },
  {
    id: "f-4", customerId: "c-4", customerName: "J. Nguyen", type: "card_testing",
    severity: "medium",
    description:
      "Eight authorizations between $0.00 and $1.50 within nine minutes, followed by a single $1,980 approval at the same merchant.",
    amount: 1980, txIds: ["aml-8"],
    detectedAt: "2024-11-24", status: "open", assignee: "Unassigned",
    typologyNote:
      "Low-value authorization sweeps are the standard precursor to a card-testing fraud run. The confirming larger authorization indicates the card is live.",
    notes: [{ id: "n-f-4", author: "Compliance", at: "2024-11-24T17:05", text: "Card-testing pattern confirmed by the issuer. Card has been reissued at the customer's request."}],
      },
  {
    id: "f-5", customerId: "c-6", customerName: "Prairie Trails Farms Inc", type: "unusual_amount",
    severity: "low",
    description:
      "Equipment purchase of $184,500 is 9.4x the 12-month average for this account and was not preceded by a normal-cashflow build-up.",
    amount: 184500, txIds: ["aml-9"],
    detectedAt: "2024-11-23", status: "investigating", assignee: "D. Volk",
    typologyNote:
      "Deviation from expected transaction size for a known agribusiness. Likely legitimate capital expenditure but requires documented source of funds.",
    notes: [{ id: "n-f-5", author: "D. Volk", at: "2024-11-23T14:15", text: "Invoice and equipment contract received. Source of funds traced to the operating line drawn earlier in the month.", action: "investigating"}],
      },
  {
    id: "f-6", customerId: "c-4", customerName: "J. Nguyen", type: "zelle_abuse",
    severity: "high",
    description:
      "Inbound Zelle® of $5,000 followed by three outbound Zelle® payments to unrelated recipients totalling $4,850 within 22 minutes, leaving a residual balance near zero.",
    amount: 4850, txIds: ["aml-10", "aml-11"],
    detectedAt: "2024-11-25", status: "escalated", assignee: "Compliance",
    typologyNote:
      "Pass-through behaviour with immediate dispersion to unrelated parties is a hallmark of money-mule activity. Zelle® payments are generally irreversible.",
    notes: [{ id: "n-f-6", author: "Compliance", at: "2024-11-25T10:05", text: "Escalated for SAR consideration. Recipient addresses do not match any known vendor on file.", action: "escalated"}],
      },
];

/** Synthetic suspicious transactions backing the flags. */
export const ADMIN_TRANSACTIONS: Transaction[] = [
  { id: "aml-1", accountId: "private-checking", name: "BRANCH DEPOSIT — DICKINSON", amount: 9850, date: "2024-11-20", description: "CASH DEPOSIT", category: "Cash", status: "Posted", method: "Branch", reference: "AML-0001" },
  { id: "aml-2", accountId: "private-checking", name: "BRANCH DEPOSIT — MEDORA", amount: 9200, date: "2024-11-21", description: "CASH DEPOSIT", category: "Cash", status: "Posted", method: "Branch", reference: "AML-0002" },
  { id: "aml-3", accountId: "private-checking", name: "BRANCH DEPOSIT — BISMARCK", amount: 9600, date: "2024-11-22", description: "CASH DEPOSIT", category: "Cash", status: "Posted", method: "Branch", reference: "AML-0003" },
  { id: "aml-4", accountId: "private-checking", name: "ATM DEPOSIT — FARGO", amount: 8760, date: "2024-11-25", description: "CASH DEPOSIT", category: "Cash", status: "Posted", method: "Bravera ATM", reference: "AML-0004" },
  { id: "aml-5", accountId: "business-card", name: "CARD PRESENT — MULTI-STATE", amount: 6240.9, date: "2024-11-25", description: "12 AUTHORIZATIONS IN 118 MIN ACROSS ND, MT, MN", category: "Card", status: "Posted", method: "Business Visa ••8842", reference: "AML-0005" },
  { id: "aml-6", accountId: "business-card", name: "DECLINE/RETRY SWEEP", amount: 1973.1, date: "2024-11-25", description: "4 DECLINES FOLLOWED BY LOWER-VALUE APPROVALS", category: "Card", status: "Posted", method: "Business Visa ••8842", reference: "AML-0006" },
  { id: "aml-7", accountId: "business-card", name: "CARD PRESENT — OFFSHORE", amount: 1980, date: "2024-11-24", description: "AUTHORIZATION FROM FATF-Listed JURISDICTION", category: "Card", status: "Posted", method: "Business Visa ••8842", reference: "AML-0007" },
  { id: "aml-8", accountId: "rewards-card", name: "AUTHORIZATION SWEEP", amount: 1980, date: "2024-11-24", description: "8 AUTHS $0.00-$1.50 THEN CONFIRMING $1,980", category: "Card", status: "Posted", method: "Rewards Visa ••5567", reference: "AML-0008" },
  { id: "aml-9", accountId: "business", name: "EQUIPMENT PURCHASE", amount: -184500, date: "2024-11-23", description: "OUTGOING WIRE — CAPITAL EQUIPMENT", category: "Payables", status: "Posted", method: "ACH Bill Pay", reference: "AML-0009" },
  { id: "aml-10", accountId: "private-checking", name: "ZELLE INBOUND", amount: 5000, date: "2024-11-25", description: "INBOUND P2P", category: "Zelle®", status: "Posted", method: "Zelle® P2P", reference: "AML-0010" },
  { id: "aml-11", accountId: "private-checking", name: "ZELLE OUTBOUND x3", amount: -4850, date: "2024-11-25", description: "THREE OUTBOUND P2P TO UNRELATED RECIPIENTS", category: "Zelle®", status: "Posted", method: "Zelle® P2P", reference: "AML-0011" },
];

export const ALL_ADMIN_TXNS: Transaction[] = [
  ...ADMIN_TRANSACTIONS,
  ...SAMPLE_TRANSACTIONS,
];

/* ================================================================== */
/*  Product limits & fee schedule (admin-controlled)                   */
/* ================================================================== */

export type LimitKey =
  | "zelleDaily"
  | "mobileDepositDaily"
  | "overdraftFee"
  | "stopPaymentFee"
  | "dailyAtmWithdrawal";

export type LimitConfig = Record<LimitKey, number>;

export const LIMIT_LABELS: Record<LimitKey, { label: string; unit: string; hint: string }> = {
  zelleDaily: { label: "Zelle® daily send limit", unit: "USD", hint: "Per customer, across all enrolled contacts" },
  mobileDepositDaily: { label: "Mobile check deposit daily limit", unit: "USD", hint: "Rolling 24-hour aggregate per customer" },
  dailyAtmWithdrawal: { label: "Daily ATM withdrawal limit", unit: "USD", hint: "Per debit card" },
  overdraftFee: { label: "Overdraft / NSF fee per item", unit: "USD", hint: "Charged per paid or returned item" },
  stopPaymentFee: { label: "Stop payment order fee", unit: "USD", hint: "Per order, effective 6 months" },
};

export const DEFAULT_LIMITS: LimitConfig = {
  zelleDaily: 2500,
  mobileDepositDaily: 5000,
  dailyAtmWithdrawal: 500,
  overdraftFee: 35,
  stopPaymentFee: 30,
};

/* ================================================================== */
/*  Audit log                                                          */
/* ================================================================== */

export type AuditEntry = {
  id: string;
  actor: string;
  role: AdminRole;
  action: string;
  target: string;
  detail: string;
  at: string;
};

export const SEED_AUDIT: AuditEntry[] = [
  { id: "a-1", actor: "system", role: "super_admin", action: "AML ruleset executed", target: "All accounts", detail: "6 typologies evaluated against 41 transactions; 6 flags raised.", at: "2024-11-25T06:00:00" },
  { id: "a-2", actor: "T. Riedel", role: "compliance", action: "Flag moved to investigating", target: "Red River Metals Co", detail: "Velocity flag f-2 assigned for card-compromise review.", at: "2024-11-25T09:14:00" },
  { id: "a-3", actor: "Compliance", role: "compliance", action: "Flag escalated", target: "J. Nguyen", detail: "Zelle® pass-through pattern escalated for SAR consideration.", at: "2024-11-25T10:02:00" },
];

export function portfolioSummary(
  accounts: typeof ACCOUNTS,
  balance: (id: string) => number,
) {
  const deposits = accounts.filter((a) => a.kind === "deposit").reduce((s, a) => s + balance(a.id), 0);
  const wealth = accounts.filter((a) => a.kind === "wealth").reduce((s, a) => s + balance(a.id), 0);
  const loans = accounts.filter((a) => a.kind === "loan").reduce((s, a) => s + balance(a.id), 0);
  const credit = accounts.filter((a) => a.kind === "credit").reduce((s, a) => s + balance(a.id), 0);
  const escrow = accounts.filter((a) => a.kind === "escrow").reduce((s, a) => s + balance(a.id), 0);
  const volumeToday = ALL_ADMIN_TXNS.filter((t) => t.date === "2024-11-25").reduce(
    (s, t) => s + Math.abs(t.amount),
    0,
  );
  return {
    deposits, wealth, loans, credit, escrow,
    totalAssets: deposits + wealth,
    totalLiabilities: loans + credit,
    volumeToday,
    openFlags: AML_FLAGS.filter((f) => f.status !== "dismissed").length,
    highFlags: AML_FLAGS.filter((f) => f.severity === "high" && f.status !== "dismissed").length,
    kycPending: CUSTOMERS.filter((c) => c.kyc !== "verified").length,
    restricted: CUSTOMERS.filter((c) => c.status === "restricted").length,
  };
}
