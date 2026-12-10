import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const STORE_PATH = process.env.BRAVERA_STORE_PATH || path.join(DATA_DIR, "bank-store.json");

export const DEFAULT_USER_ID = "michael.anderson";
export const DEFAULT_PASSWORD = "bravera2024";
export const DEFAULT_PIN = "1234";
export const SESSION_COOKIE = "bravera_session";
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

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
  /** Exact server timestamp used for rolling limits; legacy rows may only have a date. */
  createdAt?: string;
  description: string;
  category?: string;
  status?: "Posted" | "Pending" | "Cancelled";
  method?: string;
  reference?: string;
  cancellableZelle?: boolean;
  zelleRecipient?: string;
};

export type Ledger = {
  adjustments: Record<string, number>;
  transactions: Transaction[];
};

type StoreFile = {
  users: BankUser[];
  sessions: SessionRecord[];
  ledgers: Record<string, Ledger>;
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
        id: "user-michael",
        userId: DEFAULT_USER_ID,
        ...password,
        ...pin,
        first: "Michael",
        last: "Anderson",
        email: "michael.anderson@example.com",
        memberSince: "2019",
      },
    ],
    sessions: [],
    ledgers: { [DEFAULT_USER_ID]: { adjustments: {}, transactions: [] } },
  };
}

function migrateStore(store: StoreFile): StoreFile {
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
  mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  const temporaryPath = `${STORE_PATH}.tmp`;
  writeFileSync(temporaryPath, JSON.stringify(cache, null, 2), { mode: 0o600 });
  renameSync(temporaryPath, STORE_PATH);
}

function commitStore(next: StoreFile) {
  const previous = cache;
  cache = next;
  try { persist(); } catch (error) { cache = previous; throw error; }
}

persist();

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

export function listBankingUsers() {
  return cache.users.map((user) => ({
    id: user.id,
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
  const updated = { ...user, ...createPinRecord(pin) };
  commitStore({
    ...cache,
    users: cache.users.map((item) => item.id === user.id ? updated : item),
    sessions: cache.sessions.map((session) => session.userId === user.userId ? { ...session, pinVerified: false } : session),
  });
  return { user: updated };
}

export function assignTemporaryPinIfMissing(user: BankUser) {
  if (userHasPin(user)) return null;
  const initialPin = randomInt(0, 10_000).toString().padStart(4, "0");
  const updated = { ...user, ...createPinRecord(initialPin) };
  commitStore({ ...cache, users: cache.users.map((item) => item.id === user.id ? updated : item) });
  Object.assign(user, updated);
  return initialPin;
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
}) {
  const existing = findUserByLogin(input.userId) || findUserByLogin(input.email);
  if (existing) return { error: "That user ID or email is already in use." as const };
  const password = createPasswordRecord(input.password);
  const initialPin = randomInt(0, 10_000).toString().padStart(4, "0");
  const pin = createPinRecord(initialPin);
  const user: BankUser = {
    id: `user-${randomBytes(8).toString("hex")}`,
    userId: input.userId.trim().toLowerCase(),
    ...password,
    ...pin,
    first: input.first.trim(),
    last: input.last.trim(),
    email: input.email.trim().toLowerCase(),
    memberSince: new Date().getFullYear().toString(),
  };
  commitStore({
    ...cache,
    users: [...cache.users, user],
    ledgers: { ...cache.ledgers, [user.userId]: { adjustments: {}, transactions: [] } },
  });
  return { user, initialPin };
}

export function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const record: SessionRecord = {
    token,
    userId,
    expiresAt: Date.now() + SESSION_MS,
    pinVerified: false,
  };
  // Preserve other active sessions for this user (multiple tabs/devices are valid).
  // Expire stale sessions, but do not silently revoke a browser's session on each login.
  const sessions = cache.sessions.filter((session) => session.expiresAt > Date.now());
  commitStore({ ...cache, sessions: [...sessions, record] });
  return record;
}

export function sessionFromToken(token: string | undefined) {
  if (!token) return null;
  return cache.sessions.find((item) => item.token === token && item.expiresAt > Date.now()) ?? null;
}

export function setSessionPinVerified(token: string | undefined, pinVerified: boolean) {
  const session = sessionFromToken(token);
  if (!session) return null;
  const updated = { ...session, pinVerified };
  commitStore({ ...cache, sessions: cache.sessions.map((item) => item.token === token ? updated : item) });
  return updated;
}

export function destroySession(token: string | undefined) {
  if (!token) return;
  commitStore({ ...cache, sessions: cache.sessions.filter((session) => session.token !== token) });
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
    const emptyLedger = { adjustments: {}, transactions: [] };
    commitStore({ ...cache, ledgers: { ...cache.ledgers, [userId]: emptyLedger } });
    return emptyLedger;
  }
  return ledger;
}

export function setLedger(userId: string, ledger: Ledger) {
  commitStore({ ...cache, ledgers: { ...cache.ledgers, [userId]: ledger } });
  return ledger;
}

export function deleteBankingUser(userId: string) {
  const user = findUserByLogin(userId);
  if (!user) return false;
  const ledgers = { ...cache.ledgers };
  delete ledgers[user.userId];
  commitStore({
    ...cache,
    users: cache.users.filter((item) => item.id !== user.id),
    sessions: cache.sessions.filter((session) => session.userId !== user.userId),
    ledgers,
  });
  return true;
}

export { EMPTY_LEDGER };
