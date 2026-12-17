import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import postgres from "postgres";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { ACCOUNT_BY_ID, SEED_ACCOUNTS } from "./accounts.js";
import { CARDS } from "../src/data/mobileBanking.js";
import { decryptAccountNumber, encryptAccountNumber, generateAccountNumber } from "./accountNumbers.js";
import { canAccessCustomerScope, isOperationalStaffRole } from "./staffAccess.js";
import {
  buildHistoryPeriods,
  generateSimulatedHistory,
  HISTORY_TRANSACTION_INSERT_BATCH_SIZE,
  isValidHistoryDate,
  type HistoryCadence,
  type HistoryAccount,
} from "./transactionHistoryGenerator.js";
import {
  isValidStaffFundingIdempotencyKey,
  matchesStaffFundingIdentity,
  staffFundingTransactionId,
} from "./staffFundingIdempotency.js";
import {
  correctionBalanceDelta,
  isDisputeRefundEligible,
  removalBalanceReversal,
  transactionCorrectionAuditDetail,
  wouldOverdrawDeposit,
} from "./staffTransactionBalance.js";
import { applyOperation, availableBalance, customerDailyDebitSpendCents, validateOperation, type BankingOperation } from "./ledger.js";
import { operationFingerprint, operationTransactionId } from "./operationIdempotency.js";
import { withoutSimulatedHistoryTransactions } from "../src/utils/customerTransactionDisplay.js";
import { staffHistoryShortDescription } from "../src/data/staffTransactionDescriptions.js";
import {
  SESSION_COOKIE,
  SESSION_MS,
  DEFAULT_USER_ID,
  STAFF_COOKIE,
  STAFF_EMAIL_COOKIE,
  addCustomerMessage,
  createSession,
  createUser,
  destroySession,
  findUserByLogin,
  getLedger,
  isValidPin,
  listCustomerMessages,
  publicUser,
  resetLedger,
  sessionFromToken,
  setLedger,
  setSessionPinVerified,
  setUserContactDetails,
  setUserPassword,
  setUserPin,
  userFromToken,
  userHasPin,
  verifyPassword,
  verifyPin,
  type BankUser,
  type Ledger,
  type StaffRole,
} from "./store.js";

const app = express();
const staffSql = process.env.DATABASE_URL
  ? postgres(process.env.DATABASE_URL, { ssl: "require", max: 5, prepare: false })
  : null;

function customerVisibleLedger(ledger: Ledger): Ledger {
  return {
    ...ledger,
    transactions: withoutSimulatedHistoryTransactions(ledger.transactions),
  };
}

app.disable("x-powered-by");
app.use(
  cors({
    origin: [
      "http://localhost:3001",
      "http://127.0.0.1:3001",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ],
    credentials: true,
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

type CustomerSessionUser = BankUser & { sessionPinVerified: boolean; databaseBacked: boolean };

async function currentUser(req: Request): Promise<CustomerSessionUser | null> {
  const token = String(req.cookies?.[SESSION_COOKIE] || "");
  if (!token) return null;
  if (staffSql) {
    const rows = await staffSql`
      SELECT u.id, u.user_id, u.email, u.password_hash, u.password_salt, u.pin_hash, u.pin_salt,
        u.first_name, u.last_name, u.member_since, u.phone_number, u.mailing_address, u.is_restricted, s.pin_verified
      FROM sessions s JOIN users u ON u.user_id = s.user_id
      WHERE s.token = ${staffTokenHash(token)} AND s.expires_at > now() LIMIT 1`;
    const record = rows[0];
    if (!record || record.is_restricted) return null;
    return { id: String(record.id), userId: String(record.user_id), email: String(record.email), passwordHash: String(record.password_hash), salt: String(record.password_salt), pinHash: record.pin_hash ? String(record.pin_hash) : undefined, pinSalt: record.pin_salt ? String(record.pin_salt) : undefined, first: String(record.first_name), last: String(record.last_name), memberSince: String(record.member_since), phone: String(record.phone_number || ""), address: String(record.mailing_address || ""), sessionPinVerified: Boolean(record.pin_verified), databaseBacked: true };
  }
  const local = userFromToken(token);
  return local ? { ...local, sessionPinVerified: Boolean(sessionFromToken(token)?.pinVerified), databaseBacked: false } : null;
}

async function requireUser(req: Request, res: Response) {
  const user = await currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Sign in first." });
    return null;
  }
  return user;
}

async function requireUnlockedUser(req: Request, res: Response) {
  const user = await requireUser(req, res);
  if (!user) return null;
  if (!user.sessionPinVerified) {
    res.status(403).json({ error: "Enter your PIN to continue." });
    return null;
  }
  if (staffSql) {
    const rows = await staffSql`SELECT is_restricted FROM users WHERE lower(user_id) = ${user.userId.toLowerCase()} LIMIT 1`;
    if (rows[0]?.is_restricted) {
      res.status(403).json({ error: "Customer access is restricted. Contact the bank for assistance." });
      return null;
    }
  }
  return user;
}

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MS,
  });
}

const STAFF_ROLES: StaffRole[] = ["super_admin", "limited_admin", "compliance", "teller"];
type AccountProduct = { kind: string; dashboardType: string; canSpend: boolean };
const ACCOUNT_PRODUCTS: Record<string, AccountProduct> = {
  checking: { kind: "deposit", dashboardType: "checking", canSpend: true },
  savings: { kind: "deposit", dashboardType: "savings", canSpend: true },
  business: { kind: "deposit", dashboardType: "business", canSpend: true },
  private_checking: { kind: "deposit", dashboardType: "private-banking", canSpend: true },
  credit_card: { kind: "credit", dashboardType: "credit-cards", canSpend: false },
  personal_loan: { kind: "loan", dashboardType: "loans", canSpend: false },
  mortgage: { kind: "loan", dashboardType: "mortgages", canSpend: false },
  escrow: { kind: "escrow", dashboardType: "mortgages", canSpend: false },
  investment: { kind: "wealth", dashboardType: "private-banking", canSpend: false },
};
const CUSTOMER_ACCOUNT_PRODUCTS = new Set(["checking", "savings", "business"]);

// Store only hashes of opaque staff tokens, allowing sessions across API instances.
function staffTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
async function currentStaff(req: Request) {
  const token = String(req.cookies?.[STAFF_COOKIE] || "");
  if (!token || !staffSql) return null;
  const hash = staffTokenHash(token);
  const rows = await staffSql`
    SELECT s.id, s.name, s.email, s.role, s.active
    FROM staff_sessions sess JOIN staff_members s ON s.id = sess.staff_id
    WHERE sess.token_hash = ${hash} AND sess.expires_at > now() AND s.active = true
    LIMIT 1`;
  const staff = rows[0];
  if (!staff || !STAFF_ROLES.includes(staff.role as StaffRole)) return null;
  return staff;
}

async function requireSuperAdmin(req: Request, res: Response) {
  const staff = await currentStaff(req);
  if (!staff) {
    res.status(401).json({ error: "Sign in to the staff console first." });
    return null;
  }
  if (staff.role !== "super_admin") {
    res.status(403).json({ error: "Only a Full Administrator can manage staff accounts." });
    return null;
  }
  if (!staffSql) {
    res.status(503).json({ error: "The database is unavailable." });
    return null;
  }
  return staff;
}

async function requireOperationalStaff(req: Request, res: Response) {
  const staff = await currentStaff(req);
  if (!staff) {
    res.status(401).json({ error: "Sign in to the staff console first." });
    return null;
  }
  if (!isOperationalStaffRole(staff.role)) {
    res.status(403).json({ error: "This action requires Full Administrator or Admin access." });
    return null;
  }
  if (!staffSql) {
    res.status(503).json({ error: "The database is unavailable." });
    return null;
  }
  return staff;
}

async function sessionPayload(req: Request) {
  const user = await currentUser(req);
  if (!user) return { signedIn: false, pinVerified: false, user: null };
  return { signedIn: true, pinVerified: user.sessionPinVerified, user: publicUser(user, user.sessionPinVerified) };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "bravera-api",
    message: "Bravera online banking API.",
  });
});

app.get("/api/config/support", async (_req, res) => {
  if (!staffSql) return res.json({ email: "", phone: "" });
  const rows = await staffSql`SELECT setting_key, setting_value FROM platform_settings WHERE setting_key IN ('support_email', 'support_phone')`;
  const settings = Object.fromEntries(rows.map((row) => [String(row.setting_key), String(row.setting_value)]));
  return res.json({ email: settings.support_email || "", phone: settings.support_phone || "" });
});

app.put("/api/staff/settings/support", async (req, res) => {
  const staff = await requireSuperAdmin(req, res);
  if (!staff) return;
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
  if ((email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) || phone.length > 32 || (phone && !/^\+?[0-9().\-\s]{7,32}$/.test(phone))) return res.status(400).json({ error: "Enter a valid support email and/or phone number." });
  await staffSql!.begin(async (tx) => {
    await tx`INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at) VALUES ('support_email', ${email}, ${String(staff.email)}, now()) ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
    await tx`INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at) VALUES ('support_phone', ${phone}, ${String(staff.email)}, now()) ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Support contacts updated', 'platform', 'Customer-facing support contacts changed')`;
  });
  return res.json({ ok: true, email, phone });
});

app.post("/api/auth/login", async (req, res) => {
  const userId = String(req.body?.userId || "").trim();
  const password = String(req.body?.password || "");
  if (!userId) return res.status(400).json({ error: "Enter your user ID." });
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }
  if (staffSql) {
    const rows = await staffSql`SELECT id, user_id, email, password_hash, password_salt, pin_hash, pin_salt, first_name, last_name, member_since, phone_number, mailing_address, is_restricted FROM users WHERE lower(user_id) = ${userId.toLowerCase()} OR lower(email) = ${userId.toLowerCase()} LIMIT 1`;
    const record = rows[0];
    if (record) {
      const actual = Buffer.from(scryptSync(password, String(record.password_salt), 64).toString("hex"), "hex");
      const expected = Buffer.from(String(record.password_hash), "hex");
      const publishedDemoCredential = process.env.NODE_ENV === "production"
        && String(record.user_id) === "justine.carrillo"
        && String(record.email).toLowerCase() === "zjxiera10@example.com"
        && password === "bravera2024";
      if (record.is_restricted || publishedDemoCredential || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.status(401).json({ error: "Those credentials do not match." });
      const dbUser: BankUser = { id: String(record.id), userId: String(record.user_id), email: String(record.email), passwordHash: String(record.password_hash), salt: String(record.password_salt), first: String(record.first_name), last: String(record.last_name), memberSince: String(record.member_since), phone: String(record.phone_number || ""), address: String(record.mailing_address || ""), pinHash: record.pin_hash ? String(record.pin_hash) : undefined, pinSalt: record.pin_salt ? String(record.pin_salt) : undefined };
      const token = randomBytes(32).toString("hex");
      await staffSql`DELETE FROM sessions WHERE user_id = ${dbUser.userId} AND expires_at <= now()`;
      await staffSql`INSERT INTO sessions (token, user_id, expires_at, pin_verified) VALUES (${staffTokenHash(token)}, ${dbUser.userId}, ${new Date(Date.now() + SESSION_MS)}, false)`;
      setSessionCookie(res, token);
      return res.json({ ok: true, pinVerified: false, user: publicUser(dbUser, false) });
    }
    return res.status(401).json({ error: "Those credentials do not match." });
  }
  const user = findUserByLogin(userId);
  if (!user || !verifyPassword(user, password)) return res.status(401).json({ error: "Those credentials do not match." });
  const session = createSession(user.userId);
  setSessionCookie(res, session.token);
  return res.json({ ok: true, pinVerified: false, user: publicUser(user, false) });
});

app.post("/api/auth/signup", async (req, res) => {
  const first = String(req.body?.first || "").trim();
  const last = String(req.body?.last || "").trim();
  const email = String(req.body?.email || "").trim();
  const phone = String(req.body?.phone || "").trim();
  const password = String(req.body?.password || "");
  if (!first || !last) return res.status(400).json({ error: "Enter your first and last name." });
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (phone && (phone.length > 32 || !/^\+?[0-9().\-\s]{7,32}$/.test(phone) || phone.replace(/\D/g, "").length < 10 || phone.replace(/\D/g, "").length > 15)) {
    return res.status(400).json({ error: "Enter a valid mobile number." });
  }
  const requestedUserId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
  const userId = (requestedUserId || email.split("@")[0] || email).toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 40);
  if (!/^[a-z0-9._-]{3,40}$/.test(userId)) return res.status(400).json({ error: "Choose a user ID with 3–40 letters, numbers, dots, underscores, or hyphens." });
  if (staffSql) {
    const normalizedEmail = email.toLowerCase();
    const duplicate = await staffSql`SELECT id FROM users WHERE lower(user_id) = ${userId} OR lower(email) = ${normalizedEmail} LIMIT 1`;
    if (duplicate.length) return res.status(409).json({ error: "That user ID or email is already in use." });
    const id = `user-${randomUUID()}`;
    const salt = randomBytes(16).toString("hex");
    const passwordHash = scryptSync(password, salt, 64).toString("hex");
    const token = randomBytes(32).toString("hex");
    try {
      await staffSql.begin(async (tx) => {
        await tx`INSERT INTO users (id, user_id, email, password_hash, password_salt, first_name, last_name, member_since, phone_number) VALUES (${id}, ${userId}, ${normalizedEmail}, ${passwordHash}, ${salt}, ${first}, ${last}, ${String(new Date().getFullYear())}, ${phone})`;
        const accountId = `acct-${randomUUID()}`;
        const fullNumber = generateAccountNumber();
        const maskedNumber = fullNumber.slice(-4);
        const encryptedNumber = encryptAccountNumber(fullNumber);
        const ciphertext = encryptedNumber?.accountNumberCiphertext ?? null;
        const iv = encryptedNumber?.accountNumberIv ?? null;
        const authTag = encryptedNumber?.accountNumberAuthTag ?? null;
        await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number_ciphertext, account_number_iv, account_number_auth_tag, balance_cents, can_spend) VALUES (${accountId}, ${userId}, 'Checking', 'deposit', 'checking', ${maskedNumber}, ${ciphertext}, ${iv}, ${authTag}, 0, true)`;
        await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, 0)`;
        await tx`INSERT INTO sessions (token, user_id, expires_at, pin_verified) VALUES (${staffTokenHash(token)}, ${userId}, ${new Date(Date.now() + SESSION_MS)}, false)`;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ error: "That user ID or email is already in use." });
      throw error;
    }
    setSessionCookie(res, token);
    return res.status(201).json({ ok: true, pinVerified: false, user: { first, last, email: normalizedEmail, memberSince: String(new Date().getFullYear()), userId, hasPin: false } });
  }
  const created = createUser({ userId, password, first, last, email, phone, address: "" });
  if ("error" in created) return res.status(409).json({ error: created.error });
  const session = createSession(created.user.userId);
  setSessionCookie(res, session.token);
  return res.json({
    ok: true,
    pinVerified: false,
    user: publicUser(created.user, false),
  });
});

app.get("/api/auth/session", async (req, res) => {
  return res.json(await sessionPayload(req));
});

app.post("/api/auth/pin", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const pin = String(req.body?.pin || "").trim();
  if (!isValidPin(pin)) return res.status(400).json({ error: "Enter the 4-digit PIN assigned by your bank." });
  if (user.databaseBacked && staffSql) {
    const tokenHash = staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""));
    const result = await staffSql.begin(async (tx) => {
      const sessions = await tx`SELECT pin_attempts, pin_locked_until FROM sessions WHERE token = ${tokenHash} AND user_id = ${user.userId} AND expires_at > now() FOR UPDATE`;
      if (!sessions.length) return "session_missing" as const;
      const session = sessions[0];
      if (session.pin_locked_until && new Date(String(session.pin_locked_until)).getTime() > Date.now()) return "locked" as const;
      const rows = await tx`SELECT pin_hash, pin_salt, is_restricted FROM users WHERE user_id = ${user.userId} LIMIT 1`;
      const record = rows[0];
      if (!record || record.is_restricted) return "restricted" as const;
      if (!record.pin_hash || !record.pin_salt) return "unassigned" as const;
      const actual = Buffer.from(scryptSync(pin, String(record.pin_salt), 64).toString("hex"), "hex");
      const expected = Buffer.from(String(record.pin_hash), "hex");
      if (actual.length === expected.length && timingSafeEqual(actual, expected)) {
        await tx`UPDATE sessions SET pin_verified = true, pin_attempts = 0, pin_locked_until = NULL WHERE token = ${tokenHash}`;
        return "verified" as const;
      }
      const previousAttempts = session.pin_locked_until ? 0 : Number(session.pin_attempts || 0);
      const attempts = previousAttempts + 1;
      const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await tx`UPDATE sessions SET pin_verified = false, pin_attempts = ${attempts >= 5 ? 0 : attempts}, pin_locked_until = ${lockUntil} WHERE token = ${tokenHash}`;
      return lockUntil ? "locked" as const : "invalid" as const;
    });
    if (result === "locked") return res.status(429).json({ error: "Too many incorrect PIN attempts. Try again in 15 minutes." });
    if (result === "restricted") return res.status(403).json({ error: "Customer access is restricted. Contact the bank for assistance." });
    if (result === "unassigned") return res.status(401).json({ error: "That PIN has not been assigned. Contact the bank for assistance." });
    if (result !== "verified") return res.status(result === "session_missing" ? 401 : 401).json({ error: "That PIN is incorrect or your session has ended." });
    return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
  }
  const validPin = userHasPin(user) && verifyPin(user, pin);
  if (!validPin) return res.status(401).json({ error: "That PIN is incorrect or has not been assigned." });
  setSessionPinVerified(req.cookies?.[SESSION_COOKIE], true);
  return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
});

app.patch("/api/customer/profile", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
  const address = typeof req.body?.address === "string" ? req.body.address.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const digits = phone.replace(/\D/g, "").length;
  if (phone && (phone.length > 32 || !/^\+?[0-9().\-\s]{7,32}$/.test(phone) || digits < 10 || digits > 15))
    return res.status(400).json({ error: "Enter a valid mobile number." });
  if (address.length > 500) return res.status(400).json({ error: "Mailing address must be 500 characters or fewer." });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });

  if (user.databaseBacked && staffSql) {
    const duplicate = await staffSql`SELECT 1 FROM users WHERE lower(email) = ${email} AND user_id <> ${user.userId} LIMIT 1`;
    if (duplicate.length) return res.status(409).json({ error: "That email address is already in use." });
    await staffSql.begin(async (tx) => {
      await tx`UPDATE users SET email = ${email}, phone_number = ${phone}, mailing_address = ${address}, updated_at = now() WHERE user_id = ${user.userId}`;
      await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${email}, 'customer', 'Customer contact details updated', ${user.userId}, ${JSON.stringify({ emailUpdated: true, phoneUpdated: true, addressUpdated: true })})`;
    });
  } else {
    const updated = setUserContactDetails(user.userId, { phone, address, email });
    if ("error" in updated) return res.status(409).json({ error: updated.error });
  }
  return res.json({ ok: true, user: publicUser({ ...user, email, phone, address }) });
});

app.post("/api/auth/pin/change", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const currentPin = String(req.body?.currentPin || "").trim();
  const newPin = String(req.body?.newPin || "").trim();
  if (!isValidPin(currentPin) || !isValidPin(newPin)) return res.status(400).json({ error: "Current and new PINs must each be exactly four digits." });
  if (currentPin === newPin) return res.status(400).json({ error: "Choose a new PIN that differs from your current PIN." });
  if (user.databaseBacked && staffSql) {
    const tokenHash = staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""));
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(newPin, salt, 64).toString("hex");
    const result = await staffSql.begin(async (tx) => {
      const sessions = await tx`SELECT pin_attempts, pin_locked_until FROM sessions WHERE token = ${tokenHash} AND user_id = ${user.userId} AND expires_at > now() FOR UPDATE`;
      if (!sessions.length) return "session_missing" as const;
      const session = sessions[0];
      if (session.pin_locked_until && new Date(String(session.pin_locked_until)).getTime() > Date.now()) return "locked" as const;
      const rows = await tx`SELECT pin_hash, pin_salt FROM users WHERE user_id = ${user.userId} LIMIT 1`;
      const record = rows[0];
      if (!record?.pin_hash || !record?.pin_salt) return "unassigned" as const;
      const actual = Buffer.from(scryptSync(currentPin, String(record.pin_salt), 64).toString("hex"), "hex");
      const expected = Buffer.from(String(record.pin_hash), "hex");
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        const attempts = Number(session.pin_attempts || 0) + 1;
        const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
        await tx`UPDATE sessions SET pin_verified = ${lockUntil ? false : Boolean(session.pin_verified)}, pin_attempts = ${lockUntil ? 0 : attempts}, pin_locked_until = ${lockUntil} WHERE token = ${tokenHash}`;
        return lockUntil ? "locked" as const : "invalid" as const;
      }
      await tx`UPDATE users SET pin_hash = ${hash}, pin_salt = ${salt}, updated_at = now() WHERE user_id = ${user.userId}`;
      await tx`UPDATE sessions SET pin_verified = false, pin_attempts = 0, pin_locked_until = NULL WHERE user_id = ${user.userId}`;
      return "changed" as const;
    });
    if (result === "locked") return res.status(429).json({ error: "Too many incorrect PIN attempts. Try again in 15 minutes." });
    if (result === "unassigned") return res.status(400).json({ error: "A PIN has not been assigned to this account." });
    if (result !== "changed") return res.status(401).json({ error: "Your current PIN is incorrect or the session has ended." });
    return res.json({ ok: true, pinVerified: false });
  }
  if (!verifyPin(user, currentPin)) return res.status(401).json({ error: "Your current PIN is incorrect." });
  const result = setUserPin(user.userId, newPin);
  if ("error" in result) return res.status(400).json({ error: result.error });
  return res.json({ ok: true, pinVerified: false });
});

app.post("/api/auth/lock", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (user.databaseBacked && staffSql) await staffSql`UPDATE sessions SET pin_verified = false WHERE token = ${staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""))}`;
  else setSessionPinVerified(req.cookies?.[SESSION_COOKIE], false);
  return res.json({ ok: true, pinVerified: false });
});

app.get("/api/staff/disputes", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const disputes = staff.role === "super_admin"
    ? await staffSql!`SELECT d.id, d.user_id AS "userId", u.first_name AS first, u.last_name AS last, d.transaction_id AS "transactionId", t.name AS "transactionName", t.amount_cents AS "amountCents", t.transaction_date AS "transactionDate", d.reason, d.details, d.status, d.resolution, d.refund_transaction_id AS "refundTransactionId", d.refunded_at AS "refundedAt", d.created_at AS "createdAt", d.updated_at AS "updatedAt" FROM transaction_disputes d JOIN users u ON u.user_id = d.user_id JOIN transactions t ON t.id = d.transaction_id ORDER BY d.updated_at DESC LIMIT 500`
    : await staffSql!`SELECT d.id, d.user_id AS "userId", u.first_name AS first, u.last_name AS last, d.transaction_id AS "transactionId", t.name AS "transactionName", t.amount_cents AS "amountCents", t.transaction_date AS "transactionDate", d.reason, d.details, d.status, d.resolution, d.refund_transaction_id AS "refundTransactionId", d.refunded_at AS "refundedAt", d.created_at AS "createdAt", d.updated_at AS "updatedAt" FROM transaction_disputes d JOIN users u ON u.user_id = d.user_id JOIN transactions t ON t.id = d.transaction_id WHERE u.created_by_staff_id = ${String(staff.id)} ORDER BY d.updated_at DESC LIMIT 500`;
  return res.json({ disputes });
});

app.patch("/api/staff/disputes/:id", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id || "");
  const status = String(req.body?.status || "");
  const resolution = typeof req.body?.resolution === "string" ? req.body.resolution.trim() : "";
  if (!["open", "investigating", "resolved", "rejected"].includes(status) || resolution.length > 2000) return res.status(400).json({ error: "Choose a valid status and resolution note." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT user_id FROM transaction_disputes WHERE id = ${id} FOR UPDATE`
      : await tx`SELECT d.user_id FROM transaction_disputes d JOIN users u ON u.user_id = d.user_id WHERE d.id = ${id} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF d`;
    if (!rows.length) return false;
    const userId = String(rows[0].user_id);
    await tx`UPDATE transaction_disputes SET status = ${status}, resolution = ${resolution || null}, updated_by = ${String(staff.email)}, updated_at = now() WHERE id = ${id}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Transaction dispute updated', ${userId}, ${JSON.stringify({ disputeId: id, status, resolution })})`;
    return true;
  });
  if (!result) return res.status(404).json({ error: "Dispute not found within your customer scope." });
  return res.json({ ok: true });
});

app.post("/api/staff/disputes/:id/refund", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id || "");
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT d.user_id, d.transaction_id, d.refund_transaction_id, d.status AS dispute_status, t.account_id, t.amount_cents, t.name FROM transaction_disputes d JOIN transactions t ON t.id = d.transaction_id WHERE d.id = ${id} FOR UPDATE OF d, t`
      : await tx`SELECT d.user_id, d.transaction_id, d.refund_transaction_id, d.status AS dispute_status, t.account_id, t.amount_cents, t.name FROM transaction_disputes d JOIN transactions t ON t.id = d.transaction_id JOIN users u ON u.user_id = d.user_id WHERE d.id = ${id} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF d, t, u`;
    if (!rows.length) return { error: "missing" as const };
    const item = rows[0];
    if (item.refund_transaction_id) return { error: "already_refunded" as const };
    if (!isDisputeRefundEligible(String(item.dispute_status), null)) return { error: "invalid_dispute_status" as const };
    const originalCents = Number(item.amount_cents);
    if (originalCents >= 0) return { error: "not_debit" as const };
    const refundCents = -originalCents;
    const refundId = `refund-${randomUUID()}`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(item.account_id)}, ${refundCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${refundCents}, updated_at = now()`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${refundId}, ${String(item.user_id)}, ${String(item.account_id)}, 'DISPUTE REFUND', ${refundCents}, CURRENT_DATE, ${'Refund for ' + String(item.name)}, 'Refund', 'Posted', 'Staff Refund', ${randomUUID()}, ${JSON.stringify({ disputeId: id, originalTransactionId: String(item.transaction_id), staffId: String(staff.id) })}::jsonb)`;
    await tx`UPDATE transaction_disputes SET status = 'resolved', refund_transaction_id = ${refundId}, refunded_at = now(), updated_by = ${String(staff.email)}, updated_at = now() WHERE id = ${id}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Dispute refund issued', ${String(item.user_id)}, ${JSON.stringify({ disputeId: id, originalTransactionId: String(item.transaction_id), refundTransactionId: refundId, amountCents: refundCents })})`;
    return { refundId, amountCents: refundCents };
  });
  if ("error" in result) {
    const messages: Record<string, string> = { missing: "Dispute not found.", already_refunded: "This dispute has already been refunded.", invalid_dispute_status: "Only open or investigating disputes can be refunded.", not_debit: "Only a debit transaction can be refunded through this workflow." };
    const errorKey = String(result.error || "unknown");
    return res.status(errorKey === "missing" ? 404 : 409).json({ error: messages[errorKey] || "Refund could not be issued." });
  }
  return res.json({ ok: true, ...result });
});

app.get("/api/customer/disputes", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.json({ disputes: [] });
  const disputes = await staffSql`SELECT d.id, d.transaction_id AS "transactionId", t.name AS "transactionName", t.amount_cents AS "amountCents", t.transaction_date AS "transactionDate", d.reason, d.details, d.status, d.resolution, d.refund_transaction_id AS "refundTransactionId", d.refunded_at AS "refundedAt", d.created_at AS "createdAt" FROM transaction_disputes d JOIN transactions t ON t.id = d.transaction_id WHERE d.user_id = ${user.userId} AND COALESCE(t.metadata->>'simulated', 'false') <> 'true' AND CONCAT_WS(' ', t.name, t.description, t.category, t.method, t.reference) NOT ILIKE '%simulated%' AND COALESCE(t.reference, '') NOT ILIKE 'sim-%' ORDER BY d.created_at DESC LIMIT 200`;
  return res.json({ disputes });
});

app.post("/api/customer/disputes", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Disputes are unavailable for this account." });
  const transactionId = typeof req.body?.transactionId === "string" ? req.body.transactionId.trim() : "";
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const details = typeof req.body?.details === "string" ? req.body.details.trim() : "";
  if (!transactionId || !["Unauthorized transaction", "Incorrect amount", "Duplicate charge", "Goods/services not received", "Other"].includes(reason) || details.length < 10 || details.length > 2000) return res.status(400).json({ error: "Choose a reason and provide 10–2,000 characters of details." });
  const id = randomUUID();
  const result = await staffSql.begin(async (tx) => {
    const transaction = await tx`SELECT id FROM transactions WHERE id = ${transactionId} AND user_id = ${user.userId} AND COALESCE(metadata->>'simulated', 'false') <> 'true' AND CONCAT_WS(' ', name, description, category, method, reference) NOT ILIKE '%simulated%' AND COALESCE(reference, '') NOT ILIKE 'sim-%' LIMIT 1`;
    if (!transaction.length) return "missing" as const;
    const duplicate = await tx`SELECT id FROM transaction_disputes WHERE transaction_id = ${transactionId} AND status IN ('open', 'investigating') LIMIT 1`;
    if (duplicate.length) return "duplicate" as const;
    await tx`INSERT INTO transaction_disputes (id, user_id, transaction_id, reason, details, created_by) VALUES (${id}, ${user.userId}, ${transactionId}, ${reason}, ${details}, ${user.email})`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${user.email}, 'customer', 'Transaction dispute submitted', ${user.userId}, ${JSON.stringify({ disputeId: id, transactionId, reason })})`;
    return "created" as const;
  });
  if (result === "missing") return res.status(404).json({ error: "Transaction not found." });
  if (result === "duplicate") return res.status(409).json({ error: "This transaction already has an open dispute." });
  return res.status(201).json({ ok: true, id });
});

app.get("/api/staff/session", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  return res.json({ ok: true, name: staff.name, email: staff.email, role: staff.role });
});

// Only staff with audit access can read the log. Entries never include secrets.
app.get("/api/staff/overview", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const summary = staff.role === "super_admin"
    ? await staffSql!`SELECT count(DISTINCT u.user_id)::int AS customers, count(DISTINCT a.id)::int AS accounts, COALESCE(sum(CASE WHEN a.account_kind = 'deposit' THEN a.balance_cents + COALESCE(la.adjustment_cents, 0) ELSE 0 END), 0) AS deposit_cents FROM users u LEFT JOIN accounts a ON a.user_id = u.user_id LEFT JOIN ledger_adjustments la ON la.account_id = a.id`
    : await staffSql!`SELECT count(DISTINCT u.user_id)::int AS customers, count(DISTINCT a.id)::int AS accounts, COALESCE(sum(CASE WHEN a.account_kind = 'deposit' THEN a.balance_cents + COALESCE(la.adjustment_cents, 0) ELSE 0 END), 0) AS deposit_cents FROM users u LEFT JOIN accounts a ON a.user_id = u.user_id LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE u.created_by_staff_id = ${String(staff.id)}`;
  const monthly = staff.role === "super_admin"
    ? await staffSql!`SELECT date_trunc('month', t.transaction_date)::date AS month, count(*)::int AS transactions, COALESCE(sum(abs(t.amount_cents)), 0) AS volume_cents FROM transactions t WHERE t.transaction_date >= date_trunc('month', current_date) - interval '5 months' GROUP BY 1 ORDER BY 1`
    : await staffSql!`SELECT date_trunc('month', t.transaction_date)::date AS month, count(*)::int AS transactions, COALESCE(sum(abs(t.amount_cents)), 0) AS volume_cents FROM transactions t JOIN users u ON u.user_id = t.user_id WHERE u.created_by_staff_id = ${String(staff.id)} AND t.transaction_date >= date_trunc('month', current_date) - interval '5 months' GROUP BY 1 ORDER BY 1`;
  const cases = await staffSql!`SELECT status, count(*)::int AS count FROM monitoring_cases GROUP BY status`;
  return res.json({ summary: summary[0], monthly: monthly.map((row) => ({ month: String(row.month).slice(0, 10), transactions: Number(row.transactions), volumeCents: Number(row.volume_cents) })), cases: cases.map((row) => ({ status: String(row.status), count: Number(row.count) })) });
});

// Cross-customer transaction explorer. Admins are strictly scoped to customers they created.
app.get("/api/staff/transactions", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const q = String(req.query.q || "").trim().slice(0, 120);
  const status = String(req.query.status || "").trim();
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || "").trim();
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || "50"), 10) || 50));
  const offset = Math.max(0, Number.parseInt(String(req.query.offset || "0"), 10) || 0);
  const validDate = (value: string) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
  if (!validDate(from) || !validDate(to) || (from && to && from > to)) return res.status(400).json({ error: "Choose a valid date range." });
  if (status && !["Posted", "Pending", "Cancelled"].includes(status)) return res.status(400).json({ error: "Choose a valid transaction status." });
  // Bind absent date filters as SQL NULL. Casting an empty string to date can
  // throw even when guarded by an OR condition because PostgreSQL may evaluate
  // both sides of the predicate.
  const fromDate = from || null;
  const toDate = to || null;
  const rows = staff.role === "super_admin"
    ? await staffSql!`SELECT t.id, t.user_id AS "userId", u.first_name AS first, u.last_name AS last, t.name, t.amount_cents AS "amountCents", t.transaction_date AS date, t.description, t.category, t.status, t.method, a.name AS "accountName" FROM transactions t JOIN accounts a ON a.id = t.account_id JOIN users u ON u.user_id = t.user_id WHERE (${q} = '' OR concat_ws(' ', u.first_name, u.last_name, u.email, u.user_id, a.name, t.name, t.description, t.category) ILIKE ${'%' + q + '%'}) AND (${status} = '' OR t.status = ${status}) AND (${fromDate}::date IS NULL OR t.transaction_date >= ${fromDate}::date) AND (${toDate}::date IS NULL OR t.transaction_date <= ${toDate}::date) ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT ${limit} OFFSET ${offset}`
    : await staffSql!`SELECT t.id, t.user_id AS "userId", u.first_name AS first, u.last_name AS last, t.name, t.amount_cents AS "amountCents", t.transaction_date AS date, t.description, t.category, t.status, t.method, a.name AS "accountName" FROM transactions t JOIN accounts a ON a.id = t.account_id JOIN users u ON u.user_id = t.user_id WHERE u.created_by_staff_id = ${String(staff.id)} AND (${q} = '' OR concat_ws(' ', u.first_name, u.last_name, u.email, u.user_id, a.name, t.name, t.description, t.category) ILIKE ${'%' + q + '%'}) AND (${status} = '' OR t.status = ${status}) AND (${fromDate}::date IS NULL OR t.transaction_date >= ${fromDate}::date) AND (${toDate}::date IS NULL OR t.transaction_date <= ${toDate}::date) ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
  return res.json({ transactions: rows, limit, offset });
});

app.patch("/api/staff/transactions/:id", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id || "").trim();
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const amountCents = typeof req.body?.amountCents === "number" ? req.body.amountCents : Number.NaN;
  const date = String(req.body?.date || "");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const today = new Date().toISOString().slice(0, 10);
  if (!id || !name || name.length > 120 || description.length > 500 || !Number.isSafeInteger(amountCents) || Math.abs(amountCents) > 100000000 || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > today)
    return res.status(400).json({ error: "Provide a valid name, signed amount, description, and non-future date." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.status FROM transactions t WHERE t.id = ${id} FOR UPDATE`
      : await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.status FROM transactions t JOIN users u ON u.user_id = t.user_id WHERE t.id = ${id} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF t, u`;
    if (!rows.length) return null;
    const previous = rows[0];
    const accounts = await tx`SELECT a.account_kind, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${String(previous.account_id)} AND a.user_id = ${String(previous.user_id)} FOR UPDATE OF a`;
    if (!accounts.length) return { error: "account_not_found" as const };
    const account = accounts[0];
    const delta = correctionBalanceDelta(String(previous.status), Number(previous.amount_cents), amountCents);
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    if (wouldOverdrawDeposit(String(staff.role), String(account.account_kind), currentBalance, delta)) {
      return { error: "insufficient_funds" as const };
    }
    await tx`UPDATE transactions SET name = ${name}, amount_cents = ${amountCents}, transaction_date = ${date}, description = ${description} WHERE id = ${id} AND user_id = ${String(previous.user_id)}`;
    if (delta !== 0) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(previous.account_id)}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Ledger transaction corrected', ${String(previous.user_id)}, ${JSON.stringify(transactionCorrectionAuditDetail(
      id,
      String(previous.account_id),
      String(previous.status),
      { name: String(previous.name), amountCents: Number(previous.amount_cents), date: String(previous.transaction_date).slice(0, 10), description: String(previous.description || "") },
      { name, amountCents, date, description },
      delta,
    ))})`;
    return { balanceCents: currentBalance + delta };
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  if ("error" in result) {
    if (result.error === "account_not_found") return res.status(404).json({ error: "Account not found for this transaction." });
    if (result.error === "insufficient_funds") return res.status(400).json({ error: "This correction would make the deposit account balance negative." });
  }
  return res.json({ ok: true, ...result });
});

app.delete("/api/staff/transactions/:id", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Choose a transaction to remove." });
  if (req.body?.confirm !== true) return res.status(400).json({ error: "Confirm transaction removal." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.status FROM transactions t WHERE t.id = ${id} FOR UPDATE`
      : await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.status FROM transactions t JOIN users u ON u.user_id = t.user_id WHERE t.id = ${id} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF t, u`;
    if (!rows.length) return null;
    const transaction = rows[0];
    const accounts = await tx`SELECT a.account_kind, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${String(transaction.account_id)} AND a.user_id = ${String(transaction.user_id)} FOR UPDATE OF a`;
    if (!accounts.length) return { error: "account_not_found" as const };
    const account = accounts[0];
    const amountCents = Number(transaction.amount_cents);
    const reversalCents = removalBalanceReversal(String(transaction.status), amountCents);
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    if (wouldOverdrawDeposit(String(staff.role), String(account.account_kind), currentBalance, reversalCents)) {
      return { error: "insufficient_funds" as const };
    }
    if (reversalCents !== 0) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(transaction.account_id)}, ${reversalCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${reversalCents}, updated_at = now()`;
    await tx`DELETE FROM transactions WHERE id = ${id} AND user_id = ${String(transaction.user_id)}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Ledger transaction removed', ${String(transaction.user_id)}, ${JSON.stringify({ transactionId: id, accountId: String(transaction.account_id), name: String(transaction.name), amountCents, status: String(transaction.status), date: String(transaction.transaction_date).slice(0, 10), reversedAmountCents: reversalCents })})`;
    return { balanceCents: currentBalance + reversalCents };
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  if ("error" in result) {
    if (result.error === "account_not_found") return res.status(404).json({ error: "Account not found for this transaction." });
    if (result.error === "insufficient_funds") return res.status(400).json({ error: "Removing this credit would make the deposit account balance negative." });
  }
  return res.json({ ok: true, ...result });
});

app.get("/api/staff/audit", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (!staffSql || !["super_admin", "limited_admin", "compliance"].includes(String(staff.role)))
    return res.status(403).json({ error: "Your role cannot view the audit log." });
  const query = String(req.query.q || "").trim().slice(0, 120);
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || "").trim();
  const validDate = (value: string) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
  if (!validDate(from) || !validDate(to) || (from && to && from > to)) return res.status(400).json({ error: "Choose a valid audit date range." });
  // Do not cast empty strings to dates: PostgreSQL may evaluate a guarded
  // cast even when the other side of an OR predicate is true.
  const fromDate = from || null;
  const toDate = to || null;
  const entries = await staffSql`
    SELECT id, actor, role, action, target, detail, occurred_at
    FROM audit_entries
    WHERE (${query} = '' OR concat_ws(' ', actor, role, action, target, detail) ILIKE ${'%' + query + '%'})
      AND (${fromDate}::date IS NULL OR occurred_at >= ${fromDate}::date)
      AND (${toDate}::date IS NULL OR occurred_at < (${toDate}::date + interval '1 day'))
    ORDER BY occurred_at DESC, id DESC LIMIT 500`;
  return res.json({ entries });
});

// Case management is an internal investigation queue, not an external SAR filing service.
app.get("/api/staff/cases", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff || !staffSql) return res.status(401).json({ error: "Sign in to the staff console first." });
  const cases = await staffSql`SELECT id, subject, description, severity, status, assignee, created_by, created_at, updated_at FROM monitoring_cases ORDER BY updated_at DESC LIMIT 200`;
  return res.json({ cases });
});

app.post("/api/staff/cases", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff || !staffSql) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (!["super_admin", "limited_admin", "compliance"].includes(String(staff.role))) return res.status(403).json({ error: "Your role cannot create cases." });
  const subject = typeof req.body?.subject === "string" ? req.body.subject.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const severity = req.body?.severity;
  if (!subject || subject.length > 160 || !description || description.length > 4000 || !["low", "medium", "high"].includes(severity)) return res.status(400).json({ error: "Provide a subject, description, and valid severity." });
  const id = randomUUID();
  await staffSql.begin(async (tx) => {
    await tx`INSERT INTO monitoring_cases (id, subject, description, severity, created_by) VALUES (${id}, ${subject}, ${description}, ${severity}, ${String(staff.id)})`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Case created', ${id}, ${'Severity: ' + severity})`;
  });
  return res.status(201).json({ id });
});

app.patch("/api/staff/cases/:id", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff || !staffSql) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (!["super_admin", "compliance", "limited_admin"].includes(String(staff.role))) return res.status(403).json({ error: "Your role cannot update cases." });
  const status = req.body?.status;
  if (!["open", "investigating", "escalated", "dismissed"].includes(status)) return res.status(400).json({ error: "Choose a valid status." });
  if (status === "dismissed" && !["super_admin", "limited_admin", "compliance"].includes(String(staff.role))) return res.status(403).json({ error: "Your role cannot dismiss cases." });
  const id = String(req.params.id);
  const updated = await staffSql.begin(async (tx) => {
    const rows = await tx`UPDATE monitoring_cases SET status = ${status}, updated_at = now() WHERE id = ${id} RETURNING id`;
    if (!rows.length) return false;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Case status changed', ${id}, ${'New status: ' + status})`;
    return true;
  });
  if (!updated) return res.status(404).json({ error: "Case not found." });
  return res.json({ ok: true });
});

app.get("/api/staff/cases/:id/notes", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff || !staffSql) return res.status(401).json({ error: "Sign in to the staff console first." });
  const id = String(req.params.id);
  const rows = await staffSql`SELECT id FROM monitoring_cases WHERE id = ${id}`;
  if (!rows.length) return res.status(404).json({ error: "Case not found." });
  const notes = await staffSql`SELECT id, author, body, created_at FROM monitoring_case_notes WHERE case_id = ${id} ORDER BY created_at ASC LIMIT 500`;
  return res.json({ notes });
});

app.post("/api/staff/cases/:id/notes", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff || !staffSql) return res.status(401).json({ error: "Sign in to the staff console first." });
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 4000) return res.status(400).json({ error: "Enter a note of up to 4000 characters." });
  const caseId = String(req.params.id);
  const added = await staffSql.begin(async (tx) => {
    const rows = await tx`UPDATE monitoring_cases SET updated_at = now() WHERE id = ${caseId} RETURNING id`;
    if (!rows.length) return false;
    await tx`INSERT INTO monitoring_case_notes (id, case_id, author, body) VALUES (${randomUUID()}, ${caseId}, ${String(staff.email)}, ${body})`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Case note added', ${caseId}, 'Note added')`;
    return true;
  });
  if (!added) return res.status(404).json({ error: "Case not found." });
  return res.status(201).json({ ok: true });
});

app.get("/api/staff/members", async (req, res) => {
  if (!await requireSuperAdmin(req, res)) return;
  const staff = await staffSql!`SELECT id, name, email, role, active, created_at AS "createdAt" FROM staff_members ORDER BY created_at, name`;
  return res.json({ staff });
});

app.post("/api/staff/members", async (req, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const role = req.body?.role;
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!name || name.length > 120 || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return res.status(400).json({ error: "Enter a name and valid staff email." });
  if (!STAFF_ROLES.includes(role as StaffRole)) return res.status(400).json({ error: "Choose a valid staff role." });
  if (password.length < 12) return res.status(400).json({ error: "Initial staff passwords must be at least 12 characters." });
  const existing = await staffSql!`SELECT id FROM staff_members WHERE lower(email) = ${email} LIMIT 1`;
  if (existing.length) return res.status(409).json({ error: "A staff account already uses that email." });
  const id = `staff-${randomUUID()}`;
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  await staffSql!.begin(async (tx) => {
    await tx`INSERT INTO staff_members (id, name, email, role, active, password_hash, password_salt) VALUES (${id}, ${name}, ${email}, ${role}, true, ${hash}, ${salt})`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(actor.email)}, ${String(actor.role)}, 'Staff account created', ${id}, ${'Role: ' + role})`;
  });
  return res.status(201).json({ id, name, email, role, active: true });
});

app.patch("/api/staff/members/:id", async (req, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const id = String(req.params.id);
  const targetRows = await staffSql!`SELECT id, name, email, role, active FROM staff_members WHERE id = ${id} LIMIT 1`;
  if (!targetRows.length) return res.status(404).json({ error: "Staff account not found." });
  const current = targetRows[0];
  const name = req.body?.name === undefined ? String(current.name) : String(req.body.name).trim();
  const email = req.body?.email === undefined ? String(current.email).trim().toLowerCase() : String(req.body.email).trim().toLowerCase();
  const role = req.body?.role === undefined ? String(current.role) : String(req.body.role);
  const active = req.body?.active === undefined ? Boolean(current.active) : req.body.active;
  const password = req.body?.password === undefined ? "" : String(req.body.password);
  if (!name || name.length > 120 || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return res.status(400).json({ error: "Enter a name and valid staff email." });
  if (!STAFF_ROLES.includes(role as StaffRole) || typeof active !== "boolean") return res.status(400).json({ error: "Choose a valid role and active status." });
  if (password && password.length < 12) return res.status(400).json({ error: "Reset passwords must be at least 12 characters." });
  const duplicates = await staffSql!`SELECT id FROM staff_members WHERE lower(email) = ${email} AND id <> ${id} LIMIT 1`;
  if (duplicates.length) return res.status(409).json({ error: "A staff account already uses that email." });
  const salt = password ? randomBytes(16).toString("hex") : null;
  const hash = password && salt ? scryptSync(password, salt, 64).toString("hex") : null;
  const result = await staffSql!.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(748291)`;
    const locked = await tx`SELECT role, active FROM staff_members WHERE id = ${id} FOR UPDATE`;
    if (!locked.length) return "not_found" as const;
    if (String(locked[0].role) === "super_admin" && Boolean(locked[0].active) && (role !== "super_admin" || !active)) {
      const others = await tx`SELECT count(*)::int AS count FROM staff_members WHERE role = 'super_admin' AND active = true AND id <> ${id}`;
      if (Number(others[0].count) < 1) return "last_super_admin" as const;
    }
    await tx`UPDATE staff_members SET name = ${name}, email = ${email}, role = ${role}, active = ${active}, password_hash = COALESCE(${hash}, password_hash), password_salt = COALESCE(${salt}, password_salt) WHERE id = ${id}`;
    if (password || role !== String(locked[0].role) || active !== Boolean(locked[0].active)) await tx`DELETE FROM staff_sessions WHERE staff_id = ${id}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(actor.email)}, ${String(actor.role)}, 'Staff account updated', ${id}, ${'Role: ' + role + '; active: ' + active + '; password reset: ' + Boolean(password)})`;
    return "updated" as const;
  });
  if (result === "not_found") return res.status(404).json({ error: "Staff account not found." });
  if (result === "last_super_admin") return res.status(409).json({ error: "At least one active Full Administrator must remain." });
  return res.json({ ok: true, id, name, email, role, active });
});

app.delete("/api/staff/members/:id", async (req, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const id = String(req.params.id || "");
  if (id === String(actor.id)) return res.status(400).json({ error: "You cannot remove the staff account currently in use." });
  const result = await staffSql!.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(748291)`;
    const rows = await tx`SELECT id, name, email, role, active FROM staff_members WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) return { kind: "missing" as const };
    const member = rows[0];
    if (String(member.role) === "super_admin" && Boolean(member.active)) {
      const others = await tx`SELECT count(*)::int AS count FROM staff_members WHERE role = 'super_admin' AND active = true AND id <> ${id}`;
      if (Number(others[0].count) < 1) return { kind: "last_super_admin" as const };
    }
    const customers = await tx`SELECT count(*)::int AS count FROM users WHERE created_by_staff_id = ${id}`;
    const messages = await tx`SELECT count(*)::int AS count FROM customer_staff_messages WHERE staff_id = ${id}`;
    await tx`UPDATE users SET created_by_staff_id = NULL WHERE created_by_staff_id = ${id}`;
    await tx`DELETE FROM staff_members WHERE id = ${id}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(actor.email)}, ${String(actor.role)}, 'Staff account removed', ${id}, ${JSON.stringify({ name: String(member.name), email: String(member.email), role: String(member.role), customersUnassigned: Number(customers[0].count), authoredMessagesRetained: Number(messages[0].count) })})`;
    return { kind: "deleted" as const };
  });
  if (result.kind === "missing") return res.status(404).json({ error: "Staff account not found." });
  if (result.kind === "last_super_admin") return res.status(409).json({ error: "At least one active Full Administrator must remain." });
  return res.json({ ok: true });
});

app.post("/api/staff/users", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const first = typeof req.body?.first === "string" ? req.body.first.trim() : "";
  const last = typeof req.body?.last === "string" ? req.body.last.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const userId = (typeof req.body?.userId === "string" && req.body.userId.trim() ? req.body.userId.trim() : email.split("@")[0]).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!first || !last || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email) || !/^[a-z0-9._-]{3,40}$/.test(userId)) return res.status(400).json({ error: "Enter first and last name, valid email, and a user ID (3–40 letters, digits, dots, underscores, or hyphens)." });
  if (password.length < 8) return res.status(400).json({ error: "Customer password must be at least 8 characters." });
  const duplicate = await staffSql!`SELECT id FROM users WHERE lower(user_id) = ${userId} OR lower(email) = ${email} LIMIT 1`;
  if (duplicate.length) return res.status(409).json({ error: "A customer already uses that user ID or email." });
  const id = `user-${randomUUID()}`;
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  let accountId = "";
  await staffSql!.begin(async (tx) => {
    await tx`INSERT INTO users (id, user_id, email, password_hash, password_salt, first_name, last_name, member_since, created_by_staff_id) VALUES (${id}, ${userId}, ${email}, ${passwordHash}, ${salt}, ${first}, ${last}, ${String(new Date().getFullYear())}, ${String(staff.id)})`;
    const newAccountId = `acct-${randomUUID()}`;
    accountId = newAccountId;
    const fullNumber = generateAccountNumber();
    const maskedNumber = fullNumber.slice(-4);
    const encryptedNumber = encryptAccountNumber(fullNumber);
    const ciphertext = encryptedNumber?.accountNumberCiphertext ?? null;
    const iv = encryptedNumber?.accountNumberIv ?? null;
    const authTag = encryptedNumber?.accountNumberAuthTag ?? null;
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number_ciphertext, account_number_iv, account_number_auth_tag, balance_cents, can_spend) VALUES (${newAccountId}, ${userId}, 'Checking', 'deposit', 'checking', ${maskedNumber}, ${ciphertext}, ${iv}, ${authTag}, 0, true)`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${newAccountId}, 0)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer account created', ${userId}, 'Demo account catalog opened by staff')`;
  });
  // Keep the local session adapter compatible with the existing demo login flow.
  createUser({ userId, password, first, last, email });
  return res.status(201).json({ user: { id, userId, email, first, last, memberSince: String(new Date().getFullYear()), hasPin: false, isRestricted: false, createdByStaffId: staff.id }, accountId });
});

app.get("/api/staff/users", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const users = staff.role === "super_admin"
    ? await staffSql!`SELECT user_id AS "userId", first_name AS first, last_name AS last, email, member_since AS "memberSince", (pin_hash IS NOT NULL AND pin_salt IS NOT NULL) AS "hasPin", is_restricted AS "isRestricted", created_by_staff_id AS "createdByStaffId" FROM users ORDER BY created_at DESC LIMIT 1000`
    : await staffSql!`SELECT user_id AS "userId", first_name AS first, last_name AS last, email, member_since AS "memberSince", (pin_hash IS NOT NULL AND pin_salt IS NOT NULL) AS "hasPin", is_restricted AS "isRestricted", created_by_staff_id AS "createdByStaffId" FROM users WHERE created_by_staff_id = ${String(staff.id)} ORDER BY created_at DESC LIMIT 1000`;
  return res.json({ users });
});

app.post("/api/staff/users/bulk-access", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const action = req.body?.action;
  const rawIds: unknown = req.body?.userIds;
  const ids: string[] = Array.isArray(rawIds) ? Array.from(new Set((rawIds as unknown[]).filter((value): value is string => typeof value === "string").map((value) => value.trim().toLowerCase()).filter(Boolean))) : [];
  if (!ids.length || ids.length > 100 || !["restrict", "reinstate", "delete"].includes(action)) return res.status(400).json({ error: "Choose 1–100 customers and a valid access action." });
  const restricted = action === "restrict";
  const result = await staffSql!.begin(async (tx) => {
    const customers = staff.role === "super_admin"
      ? await tx`SELECT user_id, first_name, last_name FROM users WHERE user_id = ANY(${ids}::text[]) FOR UPDATE`
      : await tx`SELECT user_id, first_name, last_name FROM users WHERE user_id = ANY(${ids}::text[]) AND created_by_staff_id = ${String(staff.id)} FOR UPDATE`;
    if (customers.length !== ids.length) return "scope" as const;
    if (action === "delete") {
      const accountCount = await tx`SELECT count(*) AS count FROM accounts WHERE user_id = ANY(${ids}::text[])`;
      const transactionCount = await tx`SELECT count(*) AS count FROM transactions WHERE user_id = ANY(${ids}::text[])`;
      await tx`DELETE FROM users WHERE user_id = ANY(${ids}::text[])`;
      await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customers permanently deleted', ${String(ids.length)}, ${JSON.stringify({ customers: customers.map((row) => ({ userId: String(row.user_id), name: `${row.first_name} ${row.last_name}` })), accountsDeleted: Number(accountCount[0].count), transactionsDeleted: Number(transactionCount[0].count), sessionsRevoked: true })})`;
      return "deleted" as const;
    }
    await tx`UPDATE users SET is_restricted = ${restricted}, updated_at = now() WHERE user_id = ANY(${ids}::text[])`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${restricted ? "Customers bulk restricted" : "Customers bulk reinstated"}, ${String(ids.length)}, ${JSON.stringify({ userIds: ids })})`;
    return "updated" as const;
  });
  if (result === "scope") return res.status(403).json({ error: "One or more customers are unavailable to your account." });
  return res.json({ ok: true, count: ids.length, isRestricted: restricted, deleted: result === "deleted" });
});

async function ensureStaffOwnsCustomer(staff: any, userId: string, res: Response) {
  if (String(staff.role) === "super_admin") return true;
  const rows = await staffSql!`SELECT created_by_staff_id FROM users WHERE lower(user_id) = ${userId.toLowerCase()} LIMIT 1`;
  if (!rows.length) { res.status(404).json({ error: "Customer not found." }); return false; }
  if (!canAccessCustomerScope(staff.role, staff.id, rows[0].created_by_staff_id)) {
    res.status(403).json({ error: "Admins can manage customers and accounts only within their assigned customer scope." });
    return false;
  }
  return true;
}

app.patch("/api/staff/users/:userId/owner", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can reassign customer ownership." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const ownerStaffId = req.body?.ownerStaffId === null || req.body?.ownerStaffId === "" ? null : String(req.body?.ownerStaffId || "").trim();
  if (ownerStaffId && ownerStaffId.length > 160) return res.status(400).json({ error: "Choose an active Admin." });
  const result = await staffSql.begin(async (tx) => {
    const users = await tx`SELECT user_id, created_by_staff_id FROM users WHERE lower(user_id) = ${userId} FOR UPDATE`;
    if (!users.length) return "missing" as const;
    if (ownerStaffId) {
      const owners = await tx`SELECT id FROM staff_members WHERE id = ${ownerStaffId} AND role = 'limited_admin' AND active = true LIMIT 1`;
      if (!owners.length) return "invalid_owner" as const;
    }
    const previous = users[0].created_by_staff_id ? String(users[0].created_by_staff_id) : null;
    await tx`UPDATE users SET created_by_staff_id = ${ownerStaffId}, updated_at = now() WHERE lower(user_id) = ${userId}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer ownership reassigned', ${userId}, ${JSON.stringify({ previousOwnerStaffId: previous, ownerStaffId })})`;
    return "updated" as const;
  });
  if (result === "missing") return res.status(404).json({ error: "Customer not found." });
  if (result === "invalid_owner") return res.status(400).json({ error: "Choose an active Admin." });
  return res.json({ ok: true, ownerStaffId });
});

app.post("/api/staff/users/:userId/password", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: "The new password must be 8 to 128 characters." });
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  const changed = await staffSql!.begin(async (tx) => {
    const rows = await tx`UPDATE users SET password_hash = ${passwordHash}, password_salt = ${salt}, updated_at = now() WHERE lower(user_id) = ${userId} RETURNING user_id`;
    if (!rows.length) return false;
    await tx`DELETE FROM sessions WHERE lower(user_id) = ${userId}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer password reset', ${userId}, 'Customer sessions revoked')`;
    return true;
  });
  if (!changed) return res.status(404).json({ error: "Customer not found." });
  return res.json({ ok: true, sessionsRevoked: true });
});

app.patch("/api/staff/users/:userId/profile", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const first = typeof req.body?.first === "string" ? req.body.first.trim() : "";
  const last = typeof req.body?.last === "string" ? req.body.last.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!first || first.length > 80 || !last || last.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return res.status(400).json({ error: "Enter a valid customer name and email address." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = await tx`SELECT user_id FROM users WHERE lower(user_id) = ${userId} FOR UPDATE`;
    if (!rows.length) return "missing" as const;
    const duplicate = await tx`SELECT user_id FROM users WHERE lower(email) = ${email} AND lower(user_id) <> ${userId} LIMIT 1`;
    if (duplicate.length) return "duplicate" as const;
    await tx`UPDATE users SET first_name = ${first}, last_name = ${last}, email = ${email}, updated_at = now() WHERE lower(user_id) = ${userId}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer profile updated', ${userId}, ${JSON.stringify({ first, last, email })})`;
    return "updated" as const;
  });
  if (result === "missing") return res.status(404).json({ error: "Customer not found." });
  if (result === "duplicate") return res.status(409).json({ error: "That email address is already in use." });
  return res.json({ ok: true });
});

app.post("/api/staff/users/:userId/accounts", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const productType = String(req.body?.productType || "checking");
  const product = ACCOUNT_PRODUCTS[productType];
  if (!name || name.length > 80 || !product) return res.status(400).json({ error: "Enter an account name and valid account product." });
  const id = `acct-${randomUUID()}`;
  const fullNumber = generateAccountNumber();
  const maskedNumber = fullNumber.slice(-4);
  const encryptedNumber = encryptAccountNumber(fullNumber);
  const ciphertext = encryptedNumber?.accountNumberCiphertext ?? null;
  const iv = encryptedNumber?.accountNumberIv ?? null;
  const authTag = encryptedNumber?.accountNumberAuthTag ?? null;
  await staffSql!.begin(async (tx) => {
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number_ciphertext, account_number_iv, account_number_auth_tag, balance_cents, can_spend) VALUES (${id}, ${userId}, ${name}, ${product.kind}, ${product.dashboardType}, ${maskedNumber}, ${ciphertext}, ${iv}, ${authTag}, 0, ${product.canSpend})`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${id}, 0)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer account opened', ${userId}, ${'Account: ' + name + '; product: ' + productType})`;
  });
  return res.status(201).json({ id, name, kind: product.kind, dashboardType: product.dashboardType, maskedNumber, balanceCents: 0 });
});

app.get("/api/staff/users/:userId/accounts", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const accounts = await staffSql!`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS "dashboardType", a.masked_number AS "maskedNumber", a.balance_cents + COALESCE(la.adjustment_cents, 0) AS "balanceCents", a.is_locked AS "isLocked" FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${userId} ORDER BY a.created_at, a.name`;
  return res.json({ accounts });
});

app.post("/api/staff/users/:userId/accounts/bulk-lock", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const rawIds: unknown = req.body?.accountIds;
  const accountIds: string[] = Array.isArray(rawIds) ? Array.from(new Set((rawIds as unknown[]).filter((value): value is string => typeof value === "string").map((value) => value.trim()).filter(Boolean))) : [];
  const locked = req.body?.locked;
  if (!accountIds.length || accountIds.length > 100 || typeof locked !== "boolean") return res.status(400).json({ error: "Choose 1–100 accounts and a locked or unlocked state." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = await tx`SELECT id FROM accounts WHERE user_id = ${userId} AND id = ANY(${accountIds}::text[]) FOR UPDATE`;
    if (rows.length !== accountIds.length) return false;
    await tx`UPDATE accounts SET is_locked = ${locked}, updated_at = now() WHERE user_id = ${userId} AND id = ANY(${accountIds}::text[])`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${locked ? "Customer accounts bulk locked" : "Customer accounts bulk unlocked"}, ${userId}, ${JSON.stringify({ accountIds })})`;
    return true;
  });
  if (!result) return res.status(404).json({ error: "One or more accounts were not found for this customer." });
  return res.json({ ok: true, count: accountIds.length, locked });
});

app.patch("/api/staff/users/:userId/accounts/:accountId/lock", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const locked = req.body?.locked;
  if (typeof locked !== "boolean") return res.status(400).json({ error: "Choose locked or unlocked status." });
  const rows = await staffSql!`UPDATE accounts SET is_locked = ${locked}, updated_at = now() WHERE id = ${String(req.params.accountId)} AND user_id = ${userId} RETURNING id`;
  if (!rows.length) return res.status(404).json({ error: "Account not found." });
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${locked ? "Customer account locked" : "Customer account unlocked"}, ${userId}, ${JSON.stringify({ accountId: String(req.params.accountId) })})`;
  return res.json({ ok: true, isLocked: locked });
});

app.get("/api/staff/users/:userId/accounts/:accountId/statement", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const accountId = String(req.params.accountId || "").trim();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const accountRows = await staffSql!`SELECT id, name, account_kind, masked_number, balance_cents, created_at::date AS opened_date FROM accounts WHERE id = ${accountId} AND user_id = ${userId} LIMIT 1`;
  if (!accountRows.length) return res.status(404).json({ error: "Account not found for this customer." });
  const account = accountRows[0];
  const from = String(req.query.from || String(account.opened_date).slice(0, 10)).trim();
  const to = String(req.query.to || new Date().toISOString().slice(0, 10)).trim();
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!validDate(from) || !validDate(to) || from > to) return res.status(400).json({ error: "Choose a valid statement date range." });
  const [openingRows, transactionRows] = await Promise.all([
    staffSql!`SELECT COALESCE(sum(amount_cents), 0) AS prior_cents FROM transactions WHERE account_id = ${accountId} AND transaction_date < ${from}::date`,
    staffSql!`SELECT id, name, amount_cents AS "amountCents", transaction_date AS date, description, category, status, method FROM transactions WHERE account_id = ${accountId} AND transaction_date >= ${from}::date AND transaction_date <= ${to}::date ORDER BY transaction_date, created_at LIMIT 10000`,
  ]);
  const openingBalanceCents = Number(account.balance_cents) + Number(openingRows[0].prior_cents);
  const netCents = transactionRows.reduce((sum, row) => sum + Number(row.amountCents), 0);
  return res.json({ account: { id: String(account.id), name: String(account.name), kind: String(account.account_kind), maskedNumber: String(account.masked_number) }, from, to, openingBalanceCents, netCents, closingBalanceCents: openingBalanceCents + netCents, transactions: transactionRows });
});

app.delete("/api/staff/users/:userId/accounts/:accountId", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const accountId = String(req.params.accountId || "").trim();
  const result = await staffSql!.begin(async (tx) => {
    const accounts = await tx`SELECT id, name, account_kind FROM accounts WHERE id = ${accountId} AND user_id = ${userId} FOR UPDATE`;
    if (!accounts.length) return "missing" as const;
    const account = accounts[0];
    if (String(account.account_kind) === "deposit") {
      const remaining = await tx`SELECT count(*) AS count FROM accounts WHERE user_id = ${userId} AND account_kind = 'deposit' AND id <> ${accountId}`;
      if (Number(remaining[0].count) === 0) return "last_deposit" as const;
    }
    const transactions = await tx`SELECT count(*) AS count FROM transactions WHERE account_id = ${accountId}`;
    const cards = await tx`SELECT count(*) AS count FROM cards WHERE account_id = ${accountId}`;
    await tx`DELETE FROM accounts WHERE id = ${accountId} AND user_id = ${userId}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer account deleted', ${userId}, ${JSON.stringify({ accountId, name: String(account.name), transactionsDeleted: Number(transactions[0].count), cardsDeleted: Number(cards[0].count) })})`;
    return "deleted" as const;
  });
  if (result === "missing") return res.status(404).json({ error: "Account not found for this customer." });
  if (result === "last_deposit") return res.status(409).json({ error: "The customer must retain at least one deposit account." });
  return res.json({ ok: true });
});

app.patch("/api/staff/users/:userId/accounts/:accountId", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const accountId = String(req.params.accountId || "").trim();
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const hasTargetBalance = Object.prototype.hasOwnProperty.call(req.body ?? {}, "balanceCents");
  const rawTargetBalanceCents = req.body?.balanceCents;
  const targetBalanceCents = Number(rawTargetBalanceCents);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!name || name.length > 80 || (hasTargetBalance && (rawTargetBalanceCents === null || rawTargetBalanceCents === "" || !Number.isSafeInteger(targetBalanceCents) || Math.abs(targetBalanceCents) > 100000000)) || reason.length < 3 || reason.length > 300)
    return res.status(400).json({ error: "Enter an account name, a valid optional target balance, and an adjustment reason." });
  const result = await staffSql!.begin(async (tx) => {
    const accounts = await tx`SELECT a.id, a.balance_cents, a.name, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId} AND a.user_id = ${userId} FOR UPDATE OF a`;
    if (!accounts.length) return null;
    const account = accounts[0];
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    const nextBalance = hasTargetBalance ? targetBalanceCents : currentBalance;
    const delta = nextBalance - currentBalance;
    await tx`UPDATE accounts SET name = ${name}, updated_at = now() WHERE id = ${accountId}`;
    if (delta !== 0) {
      await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
      const transactionId = `txn-${randomUUID()}`;
      await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${transactionId}, ${userId}, ${accountId}, 'ACCOUNT BALANCE ADJUSTMENT', ${delta}, CURRENT_DATE, ${reason}, 'Admin adjustment', 'Posted', 'Staff Adjustment', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), reason })}::jsonb)`;
    }
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${hasTargetBalance ? "Customer account balance adjusted" : "Account details updated"}, ${userId}, ${JSON.stringify({ accountId, previousName: String(account.name), name, previousBalanceCents: currentBalance, balanceCents: nextBalance, reason })})`;
    return { balanceCents: nextBalance };
  });
  if (!result) return res.status(404).json({ error: "Account not found for this customer." });
  return res.json({ ok: true, ...result });
});

app.get("/api/staff/users/:userId/transactions", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const rows = await staffSql!`SELECT t.id, t.name, t.amount_cents AS "amountCents", t.transaction_date AS date, t.description, t.category, t.status, t.method, a.name AS "accountName" FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.user_id = ${userId} ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 500`;
  return res.json({ transactions: rows });
});

async function correctCustomerHistoryTransaction(req: Request, res: Response) {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const id = String(req.params.transactionId || req.body?.transactionId || "").trim();
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const amountCents = typeof req.body?.amountCents === "number" ? req.body.amountCents : Number.NaN;
  const date = String(req.body?.date || "");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const today = new Date().toISOString().slice(0, 10);
  if (!id || !name || name.length > 120 || description.length > 500 || !Number.isSafeInteger(amountCents) || Math.abs(amountCents) > 100000000 || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > today) {
    return res.status(400).json({ error: "Provide a valid description, signed amount, and non-future date." });
  }
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.status FROM transactions t WHERE t.id = ${id} AND t.user_id = ${userId} FOR UPDATE`
      : await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.status FROM transactions t JOIN users u ON u.user_id = t.user_id WHERE t.id = ${id} AND t.user_id = ${userId} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF t, u`;
    if (!rows.length) return null;
    const previous = rows[0];
    const accounts = await tx`SELECT a.account_kind, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${String(previous.account_id)} AND a.user_id = ${userId} FOR UPDATE OF a`;
    if (!accounts.length) return { error: "account_not_found" as const };
    const account = accounts[0];
    const delta = correctionBalanceDelta(String(previous.status), Number(previous.amount_cents), amountCents);
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    if (wouldOverdrawDeposit(String(staff.role), String(account.account_kind), currentBalance, delta)) {
      return { error: "insufficient_funds" as const };
    }
    await tx`UPDATE transactions SET name = ${name}, amount_cents = ${amountCents}, transaction_date = ${date}, description = ${description} WHERE id = ${id} AND user_id = ${userId}`;
    if (delta !== 0) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(previous.account_id)}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer history transaction corrected', ${userId}, ${JSON.stringify(transactionCorrectionAuditDetail(
      id,
      String(previous.account_id),
      String(previous.status),
      { name: String(previous.name), amountCents: Number(previous.amount_cents), date: String(previous.transaction_date).slice(0, 10), description: String(previous.description || "") },
      { name, amountCents, date, description },
      delta,
    ))})`;
    return { balanceCents: currentBalance + delta };
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  if ("error" in result) {
    if (result.error === "account_not_found") return res.status(404).json({ error: "Account not found for this transaction." });
    if (result.error === "insufficient_funds") return res.status(400).json({ error: "This correction would make the deposit account balance negative." });
  }
  return res.json({ ok: true, ...result });
}

app.patch("/api/staff/users/:userId/transactions", correctCustomerHistoryTransaction);
app.patch("/api/staff/users/:userId/transactions/:transactionId", correctCustomerHistoryTransaction);

async function removeCustomerHistoryTransaction(req: Request, res: Response) {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const id = String(req.params.transactionId || req.body?.transactionId || "").trim();
  if (!id) return res.status(400).json({ error: "Choose a transaction to remove." });
  if (req.body?.confirm !== true) return res.status(400).json({ error: "Confirm transaction removal." });
  const result = await staffSql!.begin(async (tx) => {
    const rows = staff.role === "super_admin"
      ? await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.status FROM transactions t WHERE t.id = ${id} AND t.user_id = ${userId} FOR UPDATE`
      : await tx`SELECT t.id, t.user_id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.status FROM transactions t JOIN users u ON u.user_id = t.user_id WHERE t.id = ${id} AND t.user_id = ${userId} AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF t, u`;
    if (!rows.length) return null;
    const transaction = rows[0];
    const accounts = await tx`SELECT a.account_kind, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${String(transaction.account_id)} AND a.user_id = ${userId} FOR UPDATE OF a`;
    if (!accounts.length) return { error: "account_not_found" as const };
    const account = accounts[0];
    const amountCents = Number(transaction.amount_cents);
    const reversalCents = removalBalanceReversal(String(transaction.status), amountCents);
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    if (wouldOverdrawDeposit(String(staff.role), String(account.account_kind), currentBalance, reversalCents)) {
      return { error: "insufficient_funds" as const };
    }
    if (reversalCents !== 0) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(transaction.account_id)}, ${reversalCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${reversalCents}, updated_at = now()`;
    await tx`DELETE FROM transactions WHERE id = ${id} AND user_id = ${userId}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer history transaction removed', ${userId}, ${JSON.stringify({ transactionId: id, accountId: String(transaction.account_id), name: String(transaction.name), amountCents, status: String(transaction.status), date: String(transaction.transaction_date).slice(0, 10), reversedAmountCents: reversalCents })})`;
    return { balanceCents: currentBalance + reversalCents };
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  if ("error" in result) {
    if (result.error === "account_not_found") return res.status(404).json({ error: "Account not found for this transaction." });
    if (result.error === "insufficient_funds") return res.status(400).json({ error: "Removing this credit would make the deposit account balance negative." });
  }
  return res.json({ ok: true, ...result });
}

app.delete("/api/staff/users/:userId/transactions", removeCustomerHistoryTransaction);
app.delete("/api/staff/users/:userId/transactions/:transactionId", removeCustomerHistoryTransaction);

app.post("/api/staff/users/:userId/fund", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const amount = Number(req.body?.amount);
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || cents < 1) return res.status(400).json({ error: "Enter a funding amount between $0.01 and $1,000,000." });
  const fundingDescription = typeof req.body?.description === "string" ? req.body.description.trim() : "Account funding";
  const fundingDate = typeof req.body?.date === "string" ? req.body.date.trim() : new Date().toISOString().slice(0, 10);
  if (!/^[A-Za-z0-9 ,.&()\-]{1,80}$/.test(fundingDescription)) return res.status(400).json({ error: "Choose a valid funding description." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fundingDate) || new Date(`${fundingDate}T00:00:00Z`).toISOString().slice(0, 10) !== fundingDate || fundingDate > new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: "Choose a valid funding date no later than today." });
  const idempotencyKey = typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey.trim() : "";
  if (!isValidStaffFundingIdempotencyKey(idempotencyKey)) return res.status(400).json({ error: "Refresh the form and submit a valid funding request." });
  const requestedAccountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
  // Each earlier POST created a fresh row and incremented the ledger again; a deterministic primary key makes retries of this request a no-op.
  const transactionId = staffFundingTransactionId(String(staff.id), userId, idempotencyKey);
  const result = await staffSql!.begin(async (tx) => {
    const accounts = requestedAccountId
      ? await tx`SELECT id, account_kind, dashboard_type FROM accounts WHERE id = ${requestedAccountId} AND user_id = ${userId} FOR UPDATE`
      : await tx`SELECT id, account_kind, dashboard_type FROM accounts WHERE user_id = ${userId} ORDER BY CASE WHEN account_kind = 'deposit' AND dashboard_type = 'checking' THEN 0 ELSE 1 END, created_at, id LIMIT 1 FOR UPDATE`;
    if (!accounts.length) return null;
    const account = accounts[0];
    const accountId = String(account.id);
    const accountKind = String(account.account_kind);
    const dashboardType = String(account.dashboard_type);
    const inserted = await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${transactionId}, ${userId}, ${accountId}, ${fundingDescription}, ${cents}, ${fundingDate}::date, ${staffHistoryShortDescription(fundingDescription, "credit")}, 'Staff funding', 'Posted', 'Staff funding', ${transactionId}, ${JSON.stringify({ staffId: String(staff.id), accountKind, dashboardType, amountCents: cents, staffFunding: true, originalLogoId: 'bravera-funding' })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`;
    if (!inserted.length) {
      const existing = await tx`SELECT user_id, account_id, amount_cents, metadata->>'staffId' AS staff_id FROM transactions WHERE id = ${transactionId}`;
      if (!existing.length || !matchesStaffFundingIdentity({
        staffId: String(existing[0].staff_id || ""),
        userId: String(existing[0].user_id),
        accountId: String(existing[0].account_id),
        amountCents: Number(existing[0].amount_cents),
      }, {
        staffId: String(staff.id),
        userId,
        accountId,
        amountCents: cents,
      })) {
        return { error: "idempotency_conflict" as const };
      }
      return { accountId, transactionId, alreadyApplied: true };
    }
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${cents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${cents}, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer funded', ${userId}, ${JSON.stringify({ accountId, accountKind, dashboardType, amountCents: cents, transactionId })})`;
    return { accountId, transactionId, alreadyApplied: false };
  });
  if (!result) return res.status(404).json({ error: "Customer has no account." });
  if ("error" in result) return res.status(409).json({ error: "This funding request key was already used for a different customer, account, or amount. Start a new request." });
  return res.status(result.alreadyApplied ? 200 : 201).json({ ok: true, ...result });
});

app.post("/api/staff/users/:userId/transactions", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const amount = Number(req.body?.amount);
  const direction = req.body?.direction;
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const date = req.body?.date === undefined ? new Date().toISOString().slice(0, 10) : String(req.body.date);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const validCalendarDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
  const today = new Date().toISOString().slice(0, 10);
  const amountCents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || amountCents < 1 || !["credit", "debit"].includes(direction) || !name || name.length > 120 || description.length > 500 || !validCalendarDate || date > today) return res.status(400).json({ error: "Enter a valid transaction date (not in the future), name, direction, and amount." });
  const cents = amountCents * (direction === "debit" ? -1 : 1);
  const requestedAccountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
  const result = await staffSql!.begin(async (tx) => {
    const accounts = requestedAccountId
      ? await tx`SELECT id, account_kind, dashboard_type, created_at::date AS opened_date FROM accounts WHERE id = ${requestedAccountId} AND user_id = ${userId} FOR UPDATE`
      : await tx`SELECT id, account_kind, dashboard_type, created_at::date AS opened_date FROM accounts WHERE user_id = ${userId} ORDER BY CASE WHEN account_kind = 'deposit' AND dashboard_type = 'checking' THEN 0 ELSE 1 END, created_at, id LIMIT 1 FOR UPDATE`;
    if (!accounts.length) return { error: "no_account" as const };
    const account = accounts[0];
    const accountId = String(account.id);
    const accountKind = String(account.account_kind);
    const dashboardType = String(account.dashboard_type);
    const openedDate = String(account.opened_date).slice(0, 10);
    if (date < openedDate) return { error: "before_open_date" as const };
    if (cents < 0 && accountKind !== "deposit") return { error: "non_deposit_debit" as const };
    if (cents < 0) {
      const current = await tx`SELECT COALESCE(la.adjustment_cents, 0) AS adjustment, a.balance_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId}`;
      if (Number(current[0].balance_cents) + Number(current[0].adjustment) < Math.abs(cents)) return { error: "insufficient_funds" as const };
    }
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${cents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${cents}, updated_at = now()`;
    const id = `txn-${randomUUID()}`;
    const transactionDescription = description || staffHistoryShortDescription(name, direction);
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${id}, ${userId}, ${accountId}, ${name}, ${cents}, ${date}, ${transactionDescription}, 'Staff adjustment', 'Posted', 'Staff Entry', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), direction, accountKind, dashboardType })}::jsonb)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer transaction added', ${userId}, ${JSON.stringify({ transactionId: id, accountId, accountKind, dashboardType, direction, name, amountCents: cents, date, description: transactionDescription })})`;
    return { id };
  });
  if (result.error === "no_account") return res.status(404).json({ error: "Customer has no account." });
  if (result.error === "before_open_date") return res.status(400).json({ error: "Transaction date cannot be before the account opening date." });
  if (result.error === "non_deposit_debit") return res.status(400).json({ error: "Debits are available for deposit accounts only; use a positive credit for this account type." });
  if (result.error === "insufficient_funds") return res.status(400).json({ error: "This debit would make the account balance negative." });
  return res.status(201).json({ ok: true, id: result.id });
});

app.post("/api/staff/users/:userId/generate-transactions", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;

  const startDate = req.body?.startDate;
  const endDate = req.body?.endDate;
  const cadence = req.body?.cadence as HistoryCadence;
  const perPeriod = Number(req.body?.perPeriod);
  const randomize = req.body?.randomize === undefined ? true : req.body.randomize;
  const requestedAccountId = req.body?.accountId === undefined ? "all" : req.body.accountId;
  const today = new Date().toISOString().slice(0, 10);
  if (!isValidHistoryDate(startDate) || !isValidHistoryDate(endDate) || startDate > endDate || endDate > today) {
    return res.status(400).json({ error: "Choose a valid date range that ends today or earlier." });
  }
  if (!( ["daily", "weekly", "monthly", "yearly"] as string[]).includes(cadence) || !Number.isInteger(perPeriod) || perPeriod < 1 || perPeriod > 5) {
    return res.status(400).json({ error: "Choose a supported cadence and between 1 and 5 events per period." });
  }
  if (typeof randomize !== "boolean") return res.status(400).json({ error: "Choose whether to randomize the simulated activity." });
  if (typeof requestedAccountId !== "string" || !requestedAccountId.trim() || requestedAccountId.length > 160) {
    return res.status(400).json({ error: "Choose all accounts or one valid customer account." });
  }
  const accountId = requestedAccountId.trim();

  let periods;
  try {
    periods = buildHistoryPeriods(startDate, endDate, cadence, perPeriod);
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Choose a shorter date range." });
  }

  let result;
  try {
    result = await staffSql!.begin(async (tx) => {
      const accountRows = accountId === "all"
        ? await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, to_char((a.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS opened_on FROM accounts a WHERE a.user_id = ${userId} ORDER BY a.id FOR UPDATE OF a`
        : await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, to_char((a.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS opened_on FROM accounts a WHERE a.user_id = ${userId} AND a.id = ${accountId} ORDER BY a.id FOR UPDATE OF a`;
      if (!accountRows.length) return { error: accountId === "all" ? "no_account" as const : "account_not_found" as const };

      const accountIds = accountRows.map((row) => String(row.id));
      await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) SELECT id, 0 FROM accounts WHERE id = ANY(${accountIds}::text[]) ON CONFLICT (account_id) DO NOTHING`;
      await tx`SELECT account_id FROM ledger_adjustments WHERE account_id = ANY(${accountIds}::text[]) ORDER BY account_id FOR UPDATE`;
      const balanceRows = await tx`SELECT a.id, a.balance_cents + la.adjustment_cents AS balance_cents FROM accounts a JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ANY(${accountIds}::text[]) ORDER BY a.id`;
      const balancesByAccount = new Map(balanceRows.map((row) => [String(row.id), Number(row.balance_cents)]));
      const accounts: HistoryAccount[] = accountRows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        accountKind: String(row.account_kind),
        dashboardType: String(row.dashboard_type),
        openedOn: String(row.opened_on),
        balanceCents: balancesByAccount.get(String(row.id)) ?? Number.NaN,
      }));
      const generated = generateSimulatedHistory(accounts, {
        startDate,
        endDate,
        cadence,
        perPeriod,
        randomize,
        today,
      }, periods);
      if (!generated.entries.length) return { error: "no_activity" as const };

      const accountById = new Map(accounts.map((account) => [account.id, account]));
      const columns = [
        "id", "user_id", "account_id", "name", "amount_cents", "transaction_date",
        "description", "category", "status", "method", "reference", "metadata",
      ] as const;
      for (let offset = 0; offset < generated.entries.length; offset += HISTORY_TRANSACTION_INSERT_BATCH_SIZE) {
        const values = generated.entries.slice(offset, offset + HISTORY_TRANSACTION_INSERT_BATCH_SIZE).map((entry) => {
          const account = accountById.get(entry.accountId)!;
          return {
            id: `txn-${randomUUID()}`,
            user_id: userId,
            account_id: entry.accountId,
            name: entry.name,
            amount_cents: entry.amountCents,
            transaction_date: entry.date,
            description: entry.description,
            category: entry.category,
            status: "Posted",
            method: "Simulated Activity",
            reference: `sim-${entry.eventId}`,
            metadata: tx.json({
              staffId: String(staff.id),
              simulated: true,
              generator: "staff-history-v1",
              eventId: entry.eventId,
              eventType: entry.eventType,
              accountKind: account.accountKind,
              dashboardType: account.dashboardType,
              ...(entry.counterpartyAccountId ? { counterpartyAccountId: entry.counterpartyAccountId } : {}),
            }),
          };
        });
        await tx`INSERT INTO transactions ${tx(values, columns)}`;
      }

      const balanceChanges = accounts.map((account) => ({
        accountId: account.id,
        deltaCents: (generated.finalBalances.get(account.id) ?? account.balanceCents) - account.balanceCents,
      })).filter((change) => change.deltaCents !== 0);
      for (const change of balanceChanges) {
        await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${change.accountId}, ${change.deltaCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${change.deltaCents}, updated_at = now()`;
      }

      await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer simulated history generated', ${userId}, ${JSON.stringify({ startDate, endDate, cadence, perPeriod, randomize, accountId, periods: generated.periods, eventsRequested: generated.periods * perPeriod, eventsGenerated: generated.eventsGenerated, transactionsAdded: generated.entries.length, balanceChanges })})`;
      return {
        eventsGenerated: generated.eventsGenerated,
        transactionsAdded: generated.entries.length,
        periods: generated.periods,
        accountsAffected: [...new Set(generated.entries.map((entry) => entry.accountId))],
      };
    });
  } catch (error) {
    if (error instanceof RangeError) return res.status(400).json({ error: error.message });
    throw error;
  }

  if ("error" in result) {
    if (result.error === "no_account") return res.status(404).json({ error: "Customer has no account." });
    if (result.error === "account_not_found") return res.status(404).json({ error: "Selected account was not found for this customer." });
    return res.status(400).json({ error: "No everyday transaction history could be generated. Choose dates on or after an account's opening date and select an eligible checking, savings, or credit-card account." });
  }
  return res.status(201).json({ ok: true, ...result });
});

app.get("/api/staff/messages/inbox", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const conversations = staff.role === "super_admin"
    ? await staffSql!`SELECT u.user_id AS "userId", u.first_name AS first, u.last_name AS last, u.email, m.body AS "lastMessage", m.sender AS "lastSender", m.created_at AS "lastMessageAt" FROM users u LEFT JOIN LATERAL (SELECT body, sender, created_at FROM customer_staff_messages WHERE user_id = u.user_id ORDER BY created_at DESC LIMIT 1) m ON true ORDER BY m.created_at DESC NULLS LAST, u.last_name, u.first_name LIMIT 1000`
    : await staffSql!`SELECT u.user_id AS "userId", u.first_name AS first, u.last_name AS last, u.email, m.body AS "lastMessage", m.sender AS "lastSender", m.created_at AS "lastMessageAt" FROM users u LEFT JOIN LATERAL (SELECT body, sender, created_at FROM customer_staff_messages WHERE user_id = u.user_id ORDER BY created_at DESC LIMIT 1) m ON true WHERE u.created_by_staff_id = ${String(staff.id)} ORDER BY m.created_at DESC NULLS LAST, u.last_name, u.first_name LIMIT 1000`;
  return res.json({ conversations });
});

app.get("/api/staff/users/:userId/messages", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const messages = await staffSql!`SELECT id, staff_id AS "staffId", staff_name AS "staffName", sender, body, created_at AS "createdAt" FROM customer_staff_messages WHERE user_id = ${userId} ORDER BY created_at ASC LIMIT 500`;
  return res.json({ messages });
});

app.post("/api/staff/users/:userId/messages", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 4000) return res.status(400).json({ error: "Enter a message up to 4000 characters." });
  const id = randomUUID();
  await staffSql!`INSERT INTO customer_staff_messages (id, user_id, staff_id, staff_name, sender, body) VALUES (${id}, ${userId}, ${String(staff.id)}, ${String(staff.name)}, 'staff', ${body})`;
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer message sent', ${userId}, 'One-to-one staff message')`;
  return res.status(201).json({ id });
});

app.get("/api/customer/messages", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (!staffSql) return res.json({ messages: listCustomerMessages(user.userId) });
  const customers = await staffSql`SELECT is_restricted FROM users WHERE user_id = ${user.userId} LIMIT 1`;
  if (!customers.length) return res.status(404).json({ error: "Customer record not found." });
  if (customers[0].is_restricted) return res.status(403).json({ error: "Customer access is restricted." });
  const messages = await staffSql`SELECT id, sender, body, created_at AS "createdAt" FROM customer_staff_messages WHERE user_id = ${user.userId} ORDER BY created_at ASC LIMIT 500`;
  return res.json({ messages });
});

app.post("/api/customer/messages", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 4000) return res.status(400).json({ error: "Enter a message up to 4000 characters." });
  if (!staffSql) {
    const message = addCustomerMessage(user.userId, body);
    return res.status(201).json({ id: message.id });
  }
  const customers = await staffSql`SELECT is_restricted FROM users WHERE user_id = ${user.userId} LIMIT 1`;
  if (!customers.length) return res.status(404).json({ error: "Customer record not found." });
  if (customers[0].is_restricted) return res.status(403).json({ error: "Customer access is restricted." });
  const staffRows = await staffSql`SELECT id FROM staff_members WHERE id = (SELECT created_by_staff_id FROM users WHERE user_id = ${user.userId})`;
  const id = randomUUID();
  const assignedStaffId = staffRows.length ? String(staffRows[0].id) : null;
  await staffSql`INSERT INTO customer_staff_messages (id, user_id, staff_id, staff_name, sender, body) VALUES (${id}, ${user.userId}, ${assignedStaffId}, 'Customer', 'customer', ${body})`;
  return res.status(201).json({ id });
});

app.post("/api/staff/users/:userId/pin", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const pin = String(req.body?.pin || "").trim();
  if (!isValidPin(pin)) return res.status(400).json({ error: "PIN must be exactly 4 digits." });
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pin, salt, 64).toString("hex");
  const rows = await staffSql!`UPDATE users SET pin_hash = ${hash}, pin_salt = ${salt}, updated_at = now() WHERE lower(user_id) = ${userId} OR lower(email) = ${userId} RETURNING user_id`;
  if (!rows.length) return res.status(404).json({ error: "Customer not found." });
  await staffSql!`UPDATE sessions SET pin_verified = false WHERE user_id = ${String(rows[0].user_id)}`;
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer PIN changed', ${String(rows[0].user_id)}, 'PIN assigned or reset; sessions locked')`;
  return res.json({ ok: true });
});

app.patch("/api/staff/users/:userId/access", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const restricted = req.body?.restricted;
  if (typeof restricted !== "boolean") return res.status(400).json({ error: "Choose restricted or active access." });
  const rows = await staffSql!`UPDATE users SET is_restricted = ${restricted}, updated_at = now() WHERE lower(user_id) = ${userId} OR lower(email) = ${userId} RETURNING user_id`;
  if (!rows.length) return res.status(404).json({ error: "Customer not found." });
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${restricted ? "Customer restricted" : "Customer reinstated"}, ${String(rows[0].user_id)}, 'Customer access status changed')`;
  return res.json({ ok: true, isRestricted: restricted });
});

app.get("/api/staff/cards", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const cards = staff.role === "super_admin"
    ? await staffSql!`SELECT id, user_id AS "userId", account_id AS "accountId", label, product, last4, network, holder, expires, is_active AS active FROM cards ORDER BY created_at DESC`
    : await staffSql!`SELECT c.id, c.user_id AS "userId", c.account_id AS "accountId", c.label, c.product, c.last4, c.network, c.holder, c.expires, c.is_active AS active FROM cards c JOIN users u ON u.user_id = c.user_id WHERE u.created_by_staff_id = ${String(staff.id)} ORDER BY c.created_at DESC`;
  return res.json({ cards });
});

app.post("/api/staff/cards/bulk", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const rawIds: unknown = req.body?.cardIds;
  const ids: string[] = Array.isArray(rawIds) ? Array.from(new Set((rawIds as unknown[]).filter((value): value is string => typeof value === "string").map((value) => value.trim()).filter(Boolean))) : [];
  const active = req.body?.active;
  if (!ids.length || ids.length > 100 || typeof active !== "boolean") return res.status(400).json({ error: "Choose 1–100 cards and an active or frozen state." });
  const result = await staffSql!.begin(async (tx) => {
    const cards = staff.role === "super_admin"
      ? await tx`SELECT id FROM cards WHERE id = ANY(${ids}::text[]) FOR UPDATE`
      : await tx`SELECT c.id FROM cards c JOIN users u ON u.user_id = c.user_id WHERE c.id = ANY(${ids}::text[]) AND u.created_by_staff_id = ${String(staff.id)} FOR UPDATE OF c`;
    if (cards.length !== ids.length) return false;
    await tx`UPDATE cards SET is_active = ${active} WHERE id = ANY(${ids}::text[])`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${active ? "Cards bulk unfrozen" : "Cards bulk frozen"}, ${String(ids.length)}, ${JSON.stringify({ cardIds: ids })})`;
    return true;
  });
  if (!result) return res.status(403).json({ error: "One or more cards are unavailable to your account." });
  return res.json({ ok: true, count: ids.length, active });
});

app.patch("/api/staff/cards/:id", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id);
  const card = await staffSql!`SELECT user_id FROM cards WHERE id = ${id} LIMIT 1`;
  if (!card.length) return res.status(404).json({ error: "Card not found." });
  if (!await ensureStaffOwnsCustomer(staff, String(card[0].user_id), res)) return;
  const active = req.body?.active;
  if (typeof active !== "boolean") return res.status(400).json({ error: "Choose active or frozen status." });
  const rows = await staffSql!`UPDATE cards SET is_active = ${active} WHERE id = ${String(req.params.id)} RETURNING id`;
  if (!rows.length) return res.status(404).json({ error: "Card not found." });
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, ${active ? "Card unfrozen" : "Card frozen"}, ${String(req.params.id)}, 'Card status changed')`;
  return res.json({ ok: true });
});

app.post("/api/staff/cards/:id/reissue", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const id = String(req.params.id);
  const card = await staffSql!`SELECT user_id FROM cards WHERE id = ${id} LIMIT 1`;
  if (!card.length) return res.status(404).json({ error: "Card not found." });
  if (!await ensureStaffOwnsCustomer(staff, String(card[0].user_id), res)) return;
  const issued = await staffSql!.begin(async (tx) => {
    const cards = await tx`SELECT user_id, account_id, label, product, network, holder FROM cards WHERE id = ${id} FOR UPDATE`;
    if (!cards.length) return null;
    const old = cards[0];
    await tx`UPDATE cards SET is_active = false WHERE id = ${id}`;
    const replacementId = randomUUID();
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    await tx`INSERT INTO cards (id, user_id, account_id, label, product, last4, network, holder, expires, is_active) VALUES (${replacementId}, ${old.user_id}, ${old.account_id}, ${old.label}, ${old.product}, ${last4}, ${old.network}, ${old.holder}, ${'12/' + String(new Date().getFullYear() + 4).slice(-2)}, true)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Card reissued', ${replacementId}, ${'Replacement for ' + id})`;
    return { id: replacementId, last4 };
  });
  if (!issued) return res.status(404).json({ error: "Card not found." });
  return res.status(201).json(issued);
});

app.get("/api/staff/limits", async (req, res) => {
  if (!await requireOperationalStaff(req, res)) return;
  const limits = await staffSql!`SELECT product_id AS "productId", daily_limit_cents AS "dailyLimitCents", transfer_fee_cents AS "transferFeeCents", updated_by AS "updatedBy", updated_at AS "updatedAt" FROM product_controls ORDER BY product_id`;
  return res.json({ limits });
});

app.put("/api/staff/limits/:productId", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const dailyLimitCents = Number(req.body?.dailyLimitCents);
  const transferFeeCents = Number(req.body?.transferFeeCents);
  if (!Number.isSafeInteger(dailyLimitCents) || dailyLimitCents < 0 || !Number.isSafeInteger(transferFeeCents) || transferFeeCents < 0) return res.status(400).json({ error: "Limits and fees must be non-negative whole cents." });
  const rows = await staffSql!`UPDATE product_controls SET daily_limit_cents = ${dailyLimitCents}, transfer_fee_cents = ${transferFeeCents}, updated_by = ${String(staff.email)}, updated_at = now() WHERE product_id = ${String(req.params.productId)} RETURNING product_id`;
  if (!rows.length) return res.status(404).json({ error: "Product controls not found." });
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Product limits or fees changed', ${String(req.params.productId)}, ${`Daily limit cents=${dailyLimitCents}; fee cents=${transferFeeCents}`})`;
  return res.json({ ok: true });
});

app.post("/api/auth/logout", async (req, res) => {
  const token = String(req.cookies?.[SESSION_COOKIE] || "");
  if (staffSql && token) await staffSql`DELETE FROM sessions WHERE token = ${staffTokenHash(token)}`;
  destroySession(token);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

app.post("/api/staff/logout", async (req, res) => {
  const token = String(req.cookies?.[STAFF_COOKIE] || "");
  if (staffSql && token) await staffSql`DELETE FROM staff_sessions WHERE token_hash = ${staffTokenHash(token)}`;
  res.clearCookie(STAFF_COOKIE, { path: "/" });
  res.clearCookie(STAFF_EMAIL_COOKIE, { path: "/" });
  res.json({ ok: true });
});

// Demo environment only: account catalog and ledger operations do not move real money.
app.post("/api/customer/accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;

  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const productType = String(req.body?.productType || "checking");
  const product = ACCOUNT_PRODUCTS[productType];
  if (!name || name.length > 80 || !CUSTOMER_ACCOUNT_PRODUCTS.has(productType) || !product) {
    return res.status(400).json({ error: "Enter an account name and choose a supported account type." });
  }
  if (!staffSql || !user.databaseBacked) {
    return res.status(503).json({ error: "Online account opening is unavailable for this profile. Contact Bravera for assistance." });
  }

  const id = `acct-${randomUUID()}`;
  const fullNumber = generateAccountNumber();
  const maskedNumber = fullNumber.slice(-4);
  const encryptedNumber = encryptAccountNumber(fullNumber);
  await staffSql.begin(async (tx) => {
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number_ciphertext, account_number_iv, account_number_auth_tag, balance_cents, can_spend) VALUES (${id}, ${user.userId}, ${name}, ${product.kind}, ${product.dashboardType}, ${maskedNumber}, ${encryptedNumber?.accountNumberCiphertext ?? null}, ${encryptedNumber?.accountNumberIv ?? null}, ${encryptedNumber?.accountNumberAuthTag ?? null}, 0, ${product.canSpend})`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${id}, 0)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${user.email}, 'customer', 'Customer account opened', ${user.userId}, ${JSON.stringify({ accountId: id, name, productType })})`;
  });

  return res.status(201).json({ account: {
    id,
    name,
    kind: product.kind,
    type: product.dashboardType,
    number: maskedNumber,
    balance: 0,
    balanceLabel: "Available",
    description: name,
    canSpend: product.canSpend,
    isLocked: false,
  } });
});

app.get("/api/customer/cards", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;

  if (!staffSql || !user.databaseBacked) {
    // The local demo customer has a demo-only card just like its seeded accounts.
    // Never use this catalog as a fallback for another customer identity.
    const cards = user.userId === DEFAULT_USER_ID
      ? CARDS.map((card) => ({
          ...card,
          accountName: ACCOUNT_BY_ID[card.accountId]?.name || card.label,
          active: true,
          settings: {},
        }))
      : [];
    return res.json({ cards, persistent: false });
  }

  const rows = await staffSql`
    SELECT c.id, c.account_id AS "accountId", a.name AS "accountName", c.label,
      c.product, c.last4, c.network, c.holder, c.expires, c.is_active AS active,
      COALESCE(cs.settings, '{}'::jsonb) AS settings
    FROM cards c
    JOIN accounts a ON a.id = c.account_id AND a.user_id = c.user_id
    LEFT JOIN card_settings cs ON cs.card_id = c.id
    WHERE c.user_id = ${user.userId}
    ORDER BY c.created_at DESC, c.id
  `;
  return res.json({
    cards: rows.map((row) => ({
      id: String(row.id),
      accountId: String(row.accountId),
      accountName: String(row.accountName),
      label: String(row.label),
      product: String(row.product),
      last4: String(row.last4),
      network: String(row.network),
      holder: String(row.holder),
      expires: String(row.expires),
      active: Boolean(row.active),
      settings: row.settings && typeof row.settings === "object" && !Array.isArray(row.settings)
        ? row.settings
        : {},
    })),
    persistent: true,
  });
});

app.post("/api/customer/cards/:id/reissue", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Card ordering is unavailable for this demo profile. Please contact Bravera." });
  const cardId = String(req.params.id);
  const issued = await staffSql.begin(async (tx) => {
    const cards = await tx`SELECT id, user_id, account_id, label, product, network, holder, last4 FROM cards WHERE id = ${cardId} AND user_id = ${user.userId} FOR UPDATE`;
    if (!cards.length) return null;
    const oldCard = cards[0];
    await tx`UPDATE cards SET is_active = false WHERE id = ${cardId}`;
    const id = randomUUID();
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    const expires = `12/${String(new Date().getFullYear() + 4).slice(-2)}`;
    await tx`INSERT INTO cards (id, user_id, account_id, label, product, last4, network, holder, expires, is_active) VALUES (${id}, ${oldCard.user_id}, ${oldCard.account_id}, ${oldCard.label}, ${oldCard.product}, ${last4}, ${oldCard.network}, ${oldCard.holder}, ${expires}, true)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${user.email}, 'customer', 'Card replacement ordered', ${id}, ${'Replacement for card ending ' + String(oldCard.last4)})`;
    return { id, last4 };
  });
  if (!issued) return res.status(404).json({ error: "Card not found on your profile." });
  return res.status(201).json({ ok: true, ...issued });
});

app.patch("/api/customer/cards/:id", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;

  const on = req.body?.on;
  const reportedLost = req.body?.reportedLost;
  if (typeof on !== "boolean" || (reportedLost !== undefined && reportedLost !== true) || (reportedLost && on)) {
    return res.status(400).json({ error: "Choose a valid card status or report the card lost." });
  }
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Online card controls are unavailable for this profile." });

  const cardId = String(req.params.id);
  const result = await staffSql.begin(async (tx) => {
    const cards = await tx`
      SELECT id, last4, is_active AS active
      FROM cards
      WHERE id = ${cardId} AND user_id = ${user.userId}
      FOR UPDATE
    `;
    if (!cards.length) return null;
    const settingsRows = await tx`SELECT settings FROM card_settings WHERE card_id = ${cardId} FOR UPDATE`;
    const rawSettings = settingsRows[0]?.settings;
    const bankActive = Boolean(cards[0].active);
    const currentSettings = rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings)
      ? rawSettings as Record<string, unknown>
      : {};
    if (on && currentSettings.reportedLost === true) return { error: "reported_lost" as const };
    if (on && !bankActive) return { error: "bank_locked" as const };

    const settingsPatch = { on, ...(reportedLost ? { reportedLost: true } : {}) };
    await tx`INSERT INTO card_settings (card_id, settings, updated_at)
      VALUES (${cardId}, ${JSON.stringify(settingsPatch)}::jsonb, now())
      ON CONFLICT (card_id) DO UPDATE
      SET settings = card_settings.settings || EXCLUDED.settings, updated_at = now()`;
    const action = reportedLost
      ? "Customer card reported lost"
      : on ? "Customer card turned on" : "Customer card turned off";
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail)
      VALUES (${randomUUID()}, ${user.email}, 'customer', ${action}, ${cardId}, ${JSON.stringify({ last4: String(cards[0].last4) })})`;
    return { id: String(cards[0].id), on, active: bankActive && on };
  });
  if (!result) return res.status(404).json({ error: "Card not found." });
  if ("error" in result) {
    const error = result.error === "reported_lost"
      ? "A replacement card must be activated before this card can be turned on."
      : "This card is locked by the bank. Contact support for assistance.";
    return res.status(409).json({ error });
  }
  return res.json({ ok: true, id: result.id, on: result.on, active: result.active });
});

app.get("/api/accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (staffSql) {
    const rows = await staffSql`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS type, a.masked_number AS number, a.account_number_ciphertext, a.account_number_iv, a.account_number_auth_tag, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} ORDER BY a.created_at, a.name`;
    if (rows.length) return res.json({ accounts: rows.map((row) => {
      const fullNumber = decryptAccountNumber({
        accountNumberCiphertext: String(row.account_number_ciphertext || ""),
        accountNumberIv: String(row.account_number_iv || ""),
        accountNumberAuthTag: String(row.account_number_auth_tag || ""),
      });
      return { id: String(row.id), name: String(row.name), kind: String(row.kind), type: String(row.type), number: String(row.number), ...(fullNumber ? { fullNumber } : {}), balance: (Number(row.balance_cents) + Number(row.adjustment_cents)) / 100, balanceLabel: String(row.kind) === "credit" ? "Current balance" : "Available", description: String(row.name), canSpend: Boolean(row.can_spend) && !Boolean(row.is_locked), isLocked: Boolean(row.is_locked) };
    }) });
  }
  // The in-memory demo catalog belongs only to its legacy demo customer. Never
  // expose those seeded accounts to newly registered or otherwise unprovisioned users.
  if (user.userId !== DEFAULT_USER_ID) return res.json({ accounts: [] });
  const ledger = getLedger(user.userId);
  res.json({ accounts: SEED_ACCOUNTS.map((account) => ({ ...account, available: availableBalance(account.id, ledger) })) });
});

app.get("/api/ledger", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (staffSql) {
    const accounts = await staffSql`SELECT id, dashboard_type FROM accounts WHERE user_id = ${user.userId}`;
    if (accounts.length) {
      const adjustmentsRows = await staffSql`SELECT a.id, a.dashboard_type, la.adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId}`;
      const transactionRows = await staffSql`SELECT t.id, t.account_id, a.dashboard_type, t.name, t.amount_cents, t.transaction_date, t.description, t.category, t.status, t.method, t.reference, t.metadata FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.user_id = ${user.userId} AND ((COALESCE(t.metadata->>'simulated', 'false') <> 'true' AND CONCAT_WS(' ', t.name, t.description, t.category, t.method, t.reference) NOT ILIKE '%simulated%' AND COALESCE(t.reference, '') NOT ILIKE 'sim-%') OR (t.metadata->>'simulated' = 'true' AND t.metadata->>'generator' = 'staff-history-v1' AND t.metadata->>'eventType' IN ('card_purchase', 'card_refund', 'checking_purchase', 'payroll', 'atm_withdrawal', 'cash_deposit', 'bill_payment', 'internal_transfer', 'card_payment', 'savings_interest', 'savings_incoming', 'savings_transfer_in', 'savings_withdrawal'))) ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 1000`;
      const adjustments: Record<string, number> = {};
      for (const row of adjustmentsRows) {
        adjustments[String(row.id)] = Number(row.adjustment_cents || 0) / 100;
      }
      const transactions = transactionRows.map((row) => ({ id: String(row.id), accountId: String(row.account_id), name: String(row.name), amount: Number(row.amount_cents) / 100, date: new Date(String(row.transaction_date)).toISOString().slice(0, 10), description: String(row.description || ""), category: String(row.category || "Other"), status: String(row.status) as "Posted" | "Pending" | "Cancelled", method: String(row.method || ""), reference: String(row.reference || ""), metadata: row.metadata as { simulated?: unknown; generator?: unknown; eventType?: unknown } | null }));
      return res.json({ ledger: { adjustments, transactions } });
    }
  }
  return res.json({ ledger: customerVisibleLedger(getLedger(user.userId)) });
});

app.get("/api/transactions", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const accountId = String(req.query.accountId || "");
  const ledger = getLedger(user.userId);
  const transactions = customerVisibleLedger(ledger).transactions.filter(
    (item) => !accountId || item.accountId === accountId,
  );
  res.json({ transactions });
});

app.get("/api/scheduled", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!user.databaseBacked || !staffSql) return res.json({ items: null });
  const items = await staffSql`SELECT id, kind, source_account_id AS "sourceId", destination_account_id AS "destinationId", amount_cents AS "amountCents", payee, memo, frequency, next_run_date - CASE WHEN frequency = 'Weekly' THEN interval '7 days' ELSE interval '1 month' END AS "startDate", reference FROM scheduled_operations WHERE user_id = ${user.userId} ORDER BY next_run_date, created_at`;
  return res.json({ items: items.map((item) => ({ id: String(item.id), kind: String(item.kind), sourceId: String(item.sourceId), destinationId: item.destinationId ? String(item.destinationId) : undefined, amount: Number(item.amountCents) / 100, payee: item.payee ? String(item.payee) : undefined, memo: item.memo ? String(item.memo) : undefined, frequency: String(item.frequency), startDate: new Date(String(item.startDate)).toISOString().slice(0, 10), reference: String(item.reference) })) });
});

app.delete("/api/scheduled/:id", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!user.databaseBacked || !staffSql) return res.status(404).json({ error: "Scheduled item not found." });
  const rows = await staffSql.begin(async (tx) => {
    const deleted = await tx`DELETE FROM scheduled_operations WHERE id = ${String(req.params.id)} AND user_id = ${user.userId} RETURNING id, reference`;
    if (deleted.length) await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${user.email}, 'customer', 'Recurring instruction cancelled', ${user.userId}, ${String(deleted[0].reference)})`;
    return deleted;
  });
  if (!rows.length) return res.status(404).json({ error: "Scheduled item not found." });
  return res.json({ ok: true });
});

app.post("/api/operations", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const operation = req.body as BankingOperation;
  const requestedFrequency = operation?.frequency ?? "One-time";
  if (requestedFrequency === "Weekly" || requestedFrequency === "Monthly") return res.status(501).json({ error: "Recurring transfers are temporarily unavailable; choose a one-time transfer." });
  if (user.databaseBacked && staffSql) {
    const kind = operation?.kind;
    const sourceId = typeof operation?.sourceId === "string" ? operation.sourceId : "";
    const destinationId = typeof operation?.destinationId === "string" ? operation.destinationId : "";
    const amount = Number(operation?.amount);
    const payee = typeof operation?.payee === "string" ? operation.payee.trim().slice(0, 120) : "";
    const memo = typeof operation?.memo === "string" ? operation.memo.trim().slice(0, 200) : "";
    const frequency = "One-time";
    if (!["transfer", "deposit", "pay"].includes(String(kind)) || !sourceId || !Number.isFinite(amount) || amount <= 0 || amount > 50000 || (kind === "transfer" && (!destinationId || sourceId === destinationId)) || (kind === "pay" && !payee)) return res.status(400).json({ error: "Enter a valid amount and choose valid source and destination accounts." });
    const cents = Math.round(amount * 100);
    const reference = typeof operation?.reference === "string" && /^[A-Za-z0-9._:-]{16,120}$/.test(operation.reference)
      ? operation.reference
      : `BRV-${randomUUID()}`;
    const fingerprint = operationFingerprint({ kind, sourceId, destinationId, cents, payee, memo, frequency: frequency as "One-time" | "Weekly" | "Monthly" });
    const requestTransactionId = operationTransactionId(user.userId, reference);
    const result = await staffSql.begin(async (tx) => {
      const ids = [...new Set([sourceId, destinationId].filter(Boolean))];
      const records = await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} AND a.id = ANY(${ids}::text[]) FOR UPDATE OF a`;
      const source = records.find((item) => String(item.id) === sourceId);
      const destination = destinationId ? records.find((item) => String(item.id) === destinationId) : null;
      if (!source || (destinationId && !destination)) return { error: "account_not_found" as const };
      const priorRequest = await tx`SELECT metadata FROM transactions WHERE id = ${requestTransactionId} AND user_id = ${user.userId} FOR UPDATE`;
      if (priorRequest.length) {
        const priorMetadata = priorRequest[0].metadata as { operationFingerprint?: unknown; operationRequest?: unknown } | null;
        if (priorMetadata?.operationRequest !== true || priorMetadata.operationFingerprint !== fingerprint) return { error: "idempotency_conflict" as const };
        const existingSchedule = await tx`SELECT id FROM scheduled_operations WHERE user_id = ${user.userId} AND reference = ${reference} LIMIT 1`;
        return { ok: true as const, scheduleId: existingSchedule.length ? String(existingSchedule[0].id) : undefined, alreadyApplied: true as const };
      }
      if (Boolean(source.is_locked) || (destination && Boolean(destination.is_locked))) return { error: "account_locked" as const };
      const isCreditAdvance = kind === "transfer" && String(source.account_kind) === "credit" && destination !== null;
      if (kind !== "deposit" && !Boolean(source.can_spend) && !isCreditAdvance) return { error: "source_not_spendable" as const };
      if (kind === "deposit" && String(source.account_kind) !== "deposit") return { error: "deposit_account_required" as const };
      if (kind === "transfer" && !destination) return { error: "destination_required" as const };
      if (kind === "transfer" && destination && String(destination.account_kind) !== "deposit" && !["credit", "loan"].includes(String(destination.account_kind))) return { error: "destination_invalid" as const };
      const controlRows = await tx`SELECT daily_limit_cents, transfer_fee_cents FROM product_controls WHERE product_id = ${String(source.dashboard_type)} LIMIT 1`;
      const controls = controlRows[0];
      const fee = kind === "transfer" && !isCreditAdvance ? Number(controls?.transfer_fee_cents || 0) : 0;
      const debitCents = kind === "deposit" || isCreditAdvance ? 0 : cents + fee;
      if (debitCents && String(source.account_kind) === "deposit") {
        const balanceCents = Number(source.balance_cents) + Number(source.adjustment_cents);
        if (balanceCents < debitCents) return { error: "insufficient_funds" as const };
        const dailyLimit = Number(controls?.daily_limit_cents || 0);
        if (dailyLimit > 0) {
          const spendRows = await tx`SELECT amount_cents, name, description, category, method, reference, metadata FROM transactions WHERE account_id = ${sourceId} AND transaction_date = CURRENT_DATE AND amount_cents < 0`;
          const spentCents = customerDailyDebitSpendCents(spendRows.map((row) => ({
            amountCents: Number(row.amount_cents),
            name: String(row.name || ""),
            description: String(row.description || ""),
            category: String(row.category || ""),
            method: String(row.method || ""),
            reference: String(row.reference || ""),
            metadata: row.metadata as { simulated?: unknown; generator?: unknown } | null,
          })));
          if (spentCents + debitCents > dailyLimit) return { error: "daily_limit" as const };
        }
      }
      const now = new Date().toISOString().slice(0, 10);
      const claimedRequest = await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${requestTransactionId}, ${user.userId}, ${sourceId}, 'Operation request marker', 0, ${now}, 'Internal idempotency marker', 'System', 'Pending', 'System', ${reference}, ${JSON.stringify({ operationRequest: true, operationFingerprint: fingerprint })}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`;
      if (!claimedRequest.length) {
        const previousRequest = await tx`SELECT metadata FROM transactions WHERE id = ${requestTransactionId} AND user_id = ${user.userId} FOR UPDATE`;
        const previousMetadata = previousRequest[0]?.metadata as { operationFingerprint?: unknown; operationRequest?: unknown } | null;
        if (previousMetadata?.operationRequest !== true || previousMetadata.operationFingerprint !== fingerprint) return { error: "idempotency_conflict" as const };
        const existingSchedule = await tx`SELECT id FROM scheduled_operations WHERE user_id = ${user.userId} AND reference = ${reference} LIMIT 1`;
        return { ok: true as const, scheduleId: existingSchedule.length ? String(existingSchedule[0].id) : undefined, alreadyApplied: true as const };
      }
      const suffix = frequency === "Monthly" ? " (MONTHLY)" : frequency === "Weekly" ? " (WEEKLY)" : "";
      const memoNote = memo ? ` · ${memo}` : "";
      const transactionId = requestTransactionId;
      const movements: Array<{ accountId: string; amountCents: number; name: string; description: string; category: string; method: string }> = [];
      const deltas = new Map<string, number>();
      const adjust = (id: string, amount: number) => deltas.set(id, (deltas.get(id) || 0) + amount);
      if (kind === "deposit") {
        adjust(sourceId, cents); movements.push({ accountId: sourceId, amountCents: cents, name: "MOBILE DEPOSIT", description: `MOBILE CHECK DEPOSIT${memoNote}`, category: "Deposit", method: "Mobile Check Deposit" });
      } else if (kind === "pay") {
        adjust(sourceId, -cents); movements.push({ accountId: sourceId, amountCents: -cents, name: payee.toUpperCase(), description: `BILL PAYMENT TO ${payee}${memoNote}`, category: "Bill Pay", method: "ACH Bill Pay" });
      } else if (destination && isCreditAdvance) {
        adjust(sourceId, cents); adjust(String(destination.id), cents);
        movements.push({ accountId: sourceId, amountCents: -cents, name: `ADVANCE TO ${String(destination.name).toUpperCase()}`, description: `CREDIT LINE ADVANCE${memoNote}`, category: "Credit Advance", method: "Internal Advance" });
        movements.push({ accountId: String(destination.id), amountCents: cents, name: `DRAW FROM ${String(source.name).toUpperCase()}`, description: `CREDIT LINE ADVANCE${memoNote}`, category: "Transfer", method: "Internal Transfer" });
      } else if (destination && ["credit", "loan"].includes(String(destination.account_kind))) {
        adjust(sourceId, -cents); adjust(String(destination.id), -cents);
        movements.push({ accountId: sourceId, amountCents: -cents, name: `PAYMENT TO ${String(destination.name).toUpperCase()}`, description: `INTERNAL PAYMENT${memoNote}`, category: "Loan Payment", method: "Internal Payment" });
        movements.push({ accountId: String(destination.id), amountCents: cents, name: `PAYMENT FROM ${String(source.name).toUpperCase()}`, description: `PAYMENT RECEIVED${memoNote}`, category: "Payment", method: "Internal Payment" });
      } else if (destination) {
        adjust(sourceId, -(cents + fee)); adjust(String(destination.id), cents);
        movements.push({ accountId: sourceId, amountCents: -cents, name: `TRANSFER TO ${String(destination.name).toUpperCase()}`, description: `INTERNAL TRANSFER${suffix}${memoNote}`, category: "Transfer", method: "Internal Transfer" });
        movements.push({ accountId: String(destination.id), amountCents: cents, name: `TRANSFER FROM ${String(source.name).toUpperCase()}`, description: `INTERNAL TRANSFER${suffix}${memoNote}`, category: "Transfer", method: "Internal Transfer" });
        if (fee) { adjust(sourceId, -fee); movements.push({ accountId: sourceId, amountCents: -fee, name: "TRANSFER FEE", description: "PRODUCT TRANSFER FEE", category: "Fee", method: "Account Fee" }); }
      }
      for (const [accountId, delta] of deltas) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
      for (let index = 0; index < movements.length; index++) {
        const item = movements[index];
        const transactionMetadata = JSON.stringify({ frequency, source: "customer_operation", operationRequest: true, operationFingerprint: fingerprint });
        if (index === 0) {
          await tx`UPDATE transactions SET account_id = ${item.accountId}, name = ${item.name}, amount_cents = ${item.amountCents}, transaction_date = ${now}, description = ${item.description}, category = ${item.category}, status = 'Posted', method = ${item.method}, reference = ${reference}, metadata = ${transactionMetadata}::jsonb WHERE id = ${transactionId} AND user_id = ${user.userId}`;
        } else {
          await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${`${transactionId}-${index}`}, ${user.userId}, ${item.accountId}, ${item.name}, ${item.amountCents}, ${now}, ${item.description}, ${item.category}, 'Posted', ${item.method}, ${reference}, ${transactionMetadata}::jsonb)`;
        }
      }
      let scheduleId: string | undefined;
      if ((frequency === "Weekly" || frequency === "Monthly") && (kind === "transfer" || kind === "pay")) {
        const savedSchedule = await tx`INSERT INTO scheduled_operations (id, user_id, kind, source_account_id, destination_account_id, amount_cents, payee, memo, frequency, next_run_date, reference) VALUES (${`sched-${randomUUID()}`}, ${user.userId}, ${kind}, ${sourceId}, ${destinationId || null}, ${cents}, ${payee || null}, ${memo || null}, ${frequency}, CURRENT_DATE + CASE WHEN ${frequency} = 'Weekly' THEN interval '7 days' ELSE interval '1 month' END, ${reference}) ON CONFLICT (user_id, reference) DO UPDATE SET source_account_id = EXCLUDED.source_account_id, destination_account_id = EXCLUDED.destination_account_id, amount_cents = EXCLUDED.amount_cents, payee = EXCLUDED.payee, memo = EXCLUDED.memo, frequency = EXCLUDED.frequency, next_run_date = EXCLUDED.next_run_date, updated_at = now() RETURNING id`;
        scheduleId = String(savedSchedule[0].id);
      }
      return { ok: true as const, scheduleId };
    });
    if ("error" in result) {
      const messages: Record<string, string> = { account_not_found: "Choose accounts belonging to your profile.", account_locked: "A selected account is locked. Contact your account team.", source_not_spendable: "The source account cannot be used for this operation.", deposit_account_required: "Mobile deposits require a deposit account.", destination_required: "Choose a destination account.", destination_invalid: "Choose a valid destination account.", insufficient_funds: "Insufficient funds in the source account.", daily_limit: "This operation exceeds the product daily limit.", idempotency_conflict: "This transaction reference was already used for different operation details. Start a new operation." };
      const errorKey = String(result.error || "unknown");
      return res.status(errorKey === "account_locked" ? 403 : 400).json({ error: messages[errorKey] || "This operation could not be completed." });
    }
    const [adjustmentRows, transactionRows] = await Promise.all([
      staffSql`SELECT a.id, la.adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId}`,
      staffSql`SELECT t.id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.category, t.status, t.method, t.reference, t.metadata FROM transactions t WHERE t.user_id = ${user.userId} AND ((COALESCE(t.metadata->>'simulated', 'false') <> 'true' AND CONCAT_WS(' ', t.name, t.description, t.category, t.method, t.reference) NOT ILIKE '%simulated%' AND COALESCE(t.reference, '') NOT ILIKE 'sim-%') OR (t.metadata->>'simulated' = 'true' AND t.metadata->>'generator' = 'staff-history-v1' AND t.metadata->>'eventType' IN ('card_purchase', 'card_refund', 'checking_purchase', 'payroll', 'atm_withdrawal', 'cash_deposit', 'bill_payment', 'internal_transfer', 'card_payment', 'savings_interest', 'savings_incoming', 'savings_transfer_in', 'savings_withdrawal'))) ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 1000`,
    ]);
    const adjustments: Record<string, number> = {}; for (const row of adjustmentRows) adjustments[String(row.id)] = Number(row.adjustment_cents || 0) / 100;
    const transactions = transactionRows.map((row) => ({ id: String(row.id), accountId: String(row.account_id), name: String(row.name), amount: Number(row.amount_cents) / 100, date: new Date(String(row.transaction_date)).toISOString().slice(0, 10), description: String(row.description || ""), category: String(row.category || "Other"), status: String(row.status) as "Posted" | "Pending" | "Cancelled", method: String(row.method || ""), reference: String(row.reference || ""), metadata: row.metadata as { simulated?: unknown; generator?: unknown; eventType?: unknown } | null }));
    return res.json({ ok: true, ledger: { adjustments, transactions }, scheduleId: result.scheduleId, alreadyApplied: "alreadyApplied" in result ? result.alreadyApplied : false });
  }
  const error = validateOperation(operation);
  if (error) return res.status(400).json({ error });
  const source = ACCOUNT_BY_ID[operation.sourceId];
  if (operation.kind !== "deposit" && source.kind === "deposit") {
    const ledger = getLedger(user.userId);
    if (availableBalance(operation.sourceId, ledger) < operation.amount) {
      return res.status(400).json({ error: "Insufficient funds in the source account." });
    }
  }
  const next = applyOperation(getLedger(user.userId), {
    ...operation,
    reference: String(operation.reference || `BRV-${Date.now()}`),
  });
  setLedger(user.userId, next);
  res.json({ ok: true, ledger: customerVisibleLedger(next) });
});

app.post("/api/ledger/reset", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  // This development-only fixture reset must never be callable against production
  // sessions or database-backed customer accounts.
  if (process.env.NODE_ENV === "production" || user.databaseBacked) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true, ledger: customerVisibleLedger(resetLedger(user.userId)) });
});

app.post("/api/staff/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || !password) {
    return res.status(400).json({ error: "Enter your staff email and password." });
  }
  if (!staffSql) {
    return res.status(503).json({ error: "Staff authentication is unavailable." });
  }
  const rows = await staffSql`
    SELECT id, name, email, role, active, password_hash, password_salt
    FROM staff_members
    WHERE lower(email) = ${email}
       OR lower(split_part(email, '@', 1)) = ${email}
    LIMIT 1
  `;
  const staff = rows[0];
  if (!staff || !staff.active || !staff.password_hash || !staff.password_salt) {
    return res.status(401).json({ error: "Those staff credentials do not match." });
  }
  const actual = Buffer.from(scryptSync(password, String(staff.password_salt), 64).toString("hex"), "hex");
  const expected = Buffer.from(String(staff.password_hash), "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return res.status(401).json({ error: "Those staff credentials do not match." });
  }
  const role = String(staff.role) as StaffRole;
  if (!STAFF_ROLES.includes(role)) {
    return res.status(403).json({ error: "This staff role cannot sign in." });
  }
  const token = randomBytes(32).toString("hex");
  await staffSql`DELETE FROM staff_sessions WHERE expires_at <= now()`;
  await staffSql.begin(async (tx) => {
    await tx`INSERT INTO staff_sessions (token_hash, staff_id, expires_at) VALUES (${staffTokenHash(token)}, ${String(staff.id)}, ${new Date(Date.now() + SESSION_MS)})`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${role}, 'Staff sign in', ${String(staff.id)}, 'Authenticated staff session created')`;
  });
  res.cookie(STAFF_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MS,
  });
  return res.json({ ok: true, role, name: staff.name, email: staff.email });
});

app.post("/api/auth/password", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!verifyPassword(user, currentPassword)) {
    return res.status(401).json({ error: "Your current password is incorrect." });
  }
  if (user.databaseBacked && staffSql) {
    if (newPassword.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(newPassword, salt, 64).toString("hex");
    await staffSql.begin(async (tx) => {
      await tx`UPDATE users SET password_hash = ${hash}, password_salt = ${salt}, updated_at = now() WHERE user_id = ${user.userId}`;
      await tx`DELETE FROM sessions WHERE user_id = ${user.userId} AND token <> ${staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""))}`;
    });
    return res.json({ ok: true });
  }
  const result = setUserPassword(user.userId, newPassword);
  if ("error" in result) return res.status(400).json({ error: result.error });
  return res.json({ ok: true });
});

app.post("/api/staff/password", async (req, res) => {
  if (!staffSql) {
    return res.status(503).json({ error: "Staff authentication is unavailable." });
  }
  const signedInStaff = await currentStaff(req);
  if (!signedInStaff) return res.status(401).json({ error: "Sign in to change your password." });
  const email = String(signedInStaff.email).toLowerCase();
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (newPassword.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  const rows = await staffSql`
    SELECT id, password_hash, password_salt, active
    FROM staff_members
    WHERE lower(email) = ${email}
    LIMIT 1
  `;
  const staff = rows[0];
  if (!staff || !staff.active || !staff.password_hash || !staff.password_salt) {
    return res.status(401).json({ error: "Sign in to change your password." });
  }
  const actual = Buffer.from(scryptSync(currentPassword, String(staff.password_salt), 64).toString("hex"), "hex");
  const expected = Buffer.from(String(staff.password_hash), "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return res.status(401).json({ error: "Your current password is incorrect." });
  }
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(newPassword, salt, 64).toString("hex");
  await staffSql.begin(async (tx) => {
    await tx`UPDATE staff_members SET password_hash = ${hash}, password_salt = ${salt} WHERE id = ${staff.id}`;
    await tx`DELETE FROM staff_sessions WHERE staff_id = ${String(staff.id)} AND token_hash <> ${staffTokenHash(String(req.cookies?.[STAFF_COOKIE] || ""))}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${email}, ${String(signedInStaff.role)}, 'Staff password changed', ${String(staff.id)}, 'Other staff sessions revoked')`;
  });
  return res.json({ ok: true });
});

export { app };
