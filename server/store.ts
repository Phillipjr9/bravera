import { scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "bravera_session";
export const STAFF_COOKIE = "bravera_staff";
export const STAFF_EMAIL_COOKIE = "bravera_staff_email";
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export type StaffRole = "super_admin" | "limited_admin" | "compliance" | "teller";

export type BankUser = {
  id: string;
  userId: string;
  passwordHash: string;
  salt: string;
  pinHash?: string;
  pinSalt?: string;
  first: string;
  last: string;
  email: string;
  memberSince: string;
};

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString("hex");
}

function safeMatch(actualHex: string, expectedHex: string) {
  const actual = Buffer.from(actualHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function verifyPassword(user: BankUser, password: string) {
  return safeMatch(hashPassword(password, user.salt), user.passwordHash);
}

export function userHasPin(user: BankUser) {
  return Boolean(user.pinHash && user.pinSalt);
}

export function verifyPin(user: BankUser, pin: string) {
  if (!user.pinHash || !user.pinSalt) return false;
  return safeMatch(hashPassword(pin, user.pinSalt), user.pinHash);
}

export function isValidPin(pin: string) {
  return /^\d{4}$/.test(pin);
}

export function publicUser(user: BankUser) {
  return {
    first: user.first,
    last: user.last,
    email: user.email,
    memberSince: user.memberSince,
    userId: user.userId,
    hasPin: userHasPin(user),
  };
}
