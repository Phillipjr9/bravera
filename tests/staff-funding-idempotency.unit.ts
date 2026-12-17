import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidStaffFundingIdempotencyKey,
  matchesStaffFundingIdentity,
  staffFundingTransactionId,
} from "../server/staffFundingIdempotency.js";

const request = {
  staffId: "staff-1",
  userId: "customer.one",
  accountId: "account-checking",
  amountCents: 1025,
};

test("staff funding request keys are bounded and restricted to safe characters", () => {
  assert.equal(isValidStaffFundingIdempotencyKey("1234567890abcdef"), true);
  assert.equal(isValidStaffFundingIdempotencyKey("1234567890abcde"), false);
  assert.equal(isValidStaffFundingIdempotencyKey("x".repeat(161)), false);
  assert.equal(isValidStaffFundingIdempotencyKey("key with spaces 1234"), false);
});

test("retries derive the same transaction ID while separate requests remain distinct", () => {
  const firstId = staffFundingTransactionId(request.staffId, request.userId, "request-key-0001");
  assert.equal(staffFundingTransactionId(request.staffId, request.userId, "request-key-0001"), firstId);
  assert.notEqual(staffFundingTransactionId(request.staffId, request.userId, "request-key-0002"), firstId);
  assert.notEqual(staffFundingTransactionId("staff-2", request.userId, "request-key-0001"), firstId);
  assert.notEqual(staffFundingTransactionId(request.staffId, "customer.two", "request-key-0001"), firstId);
  assert.match(firstId, /^staff-fund-[a-f0-9]{64}$/);
});

test("a deterministic ID can only be replayed for the same funding identity", () => {
  assert.equal(matchesStaffFundingIdentity(request, { ...request }), true);
  for (const changed of [
    { ...request, staffId: "staff-2" },
    { ...request, userId: "customer.two" },
    { ...request, accountId: "account-savings" },
    { ...request, amountCents: 1026 },
  ]) {
    assert.equal(matchesStaffFundingIdentity(request, changed), false);
  }
});
