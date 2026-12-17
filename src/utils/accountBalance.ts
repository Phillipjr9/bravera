/**
 * Server-backed account balances already include ledger_adjustments. In local
 * preview mode, the balance still needs the in-memory ledger adjustment applied.
 */
export function accountBalanceWithAdjustment(
  accountBalance: number,
  ledgerAdjustment: number,
  accountBalanceIncludesAdjustment: boolean,
) {
  const total = accountBalance + (accountBalanceIncludesAdjustment ? 0 : ledgerAdjustment);
  return Math.max(0, Math.round(total * 100) / 100);
}
