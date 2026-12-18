import { isOperationalStaffRole } from "./staffAccess.js";

export function correctionBalanceDelta(status: string, previousAmountCents: number, nextAmountCents: number) {
  return status === "Posted" ? nextAmountCents - previousAmountCents : 0;
}

export function removalBalanceReversal(status: string, amountCents: number) {
  return status === "Posted" ? -amountCents : 0;
}

export function isDisputeRefundEligible(status: string, refundTransactionId: string | null | undefined) {
  return ["open", "investigating"].includes(status)
    && !refundTransactionId;
}

export function wouldOverdrawDeposit(
  role: string,
  accountKind: string,
  currentBalanceCents: number,
  balanceDeltaCents: number,
) {
  return !isOperationalStaffRole(role)
    && accountKind === "deposit"
    && balanceDeltaCents < 0
    && currentBalanceCents + balanceDeltaCents < 0;
}

export type StaffTransactionAuditSnapshot = {
  name: string;
  amountCents: number;
  date: string;
  description: string;
};

export function transactionCorrectionAuditDetail(
  transactionId: string,
  accountId: string,
  status: string,
  previous: StaffTransactionAuditSnapshot,
  next: StaffTransactionAuditSnapshot,
  balanceDeltaCents: number,
) {
  return {
    transactionId,
    accountId,
    status,
    previous: { ...previous },
    next: { ...next },
    balanceDeltaCents,
  };
}
