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
  fullNumber: string;
  routingNumber?: string;
  balance: number;
  pendingHold?: number;
  balanceLabel: string;
  description: string;
  canSpend?: boolean;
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
  /** Exact posting time for rolling daily limits; older/demo rows may omit it. */
  createdAt?: string;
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
  enrolled: true,
  email: "michael.anderson@example.com",
  phone: "(701) 555-0148",
  receiveAccountId: "checking",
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
  label: string;
  product: string;
  last4: string;
  network: "Visa Debit" | "Visa Credit";
  holder: string;
  expires: string;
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

export const DEFAULT_CARD_SETTINGS: Record<string, CardSettings> = {
  "debit-checking": { on: true, contactless: true, alerts: true, international: false, online: true, atm: true, wallet: false, perTransactionLimit: 500, monthlyLimit: 3000, parentalControls: false, parentalWeeklyCap: 100, travelNotices: [], reportedLost: false },
  "debit-business": { on: true, contactless: true, alerts: true, international: false, online: true, atm: true, wallet: true, perTransactionLimit: 2500, monthlyLimit: 15000, parentalControls: false, parentalWeeklyCap: 500, travelNotices: [], reportedLost: false },
  "credit-rewards": { on: true, contactless: true, alerts: true, international: true, online: true, atm: true, wallet: true, perTransactionLimit: 2500, monthlyLimit: 5000, parentalControls: false, parentalWeeklyCap: 250, travelNotices: [], reportedLost: false },
  "credit-business": { on: true, contactless: true, alerts: true, international: true, online: true, atm: false, wallet: false, perTransactionLimit: 5000, monthlyLimit: 10000, parentalControls: false, parentalWeeklyCap: 500, travelNotices: [], reportedLost: false },
  "debit-private": { on: true, contactless: true, alerts: true, international: true, online: true, atm: true, wallet: true, perTransactionLimit: 10000, monthlyLimit: 50000, parentalControls: false, parentalWeeklyCap: 1000, travelNotices: [{ id: "travel-sample", destination: "Montana", start: "2024-11-20", end: "2024-11-30" }], reportedLost: false },
};

/** Migrate the earlier {frozen, travel, contactless, international} shape into CardSettings. */
export function normalizeCardSettings(raw: unknown): Record<string, CardSettings> {
  const out: Record<string, CardSettings> = {};
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, Partial<CardSettings> & { frozen?: boolean; travel?: boolean }>;
  for (const id of Object.keys(DEFAULT_CARD_SETTINGS)) {
    const d = DEFAULT_CARD_SETTINGS[id];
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
  defaultAccountId: "checking",
  marketingEmails: false,
  theme: "light",
};

export const CARD_IMAGES: Record<string, string> = {
  "debit-checking": "/images/cards/brave-signature.png",
  "debit-business": "/images/cards/brave-platinum.png",
  "credit-rewards": "/images/cards/brave-signature.png",
  "credit-business": "/images/cards/brave-platinum.png",
  "debit-private": "/images/cards/brave-signature.png",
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
    id: "debit-checking",
    accountId: "checking",
    label: "Personal Debit Card",
    product: "Bravera Visa® Debit",
    last4: "1234",
    network: "Visa Debit",
    holder: "Michael Anderson",
    expires: "09/28",
  },
  {
    id: "debit-business",
    accountId: "business",
    label: "Business Debit Card",
    product: "Bravera Business Visa® Debit",
    last4: "6620",
    network: "Visa Debit",
    holder: "Dakota Ag & Home",
    expires: "11/27",
  },
  {
    id: "credit-rewards",
    accountId: "rewards-card",
    label: "Bravera Rewards Visa",
    product: "BRAVE Visa Signature®",
    last4: "5567",
    network: "Visa Credit",
    holder: "Michael Anderson",
    expires: "04/28",
  },
  {
    id: "credit-business",
    accountId: "business-card",
    label: "Bravera Business Visa",
    product: "BRAVE Visa Platinum® Business",
    last4: "8842",
    network: "Visa Credit",
    holder: "Dakota Ag & Home",
    expires: "08/27",
  },
  {
    id: "debit-private",
    accountId: "private-checking",
    label: "Private Banking Debit",
    product: "Bravera Private Visa® Debit",
    last4: "0001",
    network: "Visa Debit",
    holder: "Michael Anderson",
    expires: "01/29",
  },
];

export const ACCOUNTS: Account[] = [
  {
    id: "checking",
    type: "checking",
    kind: "deposit",
    name: "Checking",
    number: "1234",
    fullNumber: "8010011234",
    routingNumber: BRAVERA_ROUTING,
    balance: 1175.01,
    pendingHold: 13.98,
    balanceLabel: "Available",
    description: "Personal checking",
    canSpend: true,
    apy: "0.05%",
    cardId: "debit-checking",
  },
  {
    id: "savings",
    type: "savings",
    kind: "deposit",
    name: "Savings",
    number: "5678",
    fullNumber: "8020045678",
    routingNumber: BRAVERA_ROUTING,
    balance: 4630.25,
    balanceLabel: "Available",
    description: "Personal savings",
    canSpend: true,
    apy: "0.45%",
  },
  {
    id: "rewards-card",
    type: "credit-cards",
    kind: "credit",
    name: "Rewards Visa",
    number: "5567",
    fullNumber: "4147000000005567",
    balance: 1284.32,
    balanceLabel: "Current balance",
    description: "Rewards credit card",
    apr: "19.24%",
    creditLimit: 5000,
    minimumPayment: 35,
    statementBalance: 1196.89,
    dueDate: "Dec 20",
    cardId: "credit-rewards",
  },
  {
    id: "business",
    type: "business",
    kind: "deposit",
    name: "Business Checking",
    number: "6620",
    fullNumber: "8110096620",
    routingNumber: BRAVERA_ROUTING,
    balance: 48215.9,
    pendingHold: 842.12,
    balanceLabel: "Available",
    description: "Dakota Ag & Home",
    canSpend: true,
    apy: "0.10%",
    cardId: "debit-business",
  },
  {
    id: "business-savings",
    type: "business",
    kind: "deposit",
    name: "Business Savings",
    number: "1187",
    fullNumber: "8120031187",
    routingNumber: BRAVERA_ROUTING,
    balance: 86340.22,
    balanceLabel: "Available",
    description: "Operating reserve",
    canSpend: true,
    apy: "3.85%",
  },
  {
    id: "business-credit",
    type: "business",
    kind: "credit",
    name: "Line of Credit",
    number: "3305",
    fullNumber: "7010083305",
    balance: 55000,
    balanceLabel: "Current balance",
    description: "Revolving business credit line",
    apr: "8.50%",
    creditLimit: 150000,
    minimumPayment: 1250,
    statementBalance: 55000,
    dueDate: "Dec 15",
  },
  {
    id: "high-yield",
    type: "savings",
    kind: "deposit",
    name: "High-Yield Savings",
    number: "7742",
    fullNumber: "8020087742",
    routingNumber: BRAVERA_ROUTING,
    balance: 24118.02,
    balanceLabel: "Available",
    description: "4.10% APY • High-Yield",
    canSpend: true,
    apy: "4.10%",
  },
  {
    id: "vacation",
    type: "savings",
    kind: "deposit",
    name: "Vacation Savings",
    number: "3310",
    fullNumber: "8020023310",
    routingNumber: BRAVERA_ROUTING,
    balance: 3480.75,
    balanceLabel: "Available",
    description: "$6,000.00 savings goal",
    canSpend: true,
    apy: "1.25%",
  },
  {
    id: "auto-loan",
    type: "loans",
    kind: "loan",
    name: "Auto Loan",
    number: "2210",
    fullNumber: "6010042210",
    balance: 14220.44,
    balanceLabel: "Remaining",
    description: "Next payment: $342.18",
    apr: "6.49%",
    nextPayment: 342.18,
    dueDate: "Dec 5",
    originalPrincipal: 23000,
  },
  {
    id: "personal-loan",
    type: "loans",
    kind: "loan",
    name: "Personal Loan",
    number: "8834",
    fullNumber: "6010078834",
    balance: 6120,
    balanceLabel: "Remaining",
    description: "Next payment: $265.00",
    apr: "8.99%",
    nextPayment: 265,
    dueDate: "Dec 12",
    originalPrincipal: 13600,
  },
  {
    id: "heloc",
    type: "loans",
    kind: "credit",
    name: "Home Equity Line",
    number: "7018",
    fullNumber: "6040017018",
    balance: 21500,
    balanceLabel: "Current balance",
    description: "Revolving home equity line",
    apr: "8.25%",
    creditLimit: 60000,
    minimumPayment: 195.5,
    statementBalance: 21500,
    dueDate: "Dec 18",
  },
  {
    id: "mortgage",
    type: "mortgages",
    kind: "loan",
    name: "Home Mortgage",
    number: "0912",
    fullNumber: "5010090912",
    balance: 214508.32,
    balanceLabel: "Principal balance",
    description: "Next payment: $1,687.44",
    apr: "5.875%",
    nextPayment: 1687.44,
    dueDate: "Dec 1",
    originalPrincipal: 241800,
    escrowBalance: 1832.07,
  },
  {
    id: "escrow",
    type: "mortgages",
    kind: "escrow",
    name: "Escrow",
    number: "0913",
    fullNumber: "5020090913",
    balance: 1832.07,
    balanceLabel: "Current balance",
    description: "Tax and insurance reserve",
  },
  {
    id: "business-card",
    type: "credit-cards",
    kind: "credit",
    name: "Business Visa",
    number: "8842",
    fullNumber: "4147000000008842",
    balance: 2310.18,
    balanceLabel: "Current balance",
    description: "Business credit card",
    apr: "17.99%",
    creditLimit: 10000,
    minimumPayment: 60,
    statementBalance: 1991.68,
    dueDate: "Dec 20",
    cardId: "credit-business",
  },
  {
    id: "private-checking",
    type: "private-banking",
    kind: "deposit",
    name: "Private Checking",
    number: "0001",
    fullNumber: "8910000001",
    routingNumber: BRAVERA_ROUTING,
    balance: 84215.44,
    balanceLabel: "Available",
    description: "Private banking",
    canSpend: true,
    apy: "0.75%",
    cardId: "debit-private",
  },
  {
    id: "portfolio",
    type: "private-banking",
    kind: "wealth",
    name: "Core Portfolio",
    number: "4402",
    fullNumber: "9100024402",
    balance: 1942880.18,
    balanceLabel: "Portfolio value",
    description: "Bravera Wealth • +7.8% YTD",
  },
  {
    id: "trust",
    type: "private-banking",
    kind: "wealth",
    name: "Family Legacy Trust",
    number: "7781",
    fullNumber: "9200017781",
    balance: 391204.38,
    balanceLabel: "Account value",
    description: "Trust administration",
  },
];

export const ACCOUNT_BY_ID = Object.fromEntries(
  ACCOUNTS.map((a) => [a.id, a]),
) as Record<string, Account>;

export const ACCOUNT_GROUPS: Record<DashboardType, string[]> = {
  checking: ["checking", "savings", "rewards-card"],
  savings: ["savings", "high-yield", "vacation"],
  business: ["business", "business-savings", "business-credit"],
  loans: ["auto-loan", "personal-loan", "heloc"],
  mortgages: ["mortgage", "escrow", "heloc"],
  "credit-cards": ["rewards-card", "business-card", "checking"],
  "private-banking": ["private-checking", "portfolio", "trust"],
};

/** Latest activity for the currently selected account on a customer dashboard. */
export function recentAccountTransactions(
  transactions: Transaction[],
  accountId: string,
  limit = 6,
): Transaction[] {
  return transactions
    .filter((transaction) => transaction.accountId === accountId)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, Math.max(0, limit));
}

export const EXTERNAL_PAYEES = [
  { id: "payee-utilities", name: "YOUR TOWN UTILITIES", category: "Utilities" },
  { id: "payee-nd-energy", name: "ND ENERGY", category: "Utilities" },
  { id: "payee-plains-power", name: "NORTHERN PLAINS POWER", category: "Utilities" },
  { id: "payee-midco", name: "MIDCO FIBER INTERNET", category: "Internet" },
];

export const SAMPLE_TRANSACTIONS: Transaction[] = [
  {
    id: "cinema",
    accountId: "checking",
    name: "YOUR TOWN CINEMA",
    amount: -7.5,
    date: "2024-11-25",
    description: "YOURTOWNCINEMA #4321 YOUR TOWN ST",
    category: "Entertainment",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241125-4321",
  },
  {
    id: "bbq",
    accountId: "checking",
    name: "GEORGES BBQ & PUB",
    amount: -37.25,
    date: "2024-11-25",
    description: "GEORGESBBQ&PUB YOUR TOWN ST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241125-4319",
  },
  {
    id: "savings-deposit",
    accountId: "savings",
    name: "ATM Deposit",
    amount: 37.25,
    date: "2024-11-25",
    description: "ATM DEPOSIT BRAVERA BANK",
    category: "Deposit",
    status: "Posted",
    method: "Bravera ATM",
    reference: "BRV-241125-8801",
  },
  {
    id: "utilities",
    accountId: "checking",
    name: "YOUR TOWN UTILITIES",
    amount: -76.46,
    date: "2024-11-25",
    description: "YOURTOWNUTILITIES ACH PAYMENT",
    category: "Utilities",
    status: "Posted",
    method: "ACH Debit",
    reference: "BRV-241125-4302",
  },
  {
    id: "restaurant",
    accountId: "checking",
    name: "EL GRAN RESTAURANTE",
    amount: -13.98,
    date: "2024-11-25",
    description: "ELGRANREST#1298461YOURTOWNST",
    category: "Dining",
    status: "Pending",
    method: "Debit Card ••1234",
    reference: "BRV-241125-4290",
  },
  {
    id: "cafe",
    accountId: "checking",
    name: "LE PETITE CAFE",
    amount: -2.61,
    date: "2024-11-24",
    description: "LEPETITECAFE YOUR TOWN ST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241124-3911",
  },
  {
    id: "atm",
    accountId: "checking",
    name: "ATM DEPOSIT",
    amount: 128.52,
    date: "2024-11-24",
    description: "ATM DEPOSIT BRAVERA BANK MAIN ST",
    category: "Deposit",
    status: "Posted",
    method: "Bravera ATM",
    reference: "BRV-241124-3844",
  },
  {
    id: "pastries",
    accountId: "checking",
    name: "HOMETOWN PASTERIES",
    amount: -1.57,
    date: "2024-11-24",
    description: "HOMETOWNPASTERIES YOUR TOWN ST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241124-3802",
  },
  {
    id: "gas",
    accountId: "checking",
    name: "FILLR UP GAS STATION",
    amount: -29.31,
    date: "2024-11-23",
    description: "FILLRUPGAS YOUR TOWN ST",
    category: "Fuel",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241123-2901",
  },
  {
    id: "bbq-previous",
    accountId: "checking",
    name: "GEORGE'S BBQ & PUB",
    amount: -18.36,
    date: "2024-11-23",
    description: "GEORGESBBQ&PUB YOUR TOWN ST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241123-2877",
  },
  {
    id: "gas-previous",
    accountId: "checking",
    name: "Fill'r Up Gas Station",
    amount: -16.04,
    date: "2024-11-23",
    description: "FILLRUPGAS YOUR TOWN ST",
    category: "Fuel",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241123-2810",
  },
  {
    id: "pets",
    accountId: "checking",
    name: "PAMPERED PETS SHOP",
    amount: -219.12,
    date: "2024-11-23",
    description: "PAMPEREDPETS YOUR TOWN ST",
    category: "Shopping",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-241123-2790",
  },
  {
    id: "restaurant-previous",
    accountId: "checking",
    name: "EL GRAN RESTAURANTE",
    amount: -104.8,
    date: "2024-02-04",
    description: "ELGRANREST#1298461YOURTOWNST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-240204-1102",
  },
  {
    id: "restaurant-older",
    accountId: "checking",
    name: "EL GRAN RESTAURANTE",
    amount: -9.54,
    date: "2023-11-02",
    description: "ELGRANREST#1298461YOURTOWNST",
    category: "Dining",
    status: "Posted",
    method: "Debit Card ••1234",
    reference: "BRV-231102-0488",
  },
  {
    id: "savings-interest",
    accountId: "savings",
    name: "INTEREST PAYMENT",
    amount: 15.36,
    date: "2024-11-24",
    description: "MONTHLY INTEREST CREDIT",
    category: "Interest",
    status: "Posted",
    method: "Interest Credit",
  },
  {
    id: "savings-transfer",
    accountId: "savings",
    name: "TRANSFER FROM CHECKING",
    amount: 250,
    date: "2024-11-23",
    description: "SCHEDULED SAVINGS TRANSFER",
    category: "Transfer",
    status: "Posted",
    method: "Internal Transfer",
  },
  {
    id: "yield-interest",
    accountId: "high-yield",
    name: "INTEREST PAYMENT",
    amount: 82.44,
    date: "2024-11-25",
    description: "MONTHLY INTEREST CREDIT",
    category: "Interest",
    status: "Posted",
    method: "Interest Credit",
  },
  {
    id: "holiday-transfer",
    accountId: "vacation",
    name: "AUTOMATIC TRANSFER",
    amount: 150,
    date: "2024-11-24",
    description: "VACATION FUND SAVINGS",
    category: "Transfer",
    status: "Posted",
    method: "Recurring Transfer",
  },
  {
    id: "invoice",
    accountId: "business",
    name: "VER-TECH LABS",
    amount: 4250,
    date: "2024-11-25",
    description: "ACH INVOICE PAYMENT #1042",
    category: "Receivables",
    status: "Posted",
    method: "ACH Credit",
  },
  {
    id: "supplier",
    accountId: "business",
    name: "RED RIVER INDUSTRIAL",
    amount: -3180.45,
    date: "2024-11-25",
    description: "ACH SUPPLIER PAYMENT",
    category: "Payables",
    status: "Posted",
    method: "ACH Debit",
  },
  {
    id: "business-deposit",
    accountId: "business",
    name: "BRANCH DEPOSIT",
    amount: 6900,
    date: "2024-11-24",
    description: "CASH AND CHECK DEPOSIT",
    category: "Deposit",
    status: "Posted",
    method: "Branch Deposit",
  },
  {
    id: "business-power",
    accountId: "business",
    name: "NORTHERN PLAINS POWER",
    amount: -842.12,
    date: "2024-11-24",
    description: "AUTOMATIC UTILITY PAYMENT",
    category: "Utilities",
    status: "Pending",
    method: "ACH Debit",
  },
  {
    id: "fleet",
    accountId: "business",
    name: "FLEETCO",
    amount: -1264.9,
    date: "2024-11-23",
    description: "FLEET OPERATING EXPENSE",
    category: "Operations",
    status: "Posted",
    method: "Business Debit ••6620",
  },
  {
    id: "reserve-interest",
    accountId: "business-savings",
    name: "INTEREST PAYMENT",
    amount: 272.45,
    date: "2024-11-23",
    description: "OPERATING RESERVE INTEREST",
    category: "Interest",
    status: "Posted",
    method: "Interest Credit",
  },
  {
    id: "credit-payment",
    accountId: "business-credit",
    name: "LINE OF CREDIT PAYMENT",
    amount: 1250,
    date: "2024-11-22",
    description: "PAYMENT FROM BUSINESS CHECKING",
    category: "Loan Payment",
    status: "Posted",
    method: "Internal Payment",
  },
  {
    id: "auto-pay",
    accountId: "auto-loan",
    name: "AUTO LOAN PAYMENT",
    amount: 342.18,
    date: "2024-11-25",
    description: "AUTOMATIC PAYMENT FROM CHECKING",
    category: "Loan Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "auto-pay-previous",
    accountId: "auto-loan",
    name: "AUTO LOAN PAYMENT",
    amount: 342.18,
    date: "2024-10-25",
    description: "AUTOMATIC PAYMENT FROM CHECKING",
    category: "Loan Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "personal-pay",
    accountId: "personal-loan",
    name: "PERSONAL LOAN PAYMENT",
    amount: 265,
    date: "2024-11-24",
    description: "AUTOMATIC PAYMENT FROM CHECKING",
    category: "Loan Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "equity-pay",
    accountId: "heloc",
    name: "HOME EQUITY PAYMENT",
    amount: 195.5,
    date: "2024-11-23",
    description: "MONTHLY HOME EQUITY PAYMENT",
    category: "Loan Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "mortgage-pay",
    accountId: "mortgage",
    name: "MORTGAGE PAYMENT",
    amount: 1687.44,
    date: "2024-11-25",
    description: "PRINCIPAL, INTEREST AND ESCROW",
    category: "Mortgage Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "mortgage-pay-previous",
    accountId: "mortgage",
    name: "MORTGAGE PAYMENT",
    amount: 1687.44,
    date: "2024-10-25",
    description: "PRINCIPAL, INTEREST AND ESCROW",
    category: "Mortgage Payment",
    status: "Posted",
    method: "Autopay",
  },
  {
    id: "escrow-pay",
    accountId: "escrow",
    name: "ESCROW CONTRIBUTION",
    amount: 245.34,
    date: "2024-11-25",
    description: "TAX AND INSURANCE RESERVE",
    category: "Escrow",
    status: "Posted",
    method: "Mortgage Split",
  },
  {
    id: "card-market",
    accountId: "rewards-card",
    name: "HARVEST MARKET",
    amount: -87.43,
    date: "2024-11-25",
    description: "GROCERY PURCHASE",
    category: "Groceries",
    status: "Posted",
    method: "Rewards Visa ••5567",
  },
  {
    id: "card-flight",
    accountId: "rewards-card",
    name: "DELTA AIR LINES",
    amount: -412.6,
    date: "2024-11-24",
    description: "AIRLINE TICKET PURCHASE",
    category: "Travel",
    status: "Posted",
    method: "Rewards Visa ••5567",
  },
  {
    id: "card-amazon",
    accountId: "rewards-card",
    name: "AMAZON",
    amount: -96.12,
    date: "2024-11-24",
    description: "ONLINE PURCHASE",
    category: "Shopping",
    status: "Posted",
    method: "Rewards Visa ••5567",
  },
  {
    id: "card-fuel",
    accountId: "rewards-card",
    name: "SHELL",
    amount: -54.2,
    date: "2024-11-23",
    description: "FUEL PURCHASE",
    category: "Fuel",
    status: "Posted",
    method: "Rewards Visa ••5567",
  },
  {
    id: "business-card-charge",
    accountId: "business-card",
    name: "OFFICE SUPPLY CO",
    amount: -318.5,
    date: "2024-11-23",
    description: "BUSINESS CARD PURCHASE",
    category: "Office Supplies",
    status: "Posted",
    method: "Business Visa ••8842",
  },
  {
    id: "private-deposit",
    accountId: "private-checking",
    name: "TRUST DISTRIBUTION",
    amount: 5000,
    date: "2024-11-25",
    description: "FAMILY LEGACY TRUST DISTRIBUTION",
    category: "Distribution",
    status: "Posted",
    method: "Trust Transfer",
  },
  {
    id: "private-charity",
    accountId: "private-checking",
    name: "COMMUNITY FOUNDATION",
    amount: -250,
    date: "2024-11-24",
    description: "CHARITABLE CONTRIBUTION",
    category: "Charitable Giving",
    status: "Posted",
    method: "ACH Debit",
  },
  {
    id: "portfolio-dividend",
    accountId: "portfolio",
    name: "US EQUITY FUND DIVIDEND",
    amount: 812.55,
    date: "2024-11-25",
    description: "DIVIDEND REINVESTMENT",
    category: "Dividend",
    status: "Posted",
    method: "Reinvested",
  },
  {
    id: "trust-distribution",
    accountId: "trust",
    name: "FAMILY DISTRIBUTION",
    amount: -5000,
    date: "2024-11-25",
    description: "SCHEDULED TRUST DISTRIBUTION",
    category: "Distribution",
    status: "Posted",
    method: "Trust Transfer",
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
  accountHolder?: string;
  cardLabel?: string;
  routingNumber?: string;
  accountNumber?: string;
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

export const DEFAULT_PAYEES: Payee[] = [
  { id: "py-1", name: "YOUR TOWN UTILITIES", nickname: "Electric & water", category: "Utilities", deliveryMethod: "electronic", accountNumber: "8891002341", paymentLeadDays: 2, createdAt: "2023-06-14" },
  { id: "py-2", name: "MIDCO FIBER INTERNET", nickname: "Internet", category: "Internet", deliveryMethod: "electronic", accountNumber: "3320991188", paymentLeadDays: 2, createdAt: "2023-09-02" },
  { id: "py-3", name: "GEICO AUTO INSURANCE", nickname: "Car insurance", category: "Insurance", deliveryMethod: "electronic", accountNumber: "7788440210", paymentLeadDays: 3, createdAt: "2022-04-19" },
  { id: "py-4", name: "BISMARCK TRIBUNE", nickname: "Newspaper", category: "Subscriptions", deliveryMethod: "check", accountNumber: "SUB-4471", mailingAddress: "PO Box 1208, Bismarck, ND 58502", paymentLeadDays: 7, createdAt: "2024-01-08" },
];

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
  email: "michael.anderson@example.com",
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
