import { createHash } from "node:crypto";

const STAFF_FUNDING_IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,160}$/;

export type StaffFundingIdentity = {
  staffId: string;
  userId: string;
  accountId: string;
  amountCents: number;
};

export function isValidStaffFundingIdempotencyKey(value: string) {
  return STAFF_FUNDING_IDEMPOTENCY_KEY.test(value);
}

/** Derive one durable transaction ID for every retry of the same staff request. */
export function staffFundingTransactionId(staffId: string, userId: string, idempotencyKey: string) {
  const digest = createHash("sha256").update(`${staffId}\u0000${userId}\u0000${idempotencyKey}`).digest("hex");
  return `staff-fund-${digest}`;
}

export function matchesStaffFundingIdentity(
  existing: StaffFundingIdentity,
  requested: StaffFundingIdentity,
) {
  return existing.staffId === requested.staffId
    && existing.userId === requested.userId
    && existing.accountId === requested.accountId
    && existing.amountCents === requested.amountCents;
}
