/** Seeded demo accounts for Justine Carrillo's Bravera mobile preview. */

export type AccountKind = "deposit" | "credit" | "loan" | "escrow" | "wealth";

export type SeedAccount = {
  id: string;
  name: string;
  kind: AccountKind;
  type: string;
  number: string;
  fullNumber: string;
  balance: number;
  balanceLabel: string;
  description: string;
  canSpend?: boolean;
};

export const SEED_ACCOUNTS: SeedAccount[] = [
  {
    id: "daily",
    name: "Daily",
    kind: "deposit",
    type: "checking",
    number: "5944",
    fullNumber: "801005944",
    balance: 3.6,
    balanceLabel: "Balance",
    description: "Everyday checking",
    canSpend: true,
  },
  {
    id: "money-mk",
    name: "Money MK 0001",
    kind: "deposit",
    type: "checking",
    number: "3600",
    fullNumber: "802003600",
    balance: 0,
    balanceLabel: "Balance",
    description: "Money market",
    canSpend: true,
  },
];

export const ACCOUNT_BY_ID = Object.fromEntries(
  SEED_ACCOUNTS.map((account) => [account.id, account]),
) as Record<string, SeedAccount>;
