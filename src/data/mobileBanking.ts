export const DASHBOARD_TYPES = [
  "business-checking",
  "business-savings",
  "checking",
  "savings",
  "loans",
  "mortgages",
  "credit-cards",
  "private-banking",
] as const;

export type DashboardType = (typeof DASHBOARD_TYPES)[number];

export type AccountKind = "deposit" | "credit" | "loan" | "escrow" | "wealth";

export type Account = {
  id: string;
  name: string;
  type: DashboardType;
  kind: AccountKind;
  number: string;
  fullNumber: string;
  routingNumber?: string;
  balance: number;
  pendingHold?: number;
  balanceLabel: string;
  description: string;
  canSpend?: boolean;
  isLocked?: boolean;
  apy?: string;
  apr?: string;
  creditLimit?: number;
  minimumPayment?: number;
  statementBalance?: number;
  nextPayment?: number;
  dueDate?: string;
  originalPrincipal?: number;
  escrowBalance?: number;
  cardId?: string;
};

export type Transaction = {
  id: string;
  accountId: string;
  name: string;
  amount: number;
  date: string;
  description: string;
  category?: string;
  status?: "Posted" | "Pending" | "Cancelled";
  method?: string;
  reference?: string;
  cancellableZelle?: boolean;
  zelleRecipient?: string;
};

export type ZelleContact = {
  id: string;
  name: string;
  handle: string;
  kind: "mobile" | "email";
  enrolled: boolean;
  note?: string;
};

export type ZelleRequest = {
  id: string;
  contactName: string;
  handle: string;
  amount: number;
  accountId: string;
  memo?: string;
  date: string;
  status: "Requested" | "Paid" | "Cancelled";
};

export type ZelleEnrollment = {
  enrolled: boolean;
  email: string;
  phone: string;
  receiveAccountId: string;
};

export const DEFAULT_ZELLE_ENROLLMENT: ZelleEnrollment = {
  enrolled: false,
  email: "",
  phone: "",
  receiveAccountId: "",
};

export const ZELLE_CONTACTS: ZelleContact[] = [];

export type TravelNotice = { id: string; destination: string; start: string; end: string };

export type CardSettings = {
  on: boolean;
  contactless: boolean;
  alerts: boolean;
  international: boolean;
  online: boolean;
  atm: boolean;
  wallet: boolean;
  perTransactionLimit: number;
  monthlyLimit: number;
  parentalControls: boolean;
  parentalWeeklyCap: number;
  travelNotices: TravelNotice[];
  reportedLost: boolean;
};

export const DEFAULT_CARD_SETTINGS: Record<string, CardSettings> = {};

/** Migrate the earlier {frozen, travel, contactless, international} shape into CardSettings. */
export function normalizeCardSettings(raw: unknown): Record<string, CardSettings> {
  const out: Record<string, CardSettings> = {};
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, Partial<CardSettings> & { frozen?: boolean; travel?: boolean }>;
  for (const id of Object.keys(src)) {
    const r = src[id] || {};
    const legacy = "frozen" in r || "travel" in r;
    out[id] = {
      on: legacy ? !(r.frozen ?? false) : r.on ?? false,
      contactless: r.contactless ?? false,
      international: r.international ?? false,
      alerts: r.alerts ?? false,
      online: r.online ?? false,
      atm: r.atm ?? false,
      wallet: r.wallet ?? false,
      perTransactionLimit: r.perTransactionLimit ?? 0,
      monthlyLimit: r.monthlyLimit ?? 0,
      parentalControls: r.parentalControls ?? false,
      parentalWeeklyCap: r.parentalWeeklyCap ?? 0,
      travelNotices: legacy ? (r.travel ? [] : []) : (r.travelNotices ?? []),
      reportedLost: r.reportedLost ?? false,
    };
  }
  return out;
}

export type AppSettings = {
  autoLock: "1" | "5" | "15" | "30";
  biometricUnlock: boolean;
  txAlerts: boolean;
  largePurchaseAlert: boolean;
  largePurchaseThreshold: number;
  lowBalanceAlert: boolean;
  lowBalanceThreshold: number;
  paymentReminders: boolean;
  depositAlerts: boolean;
  securityAlerts: boolean;
  statements: "electronic" | "paper";
  defaultAccountId: string;
  marketingEmails: boolean;
  theme: ThemeMode;
};

export type ThemeMode = "light" | "dark" | "system";

export const DEFAULT_APP_SETTINGS: AppSettings = {
  autoLock: "5",
  biometricUnlock: true,
  txAlerts: true,
  largePurchaseAlert: true,
  largePurchaseThreshold: 250,
  lowBalanceAlert: true,
  lowBalanceThreshold: 100,
  paymentReminders: true,
  depositAlerts: true,
  securityAlerts: true,
  statements: "electronic",
  defaultAccountId: "",
  marketingEmails: false,
  theme: "system",
};

export const CARD_IMAGES = {
  braveSignature: "/images/cards/brave-signature.png",
  bravePlatinum: "/images/cards/brave-platinum.png",
  creditCardLarge: "/images/cards/credit-card-large.png",
  digitalWallet: "/images/cards/digital-wallet.png",
  contactless: "/images/cards/contactless.png",
  digitalCard: "/images/cards/digital-card.png",
  lostStolen: "/images/cards/lost-stolen.png",
  calculator: "/images/cards/calculator.png",
  savingMoney: "/images/cards/saving-money.png",
  personalHero: "/images/cards/personal-hero.jpg",
};

export const ACCOUNT_LABELS: Record<DashboardType, string> = {
  "business-checking": "Business Checking",
  "business-savings": "Business Savings",
  checking: "Checking",
  savings: "Savings",
  loans: "Loans",
  mortgages: "Mortgages",
  "credit-cards": "Credit Cards",
  "private-banking": "Private Banking",
};

export const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );

export function formatAccountDetails(account: Account, balance: number) {
  if (account.kind === "credit" && account.creditLimit) {
    const availableCredit = Math.max(0, account.creditLimit - balance);
    return `${money(availableCredit)} available credit`;
  }
  if (account.kind === "loan" && account.nextPayment) {
    return `Next payment: ${money(account.nextPayment)}${account.dueDate ? ` • Due ${account.dueDate}` : ""}`;
  }
  if (account.apy) {
    return `${account.description} • ${account.apy} APY`;
  }
  return account.description;
}

export function dateLabel(
  date: string,
  format: "short" | "group" | "numeric" | "full" = "short",
) {
  const value = new Date(`${date}T12:00:00`);
  if (format === "group")
    return value.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  if (format === "numeric")
    return value.toLocaleDateString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "2-digit",
    });
  if (format === "full")
    return value.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  return value.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const MOBILE_ASSETS = {
  background: "/images/mobile/hiker.jpg",
  landscapeBackground: "/images/mobile/hiker-landscape.jpg",
  logo: "/images/mobile/logo-light.png",
  logoWhite: "/images/mobile/logo.png",
  menuLogo: "/images/mobile/menu-logo.png",
  sidebarLogo: "/images/mobile/trimmed-menu-logo.png",
  avatar: "/images/mobile/michael.jpg",
};

/* ================= Scheduled / recurring + notifications ================= */

export type BankNotification = {
  id: string;
  kind: "security" | "payment" | "balance" | "purchase" | "deposit" | "transfer";
  title: string;
  body: string;
  date: string;
};

export type ScheduledItem = {
  id: string;
  kind: "transfer" | "pay";
  sourceId: string;
  destinationId?: string;
  payee?: string;
  amount: number;
  frequency: "Weekly" | "Monthly";
  startDate: string;
  memo?: string;
  reference: string;
};

/** Next occurrence of a recurring item, ISO yyyy-mm-dd. */
export function nextOccurrence(
  frequency: "Weekly" | "Monthly",
  startDate: string,
): string {
  const d = new Date(`${startDate}T12:00:00`);
  const step = frequency === "Weekly" ? 7 : 1;
  if (frequency === "Weekly") d.setDate(d.getDate() + step);
  else d.setMonth(d.getMonth() + step);
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ================================================================== */
/*  Overdraft / NSF + Reg E opt-in                                     */
/* ================================================================== */



export type OverdraftConsent = {
  optedIn: boolean;
  acknowledgedAt?: string;
};

/* ================================================================== */
/*  Round-ups + Giving Center (Spiral)                                 */
/* ================================================================== */

export type SavingsGoal = {
  id: string;
  name: string;
  accountId: string;
  target: number;
  balance: number;
  roundUpEnabled: boolean;
  roundUpSplitPct: number; // share of round-up that goes to savings (0-100)
  completedAt?: string;
};

export type GivingDonation = {
  id: string;
  charityName: string;
  charityEin: string;
  amount: number;
  accountId: string;
  anonymous: boolean;
  recurring: boolean;
  date: string;
  type: "roundup" | "donation";
  receipt: string;
};

/* ================================================================== */
/*  Switch Kit (Deposit Switch + Bill Switch)                          */
/* ================================================================== */

export type SwitchStep = "payroll" | "bills" | "transfers";

export type DepositSwitch = {
  employer: string;
  routingNumber: string;
  accountNumber: string;
  accountType: "Checking" | "Savings";
  allocationPct: number; // % of pay to Bravera
  remainingPayPct: number;
  payrollPortal: string;
  submittedAt?: string;
  status: "draft" | "submitted";
};

export type BillSwitch = {
  id: string;
  biller: string;
  oldAccountLast4: string;
  amount: number;
  frequency: "Monthly" | "Weekly" | "Quarterly";
  nextDue: string;
  status: "pending" | "switched";
  switchedAt?: string;
};

export const BILL_SWITCH_SUGGESTIONS: { biller: string; amount: number; frequency: "Monthly" | "Weekly" | "Quarterly"; oldAccountLast4: string }[] = [];

/* ================================================================== */
/*  Tax documents (1098 / 1099 enrollment + download)                  */
/* ================================================================== */

export type TaxDoc = {
  id: string;
  form: "1098" | "1099-INT" | "1099-DIV" | "1099-MISC";
  label: string;
  accountId: string;
  year: string;
  amount: number;
  enrolled: boolean;
};

/* ================================================================== */
/*  Rewards (Scorecard) — redeem for cash, gift cards, travel          */
/* ================================================================== */

export type RewardCategory = "cash" | "giftcard" | "travel" | "charity";
export type RewardItem = { id: string; name: string; points: number; category: RewardCategory; value: number };

/** 1 point = $0.01; Signature earns 1.5 pts per $1 on purchases. */
export const POINT_CENT_VALUE = 1;

export const REWARD_CATALOG: RewardItem[] = [];

export type RewardRedemption = {
  id: string;
  itemName: string;
  points: number;
  value: number;
  category: RewardCategory;
  date: string;
  cardId: string;
  postingDays: number;
};

/* ================================================================== */
/*  Check images + stop payments                                       */
/* ================================================================== */

export type CheckImage = {
  txId: string;
  front: string; // svg data string
  back: string;
  checkNumber: string;
};

export type StopPayment = {
  id: string;
  checkNumber: string;
  payee: string;
  amount: number;
  accountId: string;
  date: string;
  fee: number;
  reason?: string;
  expires: string;
};


export const DEFAULT_STOP_PAYMENTS: StopPayment[] = [];

export function rewardsPointsForSpend(spend: number, multiplier = 1.5) {
  return Math.round(spend * multiplier);
}

export function pointsToValue(points: number) {
  return (points * POINT_CENT_VALUE) / 100;
}

/* ================================================================== */
/*  Bill pay payee directory                                           */
/* ================================================================== */

export type Payee = {
  id: string;
  name: string;
  nickname?: string;
  category: string;
  /** Electronic delivery via ACH network, or laser check by mail. */
  deliveryMethod: "electronic" | "check";
  accountNumber: string;
  mailingAddress?: string;
  paymentLeadDays: number;
  createdAt: string;
};

export type ScheduledPayment = {
  id: string;
  payeeId: string;
  sourceAccountId: string;
  amount: number;
  dueDate: string;
  frequency: "One-time" | "Weekly" | "Monthly" | "Quarterly";
  memo?: string;
  status: "Scheduled" | "Processing" | "Paid" | "Cancelled";
  confirmation?: string;
  paidAt?: string;
};

export const PAYEE_CATEGORIES = [
  "Utilities", "Internet", "Insurance", "Subscriptions", "Credit Card",
  "Mortgage/Rent", "Loan", "Medical", "Education", "Government", "Other",
];

/** Lead time in business days before the due date for each delivery rail. */
export function paymentWindowEnd(dueDate: string, deliveryMethod: "electronic" | "check") {
  const lead = deliveryMethod === "electronic" ? 2 : 7;
  const d = new Date(`${dueDate}T12:00:00`);
  d.setDate(d.getDate() - lead);
  return d.toISOString().slice(0, 10);
}

export function validatePayeeName(name: string) {
  if (!name.trim()) return "Enter the payee's full name exactly as it appears on your bill.";
  if (name.trim().length < 3) return "Payee name must be at least 3 characters.";
  return "";
}

export function validatePayeeAccount(accountNumber: string) {
  if (!accountNumber.trim()) return "Enter the account number from your bill or statement.";
  if (accountNumber.trim().length < 4) return "Account number must be at least 4 characters.";
  return "";
}

export function nextDueDate(frequency: "Weekly" | "Monthly" | "Quarterly", from: string) {
  const d = new Date(`${from}T12:00:00`);
  if (frequency === "Weekly") d.setDate(d.getDate() + 7);
  else if (frequency === "Monthly") d.setMonth(d.getMonth() + 1);
  else d.setMonth(d.getMonth() + 3);
  return d.toISOString().slice(0, 10);
}

/* ================================================================== */
/*  eStatements enrollment + document vault                            */
/* ================================================================== */

export type StatementDoc = {
  id: string;
  accountId: string;
  kind: "statement" | "notice" | "tax";
  label: string;
  period: string;
  postedAt: string;
  openingBalance: number;
  closingBalance: number;
  lines: { date: string; description: string; amount: number }[];
};

export type EstatementEnrollment = {
  enrolled: boolean;
  enrolledAt?: string;
  /** Accounts the customer has individually enrolled, per Bravera's flow. */
  accountIds: string[];
  email: string;
};

export const DEFAULT_ESTATEMENT_ENROLLMENT: EstatementEnrollment = {
  enrolled: false,
  accountIds: [],
  email: "",
};

export const ESTATEMENT_STEPS = [
  "Select the account you wish to enroll",
  "Choose the Documents icon",
  "Select Enrollment and agree to the terms",
  "Pick the accounts to enroll",
  "Save your election",
];

export function buildStatementLines(
  accountId: string,
  period: string,
  transactions: Transaction[],
  openingBalance: number,
) {
  const inPeriod = transactions
    .filter((t) => t.accountId === accountId && t.date.startsWith(period))
    .sort((a, b) => a.date.localeCompare(b.date));
  let running = openingBalance;
  const lines = inPeriod.map((t) => {
    running = Math.round((running + t.amount) * 100) / 100;
    return { date: t.date, description: t.name, amount: t.amount };
  });
  return { lines, closingBalance: running };
}

export function statementText(opts: {
  account: Account; period: string; holder: string;
  openingBalance: number; closingBalance: number;
  lines: { date: string; description: string; amount: number }[];
}) {
  const { account, period, holder, openingBalance, closingBalance, lines } = opts;
  const [year] = period.split("-");
  const monthName = new Date(`${period}-15T12:00:00`).toLocaleString("en-US", { month: "long" });
  const credits = lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
  const debits = lines.filter((l) => l.amount < 0).reduce((s, l) => s + Math.abs(l.amount), 0);
  return [
    "BRAVERA BANK — CUSTOMER ACTIVITY SUMMARY (NOT A BANK STATEMENT)",
    `Account: ${account.name} x${account.number}`,
    `Statement period: ${monthName} ${year}`,
    `Account holder: ${holder}`,
    ``,
    "SUMMARY",
    `  Opening balance .......... ${money(openingBalance)}`,
    `  Credits / deposits ....... +${money(credits)}`,
    `  Debits / withdrawals ..... -${money(debits)}`,
    `  Closing balance .......... ${money(closingBalance)}`,
    ``,
    "TRANSACTIONS",
    ...lines.map(
      (l) =>
        `  ${l.date}  ${l.description.slice(0, 30).padEnd(30)}  ${(l.amount > 0 ? "+" : "-")}${money(Math.abs(l.amount))}`,
    ),
    lines.length === 0 ? ["  (No activity this period)"] : [],
    ``,
    "NOTICES",
    `  Electronic delivery enabled for this account.`,
    `  Routing number: ${account.routingNumber || "Unavailable"}`,
    ``,
    "This statement was generated for your records.",
    "It is not a real account statement.",
  ].flat().join("\n");
}

/* ================================================================== */
/*  Domestic & international wire transfers                            */
/* ================================================================== */

export type WireBeneficiary = {
  id: string;
  name: string;
  bankName: string;
  routingNumber: string;
  accountNumber: string;
  accountType: "Checking" | "Savings" | "Business";
  beneficiaryAddress: string;
  /** Optional for international wires. */
  swiftCode?: string;
  iban?: string;
  country?: string;
  currency: "USD" | "EUR" | "GBP" | "CAD";
  domestic: boolean;
  createdAt: string;
};

export type WireTransfer = {
  id: string;
  beneficiaryId: string;
  sourceAccountId: string;
  amount: number;
  memo?: string;
  date: string;
  status: "pending_callback" | "verified" | "sent" | "rejected";
  /** Callback verification is a core wire-fraud control. */
  callback: {
    required: boolean;
    calledNumber: string;
    verifiedBy: string;
    verifiedAt?: string;
    matched: boolean;
  };
  fee: number;
  confirmation?: string;
};

export function validateRoutingNumber(routing: string): string {
  const digits = routing.replace(/\D/g, "");
  if (digits.length !== 9) return "Routing numbers are exactly 9 digits.";
  // ABA checksum: 3(d1+d4+d7) + 7(d2+d5+d8) + (d3+d6+d9) must be divisible by 10.
  const n = digits.split("").map(Number);
  const sum = 3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8]);
  if (sum % 10 !== 0) return "That routing number fails the ABA checksum. Re-check the digits.";
  return "";
}

export function validateIban(iban: string): string {
  const clean = iban.replace(/\s/g, "").toUpperCase();
  if (clean.length < 15 || clean.length > 34) return "IBAN length must be 15-34 characters.";
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const val = /[A-Z]/.test(ch) ? ch.charCodeAt(0) - 55 : Number(ch);
    remainder = (remainder * 10 + val) % 97;
  }
  if (remainder !== 1) return "IBAN fails the ISO 13616 checksum. Verify with the beneficiary.";
  return "";
}

export function validateSwift(swift: string): string {
  const clean = swift.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(clean))
    return "SWIFT/BIC is 8 or 11 characters: 4 letters (bank), 2 letters (country), 2 alphanumeric (location), optional 3 (branch).";
  return "";
}

/** Wires over this threshold require an out-of-band callback before release. */
