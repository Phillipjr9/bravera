/** Seeded accounts. */

export type AccountKind = "deposit" | "credit" | "loan" | "escrow" | "wealth";

export type SeedAccount = {
  id: string;
  name: string;
  kind: AccountKind;
  type: string;
  number: string;
  balance: number;
  canSpend?: boolean;
};

export const SEED_ACCOUNTS: SeedAccount[] = [
  { id: "checking", name: "Checking", kind: "deposit", type: "checking", number: "1234", balance: 1175.01, canSpend: true },
  { id: "savings", name: "Savings", kind: "deposit", type: "savings", number: "5678", balance: 4630.25, canSpend: true },
  { id: "rewards-card", name: "Rewards Visa", kind: "credit", type: "credit-cards", number: "5567", balance: 1284.32 },
  { id: "business", name: "Business Checking", kind: "deposit", type: "business-checking", number: "6620", balance: 48215.9, canSpend: true },
  { id: "business-savings", name: "Business Savings", kind: "deposit", type: "business-savings", number: "1187", balance: 86340.22, canSpend: true },
  { id: "business-credit", name: "Line of Credit", kind: "credit", type: "credit-cards", number: "3305", balance: 55000 },
  { id: "high-yield", name: "High-Yield Savings", kind: "deposit", type: "savings", number: "7742", balance: 24118.02, canSpend: true },
  { id: "vacation", name: "Vacation Savings", kind: "deposit", type: "savings", number: "3310", balance: 3480.75, canSpend: true },
  { id: "auto-loan", name: "Auto Loan", kind: "loan", type: "loans", number: "2210", balance: 14220.44 },
  { id: "personal-loan", name: "Personal Loan", kind: "loan", type: "loans", number: "8834", balance: 6120 },
  { id: "heloc", name: "Home Equity Line", kind: "credit", type: "loans", number: "7018", balance: 21500 },
  { id: "mortgage", name: "Home Mortgage", kind: "loan", type: "mortgages", number: "0912", balance: 214508.32 },
  { id: "escrow", name: "Escrow", kind: "escrow", type: "mortgages", number: "0913", balance: 1832.07 },
  { id: "business-card", name: "Business Visa", kind: "credit", type: "credit-cards", number: "8842", balance: 2310.18 },
  { id: "private-checking", name: "Private Checking", kind: "deposit", type: "private-banking", number: "0001", balance: 84215.44, canSpend: true },
  { id: "portfolio", name: "Core Portfolio", kind: "wealth", type: "private-banking", number: "4402", balance: 1942880.18 },
  { id: "trust", name: "Family Legacy Trust", kind: "wealth", type: "private-banking", number: "7781", balance: 391204.38 },
];

export const ACCOUNT_BY_ID = Object.fromEntries(
  SEED_ACCOUNTS.map((account) => [account.id, account]),
) as Record<string, SeedAccount>;
