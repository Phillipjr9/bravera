import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Vercel's deployed function bundle is read-only; this store is only a demo fallback.
// Use temporary storage there so importing the API does not fail on a write to the bundle.
const DATA_DIR = process.env.VERCEL ? path.join(tmpdir(), "bravera-demo-data") : path.join(__dirname, "data");
const STORE_PATH = path.join(DATA_DIR, "bank-store.json");

export const DEFAULT_USER_ID = "justine.carrillo";
export const DEFAULT_PASSWORD = "bravera2024";
export const DEFAULT_PIN = "1234";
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
  phone?: string;
  address?: string;
};

export type SessionRecord = {
  token: string;
  userId: string;
  expiresAt: number;
  pinVerified: boolean;
};

export type Transaction = {
  id: string;
  accountId: string;
  name: string;
  amount: number;
  date: string;
  description: string;
  category?: string;
  status?: "Posted" | "Pending" | "Cancelled";
  method?: string;
  reference?: string;
  cancellableZelle?: boolean;
  zelleRecipient?: string;
  metadata?: { simulated?: unknown; generator?: unknown; eventType?: unknown; originalLogoId?: unknown; [key: string]: unknown } | null;
};

export type Ledger = {
  adjustments: Record<string, number>;
  transactions: Transaction[];
};

export type StoredCustomerMessage = {
  id: string;
  sender: "customer" | "staff";
  staffName: string;
  body: string;
  createdAt: string;
};

type StoreFile = {
  users: BankUser[];
  sessions: SessionRecord[];
  ledgers: Record<string, Ledger>;
  messages: Record<string, StoredCustomerMessage[]>;
};

const EMPTY_LEDGER: Ledger = { adjustments: {}, transactions: [] };

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString("hex");
}

export function createPasswordRecord(password: string) {
  const salt = randomBytes(16).toString("hex");
  return { salt, passwordHash: hashPassword(password, salt) };
}

export function createPinRecord(pin: string) {
  const pinSalt = randomBytes(16).toString("hex");
  return { pinSalt, pinHash: hashPassword(pin, pinSalt) };
}

export function verifyPassword(user: BankUser, password: string) {
  const actual = Buffer.from(hashPassword(password, user.salt), "hex");
  const expected = Buffer.from(user.passwordHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function userHasPin(user: BankUser) {
  return Boolean(user.pinHash && user.pinSalt);
}

export function verifyPin(user: BankUser, pin: string) {
  if (!user.pinHash || !user.pinSalt) return false;
  const actual = Buffer.from(hashPassword(pin, user.pinSalt), "hex");
  const expected = Buffer.from(user.pinHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isValidPin(pin: string) {
  return /^\d{4}$/.test(pin);
}

function seedStore(): StoreFile {
  const password = createPasswordRecord(DEFAULT_PASSWORD);
  const pin = createPinRecord(DEFAULT_PIN);
  return {
    users: [
      {
        id: "user-justine",
        userId: DEFAULT_USER_ID,
        ...password,
        ...pin,
        first: "Justine",
        last: "Carrillo",
        email: "zjxiera10@example.com",
        memberSince: "2019",
        phone: "",
        address: "",
      },
    ],
    sessions: [],
    ledgers: { [DEFAULT_USER_ID]: { adjustments: {}, transactions: [] } },
    messages: {},
  };
}

function migrateStore(store: StoreFile): StoreFile {
  if (!store.messages || typeof store.messages !== "object") store.messages = {};
  for (const user of store.users) {
    if (user.userId === DEFAULT_USER_ID && !userHasPin(user)) {
      Object.assign(user, createPinRecord(DEFAULT_PIN));
    }
  }
  for (const session of store.sessions) {
    if (typeof session.pinVerified !== "boolean") session.pinVerified = false;
  }
  return store;
}

function load(): StoreFile {
  try {
    const raw = readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoreFile;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.sessions) || !parsed.ledgers) {
      return seedStore();
    }
    return migrateStore(parsed);
  } catch {
    return seedStore();
  }
}

let cache = load();

function persist() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(STORE_PATH, JSON.stringify(cache, null, 2));
}

persist();

export function publicUser(user: BankUser, includeContact = true) {
  return {
    first: user.first,
    last: user.last,
    email: user.email,
    memberSince: user.memberSince,
    userId: user.userId,
    hasPin: userHasPin(user),
    ...(includeContact ? { phone: user.phone || "", address: user.address || "" } : {}),
  };
}

export function listBankingUsers() {
  return cache.users.map((user) => ({
    userId: user.userId,
    first: user.first,
    last: user.last,
    email: user.email,
    memberSince: user.memberSince,
    hasPin: userHasPin(user),
  }));
}

export function setUserPin(userId: string, pin: string) {
  if (!isValidPin(pin)) return { error: "PIN must be exactly 4 digits." as const };
  const user = findUserByLogin(userId);
  if (!user) return { error: "Customer not found." as const };
  Object.assign(user, createPinRecord(pin));
  for (const session of cache.sessions) {
    if (session.userId === user.userId) session.pinVerified = false;
  }
  persist();
  return { user };
}

export function findUserByLogin(userId: string) {
  const needle = userId.trim().toLowerCase();
  return cache.users.find(
    (user) => user.userId.toLowerCase() === needle || user.email.toLowerCase() === needle,
  );
}

export function createUser(input: {
  userId: string;
  password: string;
  first: string;
  last: string;
  email: string;
  phone?: string;
  address?: string;
}) {
  const existing = findUserByLogin(input.userId) || findUserByLogin(input.email);
  if (existing) return { error: "That user ID or email is already in use." as const };
  const password = createPasswordRecord(input.password);
  const user: BankUser = {
    id: `user-${randomBytes(8).toString("hex")}`,
    userId: input.userId.trim().toLowerCase(),
    ...password,
    first: input.first.trim(),
    last: input.last.trim(),
    email: input.email.trim().toLowerCase(),
    memberSince: new Date().getFullYear().toString(),
    phone: input.phone?.trim() || "",
    address: input.address?.trim() || "",
  };
  cache.users.push(user);
  cache.ledgers[user.userId] = { adjustments: {}, transactions: [] };
  persist();
  return { user };
}

export function setUserContactDetails(userId: string, input: { phone: string; address: string; email: string }) {
  const user = findUserByLogin(userId);
  if (!user) return { error: "Customer not found." as const };
  if (cache.users.some((candidate) => candidate.userId !== user.userId && candidate.email.toLowerCase() === input.email.toLowerCase())) return { error: "That email address is already in use." as const };
  user.phone = input.phone;
  user.address = input.address;
  user.email = input.email;
  persist();
  return { user };
}

export function deleteUser(userId: string) {
  const normalizedUserId = userId.trim().toLowerCase();
  const matches = (value: string) => value.trim().toLowerCase() === normalizedUserId;
  const userCount = cache.users.length;
  const sessionCount = cache.sessions.length;
  cache.users = cache.users.filter((item) => !matches(item.userId));
  cache.sessions = cache.sessions.filter((session) => !matches(session.userId));
  let changed = cache.users.length !== userCount || cache.sessions.length !== sessionCount;
  // Also remove orphaned mirrors left by older deletion implementations. They
  // must not survive merely because the local user row is already absent.
  for (const key of Object.keys(cache.ledgers)) {
    if (matches(key)) {
      delete cache.ledgers[key];
      changed = true;
    }
  }
  for (const key of Object.keys(cache.messages)) {
    if (matches(key)) {
      delete cache.messages[key];
      changed = true;
    }
  }
  if (changed) persist();
  return changed;
}

export function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const record: SessionRecord = {
    token,
    userId,
    expiresAt: Date.now() + SESSION_MS,
    pinVerified: false,
  };
  cache.sessions = cache.sessions.filter(
    (session) => session.expiresAt > Date.now() && session.userId !== userId,
  );
  cache.sessions.push(record);
  persist();
  return record;
}

export function sessionFromToken(token: string | undefined) {
  if (!token) return null;
  return cache.sessions.find((item) => item.token === token && item.expiresAt > Date.now()) ?? null;
}

export function setSessionPinVerified(token: string | undefined, pinVerified: boolean) {
  const session = sessionFromToken(token);
  if (!session) return null;
  session.pinVerified = pinVerified;
  persist();
  return session;
}

export function destroySession(token: string | undefined) {
  if (!token) return;
  cache.sessions = cache.sessions.filter((session) => session.token !== token);
  persist();
}

export function userFromToken(token: string | undefined) {
  if (!token) return null;
  const session = cache.sessions.find(
    (item) => item.token === token && item.expiresAt > Date.now(),
  );
  if (!session) return null;
  return cache.users.find((user) => user.userId === session.userId) ?? null;
}

export function getLedger(userId: string): Ledger {
  const ledger = cache.ledgers[userId];
  if (!ledger) {
    cache.ledgers[userId] = { adjustments: {}, transactions: [] };
    persist();
    return cache.ledgers[userId];
  }
  return ledger;
}

export function setLedger(userId: string, ledger: Ledger) {
  cache.ledgers[userId] = ledger;
  persist();
  return ledger;
}

export function resetLedger(userId: string) {
  cache.ledgers[userId] = { adjustments: {}, transactions: [] };
  persist();
  return cache.ledgers[userId];
}

export function listCustomerMessages(userId: string) {
  return cache.messages[userId] ?? [];
}

export function addCustomerMessage(userId: string, body: string) {
  const message: StoredCustomerMessage = {
    id: `msg-${randomBytes(12).toString("hex")}`,
    sender: "customer",
    staffName: "Customer",
    body,
    createdAt: new Date().toISOString(),
  };
  cache.messages[userId] = [...(cache.messages[userId] ?? []), message].slice(-500);
  persist();
  return message;
}

export function setUserPassword(userId: string, password: string) {
  if (password.length < 8) return { error: "Password must be at least 8 characters." as const };
  const user = findUserByLogin(userId);
  if (!user) return { error: "Customer not found." as const };
  // The fallback store keeps one live session per user; preserve the caller's
  // PIN-verified state, matching the database-backed password-change path.
  Object.assign(user, createPasswordRecord(password));
  persist();
  return { user };
}

export { EMPTY_LEDGER };
