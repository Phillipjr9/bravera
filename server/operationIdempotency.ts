import { createHash } from "node:crypto";

export type OperationIdentity = {
  kind: "transfer" | "deposit" | "pay";
  sourceId: string;
  destinationId: string;
  cents: number;
  payee: string;
  memo: string;
  frequency: "One-time" | "Weekly" | "Monthly";
};

/** Stable fingerprint so one request reference cannot replay different financial details. */
export function operationTransactionId(userId: string, reference: string) {
  const digest = createHash("sha256").update(`${userId}\u0000${reference}`).digest("hex");
  return `operation-${digest}`;
}

export function operationFingerprint(identity: OperationIdentity) {
  return createHash("sha256").update(JSON.stringify({
    kind: identity.kind,
    sourceId: identity.sourceId,
    destinationId: identity.destinationId,
    cents: identity.cents,
    payee: identity.payee,
    memo: identity.memo,
    frequency: identity.frequency,
  })).digest("hex");
}
