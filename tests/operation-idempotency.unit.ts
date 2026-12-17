import assert from "node:assert/strict";
import test from "node:test";
import { operationFingerprint, type OperationIdentity } from "../server/operationIdempotency.js";

const identity: OperationIdentity = {
  kind: "transfer",
  sourceId: "checking-1",
  destinationId: "savings-1",
  cents: 12500,
  payee: "",
  memo: "monthly savings",
  frequency: "Monthly",
};

test("a retried operation has the same stable fingerprint", () => {
  assert.equal(operationFingerprint(identity), operationFingerprint({ ...identity }));
});

test("changing any financial operation field changes its fingerprint", () => {
  for (const changed of [
    { ...identity, kind: "pay" as const },
    { ...identity, sourceId: "checking-2" },
    { ...identity, destinationId: "savings-2" },
    { ...identity, cents: 12501 },
    { ...identity, payee: "Utility Company" },
    { ...identity, memo: "different memo" },
    { ...identity, frequency: "Weekly" as const },
  ]) {
    assert.notEqual(operationFingerprint(changed), operationFingerprint(identity));
  }
});
