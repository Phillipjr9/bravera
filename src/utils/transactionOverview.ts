export type OverviewTransaction = { accountId: string; date: string };

export function selectCustomerHistoryRows<T extends { accountId: string }>(
  transactions: readonly T[],
  selectedAccountId: string,
  showAllAccounts: boolean,
): T[] {
  return transactions.filter((transaction) => showAllAccounts || transaction.accountId === selectedAccountId);
}

/** Most recent activity across every account currently shown to the customer. */
export function selectDashboardOverviewTransactions<T extends OverviewTransaction>(
  transactions: readonly T[],
  accountIds: readonly string[],
  limit = 6,
): T[] {
  const visibleAccounts = new Set(accountIds);
  return transactions
    .filter((transaction) => visibleAccounts.has(transaction.accountId))
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, Math.max(0, limit));
}
