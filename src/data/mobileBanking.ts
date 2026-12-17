export const DASHBOARD_TYPES = [
  "business",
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
  fullNumber?: string;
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
  metadata?: { simulated?: unknown; generator?: unknown; eventType?: unknown; originalLogoId?: unknown; [key: string]: unknown } | null;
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
  enrolled: true,
  email: "zjxiera10@example.com",
  phone: "(701) 937-0199",
  receiveAccountId: "daily",
};

export const ZELLE_CONTACTS: ZelleContact[] = [
  {
    id: "zc-nguyen",
    name: "J. Nguyen",
    handle: "(701) 555-0192",
    kind: "mobile",
    enrolled: true,
    note: "Enrolled with Zelle®",
  },
  {
    id: "zc-sarah",
    name: "Sarah Miller",
    handle: "sarah.miller@example.com",
    kind: "email",
    enrolled: true,
    note: "Enrolled with Zelle®",
  },
  {
    id: "zc-lawn",
    name: "Dakota Lawn Care",
    handle: "billing@dakotalawn.example.com",
    kind: "email",
    enrolled: true,
    note: "Small business • Enrolled",
  },
  {
    id: "zc-alex",
    name: "Alex Rivera",
    handle: "alex.rivera@example.com",
    kind: "email",
    enrolled: false,
    note: "Not yet enrolled (cancellable while pending)",
  },
];

export type BankCard = {
  id: string;
  accountId: string;
  accountName?: string;
  label: string;
  product: string;
  last4: string;
  network: string;
  holder: string;
  expires: string;
  active?: boolean;
  bankActive?: boolean;
  settings?: Partial<CardSettings>;
};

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

const DEFAULT_CARD_SETTING: CardSettings = {
  on: true,
  contactless: true,
  alerts: true,
  international: false,
  online: true,
  atm: true,
  wallet: false,
  perTransactionLimit: 500,
  monthlyLimit: 3000,
  parentalControls: false,
  parentalWeeklyCap: 100,
  travelNotices: [],
  reportedLost: false,
};

export const DEFAULT_CARD_SETTINGS: Record<string, CardSettings> = {
  "debit-daily": { ...DEFAULT_CARD_SETTING, travelNotices: [] },
};

export function getDefaultCardSettings(cardId: string): CardSettings {
  const defaults = DEFAULT_CARD_SETTINGS[cardId] ?? DEFAULT_CARD_SETTING;
  return { ...defaults, travelNotices: [...defaults.travelNotices] };
}

/** Migrate the earlier {frozen, travel, contactless, international} shape into CardSettings. */
export function normalizeCardSettings(raw: unknown): Record<string, CardSettings> {
  const out: Record<string, CardSettings> = {};
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, Partial<CardSettings> & { frozen?: boolean; travel?: boolean }>;
  const cardIds = new Set([...Object.keys(DEFAULT_CARD_SETTINGS), ...Object.keys(src)]);
  for (const id of cardIds) {
    const d = getDefaultCardSettings(id);
    const r = src[id] || {};
    const legacy = "frozen" in r || "travel" in r;
    out[id] = {
      ...d,
      on: legacy ? !(r.frozen ?? false) : (r.on ?? d.on),
      contactless: r.contactless ?? d.contactless,
      international: r.international ?? d.international,
      alerts: r.alerts ?? d.alerts,
      online: r.online ?? d.online,
      atm: r.atm ?? d.atm,
      wallet: r.wallet ?? d.wallet,
      perTransactionLimit: r.perTransactionLimit ?? d.perTransactionLimit,
      monthlyLimit: r.monthlyLimit ?? d.monthlyLimit,
      parentalControls: r.parentalControls ?? d.parentalControls,
      parentalWeeklyCap: r.parentalWeeklyCap ?? d.parentalWeeklyCap,
      travelNotices: legacy ? (r.travel ? [{ id: "travel-legacy", destination: "Travel notice", start: "2024-11-20", end: "2024-12-05" }] : []) : (r.travelNotices ?? d.travelNotices),
      reportedLost: r.reportedLost ?? d.reportedLost,
    };
  }
  return out;
}

export type AppSettings = {
  autoLock: "1" | "5" | "15" | "30";
  biometricUnlock: boolean;
  deviceVerified: boolean;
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
  deviceVerified: false,
  txAlerts: true,
  largePurchaseAlert: true,
  largePurchaseThreshold: 250,
  lowBalanceAlert: true,
  lowBalanceThreshold: 100,
  paymentReminders: true,
  depositAlerts: true,
  securityAlerts: true,
  statements: "electronic",
  defaultAccountId: "daily",
  marketingEmails: false,
  theme: "light",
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

export const BRAVERA_ROUTING = "091310615";
export const DAILY_MOBILE_DEPOSIT_LIMIT = 5000;

export const ACCOUNT_LABELS: Record<DashboardType, string> = {
  business: "Business",
  checking: "Checking",
  savings: "Savings",
  loans: "Loans",
  mortgages: "Mortgages",
  "credit-cards": "Credit Cards",
  "private-banking": "Private Banking",
};

export const CARDS: BankCard[] = [
  {
    id: "debit-daily",
    accountId: "daily",
    label: "Daily Debit Card",
    product: "Bravera Visa® Debit",
    last4: "5944",
    network: "Visa Debit",
    holder: "Justine Regina Carril",
    expires: "09/28",
  },
];

export const ACCOUNTS: Account[] = [
  {
    id: "daily",
    type: "checking",
    kind: "deposit",
    name: "Daily",
    number: "5944",
    fullNumber: "801005944",
    routingNumber: BRAVERA_ROUTING,
    balance: 3.6,
    balanceLabel: "Balance",
    description: "Everyday checking",
    canSpend: true,
    apy: "0.05%",
    cardId: "debit-daily",
  },
  {
    id: "money-mk",
    type: "checking",
    kind: "deposit",
    name: "Money MK 0001",
    number: "3600",
    fullNumber: "802003600",
    routingNumber: BRAVERA_ROUTING,
    balance: 0,
    balanceLabel: "Balance",
    description: "Money market",
    canSpend: true,
    apy: "1.50%",
  },
];

export const ACCOUNT_BY_ID = Object.fromEntries(
  ACCOUNTS.map((a) => [a.id, a]),
) as Record<string, Account>;

export const ACCOUNT_GROUPS: Record<DashboardType, string[]> = {
  checking: ["daily", "money-mk"],
  savings: ["money-mk"],
  business: ["daily"],
  loans: ["daily"],
  mortgages: ["daily"],
  "credit-cards": ["daily"],
  "private-banking": ["daily"],
};

export const EXTERNAL_PAYEES = [
  { id: "payee-utilities", name: "YOUR TOWN UTILITIES", category: "Utilities" },
  { id: "payee-nd-energy", name: "ND ENERGY", category: "Utilities" },
  { id: "payee-plains-power", name: "NORTHERN PLAINS POWER", category: "Utilities" },
  { id: "payee-midco", name: "MIDCO FIBER INTERNET", category: "Internet" },
];

export const SAMPLE_TRANSACTIONS: Transaction[] = [
  {
    id: "tx-pending-market",
    accountId: "daily",
    name: "PRE A & S COUNTRY MARKET LOC: CARS",
    amount: -17.38,
    date: "2026-12-14",
    description: "PRE A & S COUNTRY MARKET LOC: CARS",
    category: "Food and Drink",
    status: "Pending",
    method: "Debit Card ••5944",
    reference: "BRV-261214-1001",
  },
  {
    id: "tx-sezzle",
    accountId: "daily",
    name: "Sezzle",
    amount: -11.54,
    date: "2026-12-11",
    description: "Sezzle",
    category: "Borrowing and Loans",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261211-1002",
  },
  {
    id: "tx-dey-market",
    accountId: "daily",
    name: "Dey COUNTRY MARKET LOC: CARO...",
    amount: -15.66,
    date: "2026-12-11",
    description: "Dey COUNTRY MARKET LOC: CAROLINA",
    category: "Food and Drink",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261211-1003",
  },
  {
    id: "tx-playstation",
    accountId: "daily",
    name: "PlayStation",
    amount: -11.65,
    date: "2026-12-10",
    description: "PlayStation",
    category: "Entertainment",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1004",
  },
  {
    id: "tx-uphold",
    accountId: "daily",
    name: "Uphold",
    amount: -345.0,
    date: "2026-12-10",
    description: "Uphold",
    category: "Borrowing and Loans",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1005",
  },
  {
    id: "tx-kraken",
    accountId: "daily",
    name: "Kraken",
    amount: -160.0,
    date: "2026-12-10",
    description: "Kraken",
    category: "Borrowing and Loans",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1006",
  },
  {
    id: "tx-docemation",
    accountId: "daily",
    name: "Docemation",
    amount: -36.93,
    date: "2026-12-10",
    description: "Docemation",
    category: "Food and Drink",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1007",
  },
  {
    id: "tx-deceruation",
    accountId: "daily",
    name: "Deceruation",
    amount: -25.0,
    date: "2026-12-10",
    description: "Deceruation",
    category: "Food and Drink",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1008",
  },
  {
    id: "tx-queen",
    accountId: "daily",
    name: "Queen GrandRising",
    amount: -15.0,
    date: "2026-12-10",
    description: "Queen GrandRising",
    category: "Food and Drink",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261210-1009",
  },
  {
    id: "tx-wed-1",
    accountId: "daily",
    name: "Walmart",
    amount: -42.18,
    date: "2026-12-09",
    description: "Walmart",
    category: "Shopping",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261209-1010",
  },
  {
    id: "tx-wed-2",
    accountId: "daily",
    name: "Target",
    amount: -28.44,
    date: "2026-12-09",
    description: "Target",
    category: "Shopping",
    status: "Posted",
    method: "Debit Card ••5944",
    reference: "BRV-261209-1011",
  },
];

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
  menuLogo: "/images/mobile/menu-logo.png",
  sidebarLogo: "/images/mobile/trimmed-menu-logo.png",
  menuIcons: {
    dashboard: "/images/mobile/menu-icons/dashboard.png",
    messages: "/images/mobile/menu-icons/messages.png",
    accounts: "/images/mobile/menu-icons/accounts.png",
    transfers: "/images/mobile/menu-icons/transfers.png",
    billPay: "/images/mobile/menu-icons/bill-pay.png",
    savingsCenter: "/images/mobile/menu-icons/savings-center.png",
    rewards: "/images/mobile/menu-icons/rewards.png",
    givingCenter: "/images/mobile/menu-icons/giving-center.png",
    switchKit: "/images/mobile/menu-icons/switch-kit.png",
    support: "/images/mobile/menu-icons/support.png",
    addAccount: "/images/mobile/menu-icons/add-account.png",
    settings: "/images/mobile/menu-icons/settings.png",
    signOut: "/images/mobile/menu-icons/sign-out.png",
  },
  cardServiceIcons: {
    alertsAndProtections: "/images/mobile/card-service-icons/alerts-and-protections.png",
    reportLostStolen: "/images/mobile/card-service-icons/report-lost-stolen.png",
    reorderCard: "/images/mobile/card-service-icons/reorder-card.png",
    activateCard: "/images/mobile/card-service-icons/activate-card.png",
    applePay: "/images/mobile/card-service-icons/apple-pay.png",
  },
  cardManagementIcons: {
    travelNotice: "/images/mobile/card-management-icons/travel-notice.png",
    cardholderCard: "/images/mobile/card-management-icons/cardholder-card.png",
  },
  bulletin: "/images/mobile/bulletin.jpg",
  savingsCoins: "/images/mobile/savings-coins.jpg",
  givingCenter: "/images/mobile/giving-center.jpg",
  supportJill: "/images/mobile/support-jill.jpg",
  supportHayley: "/images/mobile/support-hayley.jpg",
  supportJensen: "/images/mobile/support-jensen.jpg",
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

export const OVERDRAFT_CONFIG = {
  /** Bravera's published overdraft / returned item fee. */
  feePerItem: 35,
  /** Consumer accounts are capped at 4 overdraft fees per day. */
  maxFeesPerDay: 4,
  /** No fee if the shortfall is under this amount. */
  deMinimis: 5,
  /** Days overdrawn before a daily sustained-overdraft fee starts. */
  graceDays: 4,
  dailySustainedFee: 6,
};

export type OverdraftConsent = {
  optedIn: boolean;
  acknowledgedAt?: string;
};

/* ================================================================== */
/*  Round-ups + Giving Center (Spiral)                                 */
/* ================================================================== */

export const GIVING_MIN_DONATION = 5;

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

export type Charity = { id: string; ein: string; name: string; city: string; partner?: boolean };

export const CHARITIES: Charity[] = [
  { id: "ch1", ein: "45-0359303", name: "Great Plains Food Bank", city: "Fargo", partner: true },
  { id: "ch2", ein: "41-1348409", name: "United Way of Bismarck-Mandan", city: "Bismarck", partner: true },
  { id: "ch3", ein: "45-0396963", name: "Dakota Boys and Girls Ranch", city: "Minot", partner: true },
  { id: "ch4", ein: "47-0906764", name: "Roughrider Honor Flight", city: "Dickinson" },
  { id: "ch5", ein: "36-4291372", name: "Billings Family Service", city: "Billings" },
  { id: "ch6", ein: "41-1918261", name: "Kerkhoven Community Fund", city: "Kerkhoven" },
];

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

export const BILL_SWITCH_SUGGESTIONS = [
  { biller: "YOUR TOWN UTILITIES", amount: 76.46, frequency: "Monthly" as const, oldAccountLast4: "8891" },
  { biller: "MIDCO FIBER INTERNET", amount: 84.99, frequency: "Monthly" as const, oldAccountLast4: "3320" },
  { biller: "GEICO AUTO INSURANCE", amount: 132.4, frequency: "Monthly" as const, oldAccountLast4: "7788" },
  { biller: "PLANET FITNESS MEMBERSHIP", amount: 24.99, frequency: "Monthly" as const, oldAccountLast4: "5541" },
];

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

export const DEFAULT_TAX_DOCS: TaxDoc[] = [
  { id: "tax1", form: "1098", label: "1098 — Mortgage Interest Statement", accountId: "mortgage", year: "2025", amount: 12864.52, enrolled: false },
  { id: "tax2", form: "1099-INT", label: "1099-INT — Interest Income", accountId: "high-yield", year: "2025", amount: 987.31, enrolled: false },
  { id: "tax3", form: "1099-INT", label: "1099-INT — Interest Income", accountId: "savings", year: "2025", amount: 184.2, enrolled: false },
  { id: "tax4", form: "1099-DIV", label: "1099-DIV — Dividends and Distributions", accountId: "portfolio", year: "2025", amount: 9750.6, enrolled: false },
  { id: "tax5", form: "1099-MISC", label: "1099-MISC — Miscellaneous Income", accountId: "business", year: "2025", amount: 42150.0, enrolled: false },
];

/* ================================================================== */
/*  Rewards (Scorecard) — redeem for cash, gift cards, travel          */
/* ================================================================== */

export type RewardCategory = "cash" | "giftcard" | "travel" | "charity";
export type RewardItem = { id: string; name: string; points: number; category: RewardCategory; value: number };

/** 1 point = $0.01; Signature earns 1.5 pts per $1 on purchases. */
export const POINT_CENT_VALUE = 1;

export const REWARD_CATALOG: RewardItem[] = [
  { id: "rw-cash-25", name: "Statement credit — $25", points: 2500, category: "cash", value: 25 },
  { id: "rw-cash-50", name: "Deposit to Bravera account — $50", points: 5000, category: "cash", value: 50 },
  { id: "rw-cash-100", name: "Deposit to Bravera account — $100", points: 10000, category: "cash", value: 100 },
  { id: "rw-gift-amazon", name: "Amazon gift card — $25", points: 2500, category: "giftcard", value: 25 },
  { id: "rw-gift-target", name: "Target gift card — $50", points: 5000, category: "giftcard", value: 50 },
  { id: "rw-travel-100", name: "Travel credit — $100", points: 10000, category: "travel", value: 100 },
  { id: "rw-charity", name: "Donate $25 to Great Plains Food Bank", points: 2500, category: "charity", value: 25 },
];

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

export const STOP_PAYMENT_FEE = 30;
export const CHECK_IMAGE_FEE_NOTE = "Check images are free to view for 18 months.";

export const DEFAULT_STOP_PAYMENTS: StopPayment[] = [];

/* ================================================================== */
/*  Multi-institution aggregation                                      */
/* ================================================================== */

export type ExternalInstitution = {
  id: string;
  name: string;
  type: "bank" | "credit" | "loan" | "investment" | "card";
  maskedAccount: string;
  maskedRoutingNumber?: string;
  balance: number;
  asOf: string;
  logoColor: string;
};

export const DEFAULT_INSTITUTIONS: ExternalInstitution[] = [
  { id: "ext1", name: "North Star Credit Union", type: "bank", maskedAccount: "••4412", balance: 12480.55, asOf: "2024-11-25", logoColor: "#1f6f5c" },
  { id: "ext2", name: "Capital One Auto Loan", type: "loan", maskedAccount: "••9087", balance: 21340.18, asOf: "2024-11-24", logoColor: "#26427c" },
  { id: "ext3", name: "Vanguard Retirement", type: "investment", maskedAccount: "••2210", balance: 84250.0, asOf: "2024-11-23", logoColor: "#7a3b3b" },
];

export function netWorth(
  accounts: Account[],
  balance: (id: string) => number,
  institutions: ExternalInstitution[],
) {
  const assets = accounts
    .filter((a) => a.kind === "deposit" || a.kind === "wealth")
    .reduce((s, a) => s + balance(a.id), 0)
    + institutions.filter((i) => i.type === "bank" || i.type === "investment").reduce((s, i) => s + i.balance, 0);
  const liabilities = accounts
    .filter((a) => a.kind === "credit" || a.kind === "loan")
    .reduce((s, a) => s + balance(a.id), 0)
    + institutions.filter((i) => i.type === "loan" || i.type === "card").reduce((s, i) => s + i.balance, 0);
  return { assets, liabilities, net: assets - liabilities };
}

/* ================================================================== */
/*  Check-image + statement helpers (deterministic SVG mock images)    */
/* ================================================================== */

export function checkImageSvg(opts: {
  payee: string; amount: number; checkNumber: string; date: string; memo?: string; back?: boolean;
}) {
  const { payee, amount, checkNumber, date, memo, back } = opts;
  const num = money(amount);
  if (back) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 130"><rect width="300" height="130" fill="#f4f2ec"/><line x1="0" y1="42" x2="300" y2="42" stroke="#c9c3b4"/><line x1="0" y1="88" x2="300" y2="88" stroke="#c9c3b4"/><rect x="14" y="50" width="70" height="30" fill="#fff" stroke="#9a9484"/><text x="49" y="70" font-family="monospace" font-size="9" text-anchor="middle" fill="#555">&#10003;</text><text x="150" y="66" text-anchor="middle" font-family="monospace" font-size="10" fill="#444">&#8689;${"0".repeat(9)}${checkNumber.slice(-4)}&#8689; ${checkNumber} ${checkNumber}</text><text x="150" y="118" text-anchor="middle" font-family="sans-serif" font-size="9" fill="#888">ENDORSE HERE &mdash; For mobile deposit only at Bravera Bank</text></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 130"><rect width="300" height="130" fill="#fbf9f3"/><rect x="8" y="8" width="284" height="114" fill="none" stroke="#d8d2c0"/><text x="24" y="28" font-family="sans-serif" font-size="10" font-weight="600" fill="#3b3836">BRAVERA BANK</text><text x="276" y="28" text-anchor="end" font-family="monospace" font-size="11" fill="#3b3836">${date}</text><text x="24" y="52" font-family="sans-serif" font-size="9" fill="#777">PAY TO THE ORDER OF</text><text x="24" y="66" font-family="sans-serif" font-size="12" fill="#222">${payee}</text><text x="276" y="66" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="600" fill="#222">${num}</text><rect x="24" y="76" width="36" height="20" fill="#e8dfc0" stroke="#b9a95c"/><text x="24" y="106" font-family="monospace" font-size="9" fill="#666">&#8689;091310615&#8689; ${checkNumber} ${checkNumber}</text><text x="276" y="106" text-anchor="end" font-family="sans-serif" font-size="8" fill="#999">${memo || "CHECK IMAGE"}</text><text x="24" y="118" font-family="sans-serif" font-size="7" fill="#aaa">SAMPLE IMAGE &mdash; NOT A REAL NEGOTIABLE INSTRUMENT</text></svg>`;
}

export function taxDocText(t: TaxDoc, holder: string, routing: string) {
  return [
    `BRAVERA BANK — ${t.label}`,
    `Tax Year: ${t.year}`,
    `Recipient: ${holder}`,
    `Account: x${t.accountId ? "" : ""}`,
    `Form: ${t.form}`,
    ``,
    `Reported amount: ${money(t.amount)}`,
    ``,
    `Payer: Bravera Bank, 220 1st Ave. W, Dickinson, ND 58601`,
    `Routing Number: ${routing}`,
    ``,
    `This statement was generated for your records.`,
    `It is not a real IRS information return and carries no tax validity.`,
  ].join("\n");
}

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

export const DEFAULT_PAYEES: Payee[] = [];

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
  email: "zjxiera10@example.com",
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
    "BRAVERA BANK — PERIODIC STATEMENT",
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
    `  Routing number: 091310615`,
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

export const DOMESTIC_WIRE_FEE = 25;
export const INTERNATIONAL_WIRE_FEE = 45;
export const DAILY_WIRE_LIMIT = 100000;

/** Sample beneficiary directory. Recipient bank details are fictional. */
export const DEFAULT_WIRE_BENEFICIARIES: WireBeneficiary[] = [
  {
    id: "wb-1", name: "Carter Equipment Supply", bankName: "First National Bank of Omaha",
    routingNumber: "104000016", accountNumber: "5512098844", accountType: "Business",
    beneficiaryAddress: "1140 Dodge St, Omaha, NE 68179", currency: "USD", domestic: true,
    createdAt: "2023-11-20",
  },
  {
    id: "wb-2", name: "Hannah Bergstrom", bankName: "Wells Fargo Bank, N.A.",
    routingNumber: "121000248", accountNumber: "9920174455", accountType: "Checking",
    beneficiaryAddress: "901 3rd Ave N, Minneapolis, MN 55402", currency: "USD", domestic: true,
    createdAt: "2024-02-11",
  },
  {
    id: "wb-3", name: "Krause Maschinen GmbH", bankName: "Deutsche Bank AG",
    routingNumber: "50070010", accountNumber: "DE07370400440532013000", accountType: "Business",
    beneficiaryAddress: "Taunusanlage 12, 60325 Frankfurt am Main", swiftCode: "DEUTDEFF",
    iban: "DE07370400440532013000", country: "Germany", currency: "EUR", domestic: false,
    createdAt: "2024-05-30",
  },
];

export function wireFee(beneficiary: WireBeneficiary) {
  return beneficiary.domestic ? DOMESTIC_WIRE_FEE : INTERNATIONAL_WIRE_FEE;
}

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
export const WIRE_CALLBACK_THRESHOLD = 5000;
