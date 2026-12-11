import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import postgres from "postgres";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { ACCOUNT_BY_ID, SEED_ACCOUNTS } from "./accounts.js";
import { applyOperation, availableBalance, validateOperation, type BankingOperation } from "./ledger.js";
import {
  SESSION_COOKIE,
  SESSION_MS,
  DEFAULT_USER_ID,
  STAFF_COOKIE,
  STAFF_EMAIL_COOKIE,
  createSession,
  createUser,
  destroySession,
  findUserByLogin,
  getLedger,
  isValidPin,
  publicUser,
  resetLedger,
  sessionFromToken,
  setLedger,
  setSessionPinVerified,
  setUserPassword,
  userFromToken,
  userHasPin,
  verifyPassword,
  verifyPin,
  type BankUser,
  type StaffRole,
} from "./store.js";

const app = express();
const staffSql = process.env.DATABASE_URL
  ? postgres(process.env.DATABASE_URL, { ssl: "require", max: 5, prepare: false })
  : null;

function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

app.disable("x-powered-by");
app.use(
  cors({
    origin: [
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
        u.first_name, u.last_name, u.member_since, u.is_restricted, s.pin_verified
      FROM sessions s JOIN users u ON u.user_id = s.user_id
      WHERE s.token = ${staffTokenHash(token)} AND s.expires_at > now() LIMIT 1`;
    const record = rows[0];
    if (!record || record.is_restricted) return null;
    return { id: String(record.id), userId: String(record.user_id), email: String(record.email), passwordHash: String(record.password_hash), salt: String(record.password_salt), pinHash: record.pin_hash ? String(record.pin_hash) : undefined, pinSalt: record.pin_salt ? String(record.pin_salt) : undefined, first: String(record.first_name), last: String(record.last_name), memberSince: String(record.member_since), sessionPinVerified: Boolean(record.pin_verified), databaseBacked: true };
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
  if (!["super_admin", "limited_admin"].includes(String(staff.role))) {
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
  return { signedIn: true, pinVerified: user.sessionPinVerified, user: publicUser(user) };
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
    const rows = await staffSql`SELECT id, user_id, email, password_hash, password_salt, pin_hash, pin_salt, first_name, last_name, member_since, is_restricted FROM users WHERE lower(user_id) = ${userId.toLowerCase()} OR lower(email) = ${userId.toLowerCase()} LIMIT 1`;
    const record = rows[0];
    if (record) {
      const actual = Buffer.from(scryptSync(password, String(record.password_salt), 64).toString("hex"), "hex");
      const expected = Buffer.from(String(record.password_hash), "hex");
      if (record.is_restricted || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.status(401).json({ error: "Those credentials do not match." });
      const dbUser: BankUser = { id: String(record.id), userId: String(record.user_id), email: String(record.email), passwordHash: String(record.password_hash), salt: String(record.password_salt), first: String(record.first_name), last: String(record.last_name), memberSince: String(record.member_since), pinHash: record.pin_hash ? String(record.pin_hash) : undefined, pinSalt: record.pin_salt ? String(record.pin_salt) : undefined };
      const token = randomBytes(32).toString("hex");
      await staffSql`DELETE FROM sessions WHERE user_id = ${dbUser.userId} AND expires_at <= now()`;
      await staffSql`INSERT INTO sessions (token, user_id, expires_at, pin_verified) VALUES (${staffTokenHash(token)}, ${dbUser.userId}, ${new Date(Date.now() + SESSION_MS)}, false)`;
      setSessionCookie(res, token);
      return res.json({ ok: true, pinVerified: false, user: publicUser(dbUser) });
    }
    return res.status(401).json({ error: "Those credentials do not match." });
  }
  const user = findUserByLogin(userId);
  if (!user || !verifyPassword(user, password)) return res.status(401).json({ error: "Those credentials do not match." });
  const session = createSession(user.userId);
  setSessionCookie(res, session.token);
  return res.json({ ok: true, pinVerified: false, user: publicUser(user) });
});

app.post("/api/auth/signup", async (req, res) => {
  const first = String(req.body?.first || "").trim();
  const last = String(req.body?.last || "").trim();
  const email = String(req.body?.email || "").trim();
  const password = String(req.body?.password || "");
  if (!first || !last) return res.status(400).json({ error: "Enter your first and last name." });
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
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
        await tx`INSERT INTO users (id, user_id, email, password_hash, password_salt, first_name, last_name, member_since) VALUES (${id}, ${userId}, ${normalizedEmail}, ${passwordHash}, ${salt}, ${first}, ${last}, ${String(new Date().getFullYear())})`;
        const accountId = `acct-${randomUUID()}`;
        const accountNumber = String((await tx`SELECT lpad(nextval('bravera_account_number_seq')::text, 12, '0') AS number`)[0].number);
        const maskedNumber = accountNumber.slice(-4);
        await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number, routing_number, balance_cents, can_spend) VALUES (${accountId}, ${userId}, 'Checking', 'deposit', 'checking', ${maskedNumber}, ${accountNumber}, '091310615', 0, true)`;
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
  const created = createUser({ userId, password, first, last, email });
  if ("error" in created) return res.status(409).json({ error: created.error });
  const session = createSession(created.user.userId);
  setSessionCookie(res, session.token);
  return res.json({
    ok: true,
    pinVerified: false,
    user: publicUser(created.user),
  });
});

app.get("/api/transfers/recipients", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Internal transfers require the connected account service." });
  const identifier = String(req.query.identifier || "").trim().toLowerCase();
  if (identifier.length < 3 || identifier.length > 254) return res.status(400).json({ error: "Enter an email, phone number, or Zelle-style handle." });
  const phone = identifier.replace(/[\\s().-]/g, "");
  const rows = await staffSql`SELECT u.user_id, u.first_name, u.last_name FROM users u WHERE u.user_id <> ${user.userId} AND (lower(u.email) = ${identifier} OR lower(u.user_id) = ${identifier} OR u.phone_e164 = ${phone}) LIMIT 2`;
  if (rows.length !== 1) return res.status(404).json({ error: "No unique customer account matched that identifier." });
  return res.json({ recipient: { userId: String(rows[0].user_id), first: String(rows[0].first_name), lastInitial: String(rows[0].last_name).slice(0, 1) } });
});

app.post("/api/transfers", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Internal transfers require the connected account service." });
  const recipientId = String(req.body?.recipientId || "").trim();
  const amount = Number(req.body?.amount);
  if (!recipientId || recipientId === user.userId || !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) return res.status(400).json({ error: "Enter a valid recipient and amount." });
  const outcome = await staffSql.begin(async (tx) => {
    const accounts = await tx`SELECT a.id, a.user_id, a.balance_cents, COALESCE(l.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments l ON l.account_id = a.id WHERE a.user_id IN (${user.userId}, ${recipientId}) AND a.dashboard_type = 'checking' AND a.account_kind = 'deposit' ORDER BY a.user_id FOR UPDATE OF a`;
    const sender = accounts.find((account: any) => String(account.user_id) === user.userId);
    const recipient = accounts.find((account: any) => String(account.user_id) === recipientId);
    if (!sender || !recipient) return "missing" as const;
    const amountCents = Math.round(amount * 100);
    if (!Number.isSafeInteger(amountCents)) return "missing" as const;
    if (Number(sender.balance_cents) + Number(sender.adjustment_cents) < amountCents) return "funds" as const;
    const ref = `internal-${randomUUID()}`;
    const senderId = randomUUID(), recipientTxnId = randomUUID();
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(sender.id)}, ${-amountCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${-amountCents}, updated_at = now()`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(recipient.id)}, ${amountCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${amountCents}, updated_at = now()`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference) VALUES (${senderId}, ${user.userId}, ${sender.id}, 'Internal transfer', ${-amountCents}, CURRENT_DATE, 'Internal app transfer — not sent to a bank or external payment network.', 'Transfer', 'Posted', 'Internal transfer', ${ref})`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference) VALUES (${recipientTxnId}, ${recipientId}, ${recipient.id}, 'Internal transfer received', ${amountCents}, CURRENT_DATE, 'Internal app transfer — not received from a bank or external payment network.', 'Transfer', 'Posted', 'Internal transfer', ${ref})`;
    return "ok" as const;
  });
  if (outcome === "missing") return res.status(404).json({ error: "A customer account could not be found." });
  if (outcome === "funds") return res.status(400).json({ error: "Insufficient available balance." });
  return res.json({ ok: true, message: "Internal transfer completed in this app only. No external payment network was used." });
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can issue a dispute refund." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const id = String(req.params.id || "");
  const result = await staffSql.begin(async (tx) => {
    const rows = await tx`SELECT d.user_id, d.transaction_id, d.refund_transaction_id, t.account_id, t.amount_cents, t.name FROM transaction_disputes d JOIN transactions t ON t.id = d.transaction_id WHERE d.id = ${id} FOR UPDATE OF d, t`;
    if (!rows.length) return { error: "missing" as const };
    const item = rows[0];
    if (item.refund_transaction_id) return { error: "already_refunded" as const };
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
    const messages: Record<string, string> = { missing: "Dispute not found.", already_refunded: "This dispute has already been refunded.", not_debit: "Only a debit transaction can be refunded through this workflow." };
    const errorKey = String(result.error || "unknown");
    return res.status(errorKey === "missing" ? 404 : 409).json({ error: messages[errorKey] || "Refund could not be issued." });
  }
  return res.json({ ok: true, ...result });
});

app.get("/api/customer/disputes", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.json({ disputes: [] });
  const disputes = await staffSql`SELECT d.id, d.transaction_id AS "transactionId", t.name AS "transactionName", t.amount_cents AS "amountCents", t.transaction_date AS "transactionDate", d.reason, d.details, d.status, d.resolution, d.refund_transaction_id AS "refundTransactionId", d.refunded_at AS "refundedAt", d.created_at AS "createdAt" FROM transaction_disputes d JOIN transactions t ON t.id = d.transaction_id WHERE d.user_id = ${user.userId} ORDER BY d.created_at DESC LIMIT 200`;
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
    const transaction = await tx`SELECT id FROM transactions WHERE id = ${transactionId} AND user_id = ${user.userId} LIMIT 1`;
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can correct or remove ledger transactions." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const id = String(req.params.id || "").trim();
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const amountCents = Number(req.body?.amountCents);
  const date = String(req.body?.date || "");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const today = new Date().toISOString().slice(0, 10);
  if (!id || !name || name.length > 120 || description.length > 500 || !Number.isSafeInteger(amountCents) || Math.abs(amountCents) > 100000000 || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > today)
    return res.status(400).json({ error: "Provide a valid name, signed amount, description, and non-future date." });
  const result = await staffSql.begin(async (tx) => {
    const rows = await tx`SELECT id, user_id, account_id, name, amount_cents, transaction_date, description FROM transactions WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) return null;
    const previous = rows[0];
    const delta = amountCents - Number(previous.amount_cents);
    await tx`UPDATE transactions SET name = ${name}, amount_cents = ${amountCents}, transaction_date = ${date}, description = ${description} WHERE id = ${id}`;
    if (delta !== 0) await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(previous.account_id)}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Ledger transaction corrected', ${String(previous.user_id)}, ${JSON.stringify({ transactionId: id, oldAmountCents: Number(previous.amount_cents), newAmountCents: amountCents, before: String(previous.name), after: name })})`;
    return true;
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  return res.json({ ok: true });
});

app.delete("/api/staff/transactions/:id", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can correct or remove ledger transactions." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const id = String(req.params.id || "").trim();
  const result = await staffSql.begin(async (tx) => {
    const rows = await tx`SELECT id, user_id, account_id, name, amount_cents FROM transactions WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) return null;
    const item = rows[0];
    const reversal = -Number(item.amount_cents);
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${String(item.account_id)}, ${reversal}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${reversal}, updated_at = now()`;
    await tx`DELETE FROM transactions WHERE id = ${id}`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Ledger transaction removed', ${String(item.user_id)}, ${JSON.stringify({ transactionId: id, name: String(item.name), reversedAmountCents: Number(item.amount_cents) })})`;
    return true;
  });
  if (!result) return res.status(404).json({ error: "Transaction not found." });
  return res.json({ ok: true });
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
    const accountNumber = String((await tx`SELECT lpad(nextval('bravera_account_number_seq')::text, 12, '0') AS number`)[0].number);
    const maskedNumber = accountNumber.slice(-4);
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number, routing_number, balance_cents, can_spend) VALUES (${newAccountId}, ${userId}, 'Checking', 'deposit', 'checking', ${maskedNumber}, ${accountNumber}, '091310615', 0, true)`;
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
  if (action === "delete" && staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can permanently delete customers." });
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
  if (String(rows[0].created_by_staff_id || "") !== String(staff.id)) { res.status(403).json({ error: "Admins can manage funding, transactions, and chat only for customers they created." }); return false; }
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can reset customer passwords." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: "The new password must be 8 to 128 characters." });
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  const changed = await staffSql.begin(async (tx) => {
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can edit customer profiles." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const first = typeof req.body?.first === "string" ? req.body.first.trim() : "";
  const last = typeof req.body?.last === "string" ? req.body.last.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!first || first.length > 80 || !last || last.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return res.status(400).json({ error: "Enter a valid customer name and email address." });
  const result = await staffSql.begin(async (tx) => {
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
  const products: Record<string, { kind: string; dashboardType: string; canSpend: boolean }> = {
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
  const product = products[productType];
  if (!name || name.length > 80 || !product) return res.status(400).json({ error: "Enter an account name and valid account product." });
  const id = `acct-${randomUUID()}`;
  const openedAccount = await staffSql!.begin(async (tx) => {
    const accountNumber = String((await tx`SELECT lpad(nextval('bravera_account_number_seq')::text, 12, '0') AS number`)[0].number);
    const maskedNumber = accountNumber.slice(-4);
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, account_number, routing_number, balance_cents, can_spend) VALUES (${id}, ${userId}, ${name}, ${product.kind}, ${product.dashboardType}, ${maskedNumber}, ${accountNumber}, '091310615', 0, ${product.canSpend})`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${id}, 0)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer account opened', ${userId}, ${'Account: ' + name + '; product: ' + productType})`;
    return { accountNumber, maskedNumber };
  });
  return res.status(201).json({ id, name, kind: product.kind, dashboardType: product.dashboardType, maskedNumber: openedAccount.maskedNumber, accountNumber: openedAccount.accountNumber, routingNumber: '091310615', balanceCents: 0 });
});

app.get("/api/staff/users/:userId/accounts", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const accounts = await staffSql!`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS "dashboardType", a.masked_number AS "maskedNumber", a.account_number AS "accountNumber", a.routing_number AS "routingNumber", a.balance_cents + COALESCE(la.adjustment_cents, 0) AS "balanceCents", a.is_locked AS "isLocked" FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${userId} ORDER BY a.created_at, a.name`;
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
  const from = String(req.query.from || dateOnly(account.opened_date)).trim();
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can permanently delete customer accounts." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const accountId = String(req.params.accountId || "").trim();
  const result = await staffSql.begin(async (tx) => {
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
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (staff.role !== "super_admin") return res.status(403).json({ error: "Only a Full Administrator can edit account details or set balances." });
  if (!staffSql) return res.status(503).json({ error: "The database is unavailable." });
  const userId = String(req.params.userId || "").trim().toLowerCase();
  const accountId = String(req.params.accountId || "").trim();
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const targetBalanceCents = Number(req.body?.balanceCents);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!name || name.length > 80 || !Number.isSafeInteger(targetBalanceCents) || Math.abs(targetBalanceCents) > 100000000 || reason.length < 3 || reason.length > 300)
    return res.status(400).json({ error: "Enter an account name, valid target balance, and adjustment reason." });
  const result = await staffSql.begin(async (tx) => {
    const accounts = await tx`SELECT a.id, a.balance_cents, a.name, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId} AND a.user_id = ${userId} FOR UPDATE OF a`;
    if (!accounts.length) return null;
    const account = accounts[0];
    const currentBalance = Number(account.balance_cents) + Number(account.adjustment_cents);
    const delta = targetBalanceCents - currentBalance;
    await tx`UPDATE accounts SET name = ${name}, updated_at = now() WHERE id = ${accountId}`;
    if (delta !== 0) {
      await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
      const transactionId = `txn-${randomUUID()}`;
      await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${transactionId}, ${userId}, ${accountId}, 'ACCOUNT BALANCE ADJUSTMENT', ${delta}, CURRENT_DATE, ${reason}, 'Admin adjustment', 'Posted', 'Staff Adjustment', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), reason })}::jsonb)`;
    }
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Account details updated', ${userId}, ${JSON.stringify({ accountId, previousName: String(account.name), name, previousBalanceCents: currentBalance, balanceCents: targetBalanceCents, reason })})`;
    return { balanceCents: targetBalanceCents };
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

app.post("/api/staff/users/:userId/fund", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const amount = Number(req.body?.amount);
  const cents = Math.round(amount * 100);
  // Accept any positive amount representable exactly in cents and supported by the bigint ledger.
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(cents)) return res.status(400).json({ error: "Enter a positive amount representable exactly in cents." });
  const requestedAccountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
  const result = await staffSql!.begin(async (tx) => {
    const accounts = requestedAccountId
      ? await tx`SELECT id FROM accounts WHERE id = ${requestedAccountId} AND user_id = ${userId} AND account_kind = 'deposit' FOR UPDATE`
      : await tx`SELECT id FROM accounts WHERE user_id = ${userId} AND account_kind = 'deposit' AND dashboard_type = 'checking' ORDER BY created_at LIMIT 1 FOR UPDATE`;
    if (!accounts.length) return null;
    const accountId = String(accounts[0].id);
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${cents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${cents}, updated_at = now()`;
    const transactionId = `txn-${randomUUID()}`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${transactionId}, ${userId}, ${accountId}, 'STAFF FUNDING', ${cents}, CURRENT_DATE, 'Demo funds added by authorized staff', 'Deposit', 'Posted', 'Staff Funding', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id) })}::jsonb)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer funded', ${userId}, ${'Amount cents: ' + cents})`;
    return { accountId, transactionId };
  });
  if (!result) return res.status(404).json({ error: "Customer has no deposit account." });
  return res.status(201).json({ ok: true, ...result });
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
  const category = typeof req.body?.category === "string" ? req.body.category.trim() : "Staff adjustment";
  const date = req.body?.date === undefined ? new Date().toISOString().slice(0, 10) : String(req.body.date);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const validCalendarDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
  const today = new Date().toISOString().slice(0, 10);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || !["credit", "debit"].includes(direction) || !name || name.length > 120 || description.length > 500 || !category || category.length > 80 || !validCalendarDate || date > today) return res.status(400).json({ error: "Enter a valid transaction date (not in the future), name, direction, and amount." });
  const cents = Math.round(amount * 100) * (direction === "debit" ? -1 : 1);
  const requestedAccountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
  const result = await staffSql!.begin(async (tx) => {
    const accounts = requestedAccountId
      ? await tx`SELECT id, created_at::date AS opened_date FROM accounts WHERE id = ${requestedAccountId} AND user_id = ${userId} AND account_kind = 'deposit' FOR UPDATE`
      : await tx`SELECT id, created_at::date AS opened_date FROM accounts WHERE user_id = ${userId} AND account_kind = 'deposit' AND dashboard_type = 'checking' ORDER BY created_at LIMIT 1 FOR UPDATE`;
    if (!accounts.length) return { error: "no_account" as const };
    const accountId = String(accounts[0].id);
    const openedDate = dateOnly(accounts[0].opened_date);
    if (date < openedDate) return { error: "before_open_date" as const };
    if (cents < 0) {
      const current = await tx`SELECT COALESCE(la.adjustment_cents, 0) AS adjustment, a.balance_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId}`;
      if (Number(current[0].balance_cents) + Number(current[0].adjustment) < Math.abs(cents)) return { error: "insufficient_funds" as const };
    }
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${cents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${cents}, updated_at = now()`;
    const id = `txn-${randomUUID()}`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${id}, ${userId}, ${accountId}, ${name}, ${cents}, ${date}, ${description || 'Staff-injected historical demo transaction'}, ${category}, 'Posted', 'Staff Entry', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), direction })}::jsonb)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer transaction added', ${userId}, ${'Amount cents: ' + cents + '; date: ' + date})`;
    return { id };
  });
  if ("error" in result) {
    if (result.error === "no_account") return res.status(404).json({ error: "Customer has no deposit account." });
    if (result.error === "before_open_date") return res.status(400).json({ error: "Transaction date cannot be before the account opening date." });
    if (result.error === "insufficient_funds") return res.status(400).json({ error: "This debit would make the account balance negative." });
  }
  return res.status(201).json({ ok: true, id: result.id });
});

app.post("/api/staff/users/:userId/transactions/generate", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  if (req.body?.cadence) {
    const cadence = String(req.body.cadence);
    const perPeriod = Number(req.body.perPeriod);
    const startDate = String(req.body.startDate || "");
    const endDate = String(req.body.endDate || "");
    const requestedAccountId = typeof req.body.accountId === "string" && req.body.accountId.trim() ? req.body.accountId.trim() : "all";
    const randomize = req.body.randomize !== false;
    const validDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    const today = new Date().toISOString().slice(0, 10);
    if (!["daily", "weekly", "monthly", "yearly"].includes(cadence) || !Number.isInteger(perPeriod) || perPeriod < 1 || perPeriod > 5 || !validDate(startDate) || !validDate(endDate) || startDate > endDate || endDate > today) {
      return res.status(400).json({ error: "Choose valid dates, a supported cadence, and 1–5 events per period. The end date cannot be in the future." });
    }
    const maxEvents = 250000;
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T23:59:59.999Z`);
    const periods: Array<{ from: Date; to: Date }> = [];
    const anchored = (day: number, year: number, month: number) => new Date(Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())));
    if (cadence === "daily" || cadence === "weekly") {
      const step = cadence === "daily" ? 1 : 7;
      for (let cursor = new Date(start); cursor <= end; ) {
        const next = new Date(cursor); next.setUTCDate(next.getUTCDate() + step);
        periods.push({ from: new Date(cursor), to: new Date(Math.min(next.getTime() - 1, end.getTime())) });
        if (periods.length * perPeriod > maxEvents) return res.status(400).json({ error: "That date range would create too many activity entries. Choose a slower cadence or shorter range." });
        cursor = next;
      }
    } else {
      const anchorDay = start.getUTCDate();
      let year = start.getUTCFullYear(), month = start.getUTCMonth();
      while (true) {
        const from = anchored(anchorDay, year, month);
        if (from > end) break;
        const nextMonth = cadence === "yearly" ? month : month + 1;
        const next = anchored(anchorDay, year + (cadence === "yearly" ? 1 : 0) + Math.floor(nextMonth / 12), nextMonth % 12);
        periods.push({ from, to: new Date(Math.min(next.getTime() - 1, end.getTime())) });
        if (periods.length * perPeriod > maxEvents) return res.status(400).json({ error: "That date range would create too many activity entries. Choose a slower cadence or shorter range." });
        year = next.getUTCFullYear(); month = next.getUTCMonth();
      }
    }
    const generated = await staffSql!.begin(async (tx) => {
      const accounts = requestedAccountId === "all"
        ? await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents, a.created_at::date AS opened_date FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${userId} AND a.account_kind IN ('deposit', 'credit', 'loan') ORDER BY a.created_at FOR UPDATE OF a`
        : await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment_cents, a.created_at::date AS opened_date FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${userId} AND a.id = ${requestedAccountId} AND a.account_kind IN ('deposit', 'credit', 'loan') FOR UPDATE OF a`;
      if (!accounts.length) return { error: "no_account" as const };
      const eligiblePeriods = accounts.reduce((sum: number, account: any) => {
        const accountStart = dateOnly(account.opened_date);
        return sum + periods.filter((period) => period.to.toISOString().slice(0, 10) >= accountStart).length;
      }, 0);
      const expected = eligiblePeriods * perPeriod;
      if (expected > maxEvents) return { error: "too_many" as const };
      const templates: Record<string, Array<{ direction: "credit" | "debit"; category: string; name: string; description: string }>> = {
        deposit: [
          { direction: "credit", category: "Payroll", name: "PAYROLL DEPOSIT", description: "Employer direct deposit" },
          { direction: "credit", category: "Cash deposit", name: "BRANCH DEPOSIT", description: "Cash deposit at branch" },
          { direction: "credit", category: "Refund", name: "MERCHANT REFUND", description: "Returned purchase credited" },
          { direction: "credit", category: "Interest", name: "INTEREST PAYMENT", description: "Account interest credit" },
          { direction: "debit", category: "Card purchase", name: "CARD PURCHASE", description: "Everyday card purchase" },
          { direction: "debit", category: "Bill payment", name: "UTILITY PAYMENT", description: "Household bill payment" },
          { direction: "debit", category: "ATM withdrawal", name: "ATM WITHDRAWAL", description: "Cash withdrawal" },
          { direction: "debit", category: "Transfer", name: "ONLINE TRANSFER", description: "Outgoing account transfer" },
        ],
        credit: [
          { direction: "credit", category: "Card purchase", name: "CARD PURCHASE", description: "Card purchase" },
          { direction: "credit", category: "Interest", name: "INTEREST CHARGE", description: "Interest charge" },
          { direction: "debit", category: "Payment", name: "PAYMENT RECEIVED", description: "Payment received" },
          { direction: "debit", category: "Refund", name: "MERCHANT CREDIT", description: "Merchant credit" },
        ],
        loan: [
          { direction: "credit", category: "Interest", name: "INTEREST CHARGE", description: "Loan interest charge" },
          { direction: "debit", category: "Loan payment", name: "PAYMENT RECEIVED", description: "Loan payment received" },
        ],
      };
      const inserts: Array<{ id: string; accountId: string; name: string; amountCents: number; date: string; description: string; category: string; method: string; reference: string; metadata: string }> = [];
      const deltas = new Map<string, number>();
      for (const account of accounts) {
        const accountId = String(account.id);
        const accountType = String(account.account_kind);
        const openingDate = dateOnly(account.opened_date);
        const accountPeriods = periods.filter((period) => period.to.toISOString().slice(0, 10) >= openingDate);
        let running = Number(account.balance_cents) + Number(account.adjustment_cents);
        let net = 0;
        const choices = templates[accountType] || templates.deposit;
        for (let periodIndex = 0; periodIndex < accountPeriods.length; periodIndex++) {
          const period = accountPeriods[periodIndex];
          const fromMs = Math.max(period.from.getTime(), new Date(`${openingDate}T00:00:00.000Z`).getTime());
          for (let eventIndex = 0; eventIndex < perPeriod; eventIndex++) {
            let choice = randomize ? choices[Math.floor(Math.random() * choices.length)] : choices[(periodIndex * perPeriod + eventIndex) % choices.length];
            if (choice.direction === "debit" && running <= 0) choice = choices.find((item) => item.direction === "credit") || choice;
            const maxAmount = choice.direction === "debit" ? Math.max(0, Math.min(accountType === "deposit" ? 750 : 2500, running / 100)) : accountType === "deposit" ? 1250 : 350;
            const amountCentsAbs = Math.max(1, Math.round((randomize ? 2 + Math.random() * Math.max(1, maxAmount - 2) : Math.min(50, maxAmount)) * 100));
            const signed = choice.direction === "debit" ? -Math.min(amountCentsAbs, Math.max(0, running)) : amountCentsAbs;
            const duration = Math.max(0, period.to.getTime() - fromMs);
            const when = randomize ? fromMs + Math.floor(Math.random() * (duration + 1)) : fromMs + Math.floor(duration * (eventIndex + 1) / (perPeriod + 1));
            const date = new Date(when).toISOString().slice(0, 10);
            const id = `txn-${randomUUID()}`;
            inserts.push({ id, accountId, name: choice.name, amountCents: signed, date, description: choice.description, category: choice.category, method: choice.direction === "credit" ? "Deposit" : accountType === "deposit" ? "Debit Card" : "Payment", reference: randomUUID(), metadata: JSON.stringify({ staffId: String(staff.id), source: "generated_history", cadence, randomize }) });
            running += signed; net += signed;
          }
        }
        deltas.set(accountId, net);
      }
      for (let offset = 0; offset < inserts.length; offset += 500) {
        const batch = inserts.slice(offset, offset + 500);
        await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) SELECT x.id, ${userId}, x.account_id, x.name, x.amount_cents, x.transaction_date::date, x.description, x.category, 'Posted', x.method, x.reference, x.metadata::jsonb FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS x(id text, account_id text, name text, amount_cents bigint, transaction_date text, description text, category text, method text, reference text, metadata text)`;
      }
      for (const [accountId, delta] of deltas) {
        await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${delta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${delta}, updated_at = now()`;
      }
      await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer transaction history generated', ${userId}, ${`Events: ${inserts.length}; range: ${startDate} to ${endDate}; cadence: ${cadence}; accounts: ${requestedAccountId}`})`;
      return { count: inserts.length };
    });
    if ("error" in generated) return res.status(generated.error === "no_account" ? 404 : 400).json({ error: generated.error === "no_account" ? "Customer has no eligible account." : "That date range would create too many activity entries. Choose a shorter range or slower cadence." });
    return res.status(201).json({ ok: true, count: generated.count, eventsGenerated: generated.count });
  }

  const count = Number(req.body?.count);
  const accountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
  if (!Number.isInteger(count) || count < 1 || count > 500 || !accountId) return res.status(400).json({ error: "Choose a deposit account and enter a transaction count from 1 to 500." });
  const vendors = [
    { direction: "credit", category: "Payroll", name: "PAYROLL DEPOSIT", desc: "Employer direct deposit" },
    { direction: "credit", category: "Cash deposit", name: "BRANCH DEPOSIT", desc: "Cash deposit at branch" },
    { direction: "credit", category: "Refund", name: "MERCHANT REFUND", desc: "Returned purchase credited" },
    { direction: "credit", category: "Transfer", name: "TRANSFER RECEIVED", desc: "Incoming account transfer" },
    { direction: "debit", category: "Card purchase", name: "CARD PURCHASE", desc: "Everyday card purchase" },
    { direction: "debit", category: "Bill payment", name: "UTILITY PAYMENT", desc: "Monthly household bill" },
    { direction: "debit", category: "ATM withdrawal", name: "ATM WITHDRAWAL", desc: "Cash withdrawal" },
    { direction: "debit", category: "Transfer", name: "ONLINE TRANSFER", desc: "Outgoing account transfer" },
    { direction: "debit", category: "Dining", name: "RESTAURANT PURCHASE", desc: "Restaurant card payment" },
  ];
  const result = await staffSql!.begin(async (tx) => {
    const rows = await tx`SELECT a.id, a.balance_cents, COALESCE(la.adjustment_cents, 0) AS adjustment, a.created_at::date AS opened_date FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId} AND a.user_id = ${userId} AND a.account_kind = 'deposit' FOR UPDATE OF a`;
    if (!rows.length) return { error: "no_account" as const };
    const available = Number(rows[0].balance_cents) + Number(rows[0].adjustment);
    const opened = new Date(dateOnly(rows[0].opened_date) + "T00:00:00Z").getTime();
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const spanDays = Math.max(0, Math.floor((today.getTime() - opened) / 86400000));
    let running = available; let adjustmentDelta = 0;
    for (let i = 0; i < count; i++) {
      let template = vendors[Math.floor(Math.random() * vendors.length)];
      if (template.direction === "debit" && running < 1000) template = vendors[Math.floor(Math.random() * 4)];
      const maxCents = template.direction === "debit" ? Math.min(75000, running) : 125000;
      const centsAbs = Math.max(100, 100 + Math.floor(Math.random() * Math.max(1, maxCents - 99)));
      const signedCents = template.direction === "debit" ? -Math.min(centsAbs, running) : centsAbs;
      const date = new Date(opened + Math.floor(Math.random() * (spanDays + 1)) * 86400000).toISOString().slice(0, 10);
      const id = `txn-${randomUUID()}`;
      const suffix = String(1000 + Math.floor(Math.random() * 9000));
      const description = `${template.desc} · Ref ${suffix}`;
      await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${id}, ${userId}, ${accountId}, ${template.name}, ${signedCents}, ${date}, ${description}, ${template.category}, 'Posted', ${template.direction === "debit" ? "Debit Card" : "Deposit"}, ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), generatedSample: true })}::jsonb)`;
      running += signedCents; adjustmentDelta += signedCents;
    }
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${adjustmentDelta}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${adjustmentDelta}, updated_at = now()`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Sample transaction history generated', ${userId}, ${'Count: ' + count + '; account: ' + accountId})`;
    return { count };
  });
  if ("error" in result) return res.status(404).json({ error: "Customer has no matching deposit account." });
  return res.status(201).json({ ok: true, count: result.count });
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

app.get("/api/zelle/contacts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.json({ contacts: [] });
  const rows = await staffSql`SELECT id, name, handle, kind, enrolled FROM zelle_contacts WHERE user_id = ${user.userId} ORDER BY name, created_at`;
  return res.json({ contacts: rows.map((row) => ({ id: String(row.id), name: String(row.name), handle: String(row.handle), kind: String(row.kind), enrolled: Boolean(row.enrolled), note: Boolean(row.enrolled) ? "Enrolled with Zelle®" : "Not yet enrolled" })) });
});

app.post("/api/zelle/contacts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Could not update saved recipients right now. Please try again." });
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const handle = typeof req.body?.handle === "string" ? req.body.handle.trim() : "";
  const enrolled = req.body?.enrolled === true;
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(handle);
  const phoneDigits = handle.replace(/\D/g, "");
  const isPhone = (phoneDigits.length === 10 || (phoneDigits.length === 11 && phoneDigits.startsWith("1"))) && /^[+()\d.\s-]+$/.test(handle);
  if (!name || name.length > 80 || handle.length > 100 || (!isEmail && !isPhone)) return res.status(400).json({ error: "Enter a recipient name and a valid email address or U.S. mobile number." });
  const existing = await staffSql`SELECT id FROM zelle_contacts WHERE user_id = ${user.userId} AND lower(handle) = lower(${handle}) LIMIT 1`;
  if (existing.length) return res.status(409).json({ error: "That recipient is already saved." });
  const id = randomUUID();
  const kind = isEmail ? "email" : "mobile";
  await staffSql`INSERT INTO zelle_contacts (id, user_id, name, handle, kind, enrolled) VALUES (${id}, ${user.userId}, ${name}, ${handle}, ${kind}, ${enrolled})`;
  return res.status(201).json({ contact: { id, name, handle, kind, enrolled, note: enrolled ? "Enrolled with Zelle®" : "Not yet enrolled" } });
});

app.delete("/api/zelle/contacts/:contactId", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "Could not update saved recipients right now. Please try again." });
  const deleted = await staffSql`DELETE FROM zelle_contacts WHERE id = ${String(req.params.contactId)} AND user_id = ${user.userId} RETURNING id`;
  if (!deleted.length) return res.status(404).json({ error: "Saved recipient not found." });
  return res.json({ ok: true });
});

app.get("/api/customer/messages", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (!staffSql) return res.status(503).json({ error: "Messaging is unavailable." });
  const customers = await staffSql`SELECT is_restricted FROM users WHERE user_id = ${user.userId} LIMIT 1`;
  if (!customers.length) return res.status(404).json({ error: "Customer record not found." });
  if (customers[0].is_restricted) return res.status(403).json({ error: "Customer access is restricted." });
  const messages = await staffSql`SELECT id, sender, body, created_at AS "createdAt" FROM customer_staff_messages WHERE user_id = ${user.userId} ORDER BY created_at ASC LIMIT 500`;
  return res.json({ messages });
});

app.post("/api/customer/messages", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (!staffSql) return res.status(503).json({ error: "Messaging is unavailable." });
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 4000) return res.status(400).json({ error: "Enter a message up to 4000 characters." });
  const customers = await staffSql`SELECT is_restricted FROM users WHERE user_id = ${user.userId} LIMIT 1`;
  if (!customers.length) return res.status(404).json({ error: "Customer record not found." });
  if (customers[0].is_restricted) return res.status(403).json({ error: "Customer access is restricted." });
  const staffRows = await staffSql`SELECT id FROM staff_members WHERE id = (SELECT created_by_staff_id FROM users WHERE user_id = ${user.userId})`;
  if (!staffRows.length) return res.status(409).json({ error: "A staff conversation is not assigned to this customer." });
  const id = randomUUID();
  await staffSql`INSERT INTO customer_staff_messages (id, user_id, staff_id, staff_name, sender, body) VALUES (${id}, ${user.userId}, ${String(staffRows[0].id)}, 'Customer', 'customer', ${body})`;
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

// Account display preferences are user-scoped and never change ledger/account balances.
app.get("/api/customer/account-preferences", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql) return res.json({ preferences: {} });
  const rows = await staffSql`SELECT account_id AS "accountId", nickname, display_online AS visible, display_activity AS activity, alerts_enabled AS "alertsEnabled", low_balance_threshold AS "lowBalanceThreshold" FROM account_display_preferences WHERE user_id = ${user.userId}`;
  return res.json({ preferences: Object.fromEntries(rows.map((row) => [String(row.accountId), { name: row.nickname || "", visible: Boolean(row.visible), activity: Boolean(row.activity), alertsEnabled: Boolean(row.alertsEnabled), lowBalanceThreshold: Number(row.lowBalanceThreshold) }])) });
});

app.put("/api/customer/account-preferences/:accountId", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const accountId = String(req.params.accountId);
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 32) : "";
  const visible = req.body?.visible;
  const activity = req.body?.activity;
  const alertsEnabled = req.body?.alertsEnabled;
  const lowBalanceThreshold = Number(req.body?.lowBalanceThreshold);
  if (typeof visible !== "boolean" || typeof activity !== "boolean" || typeof alertsEnabled !== "boolean" || !Number.isFinite(lowBalanceThreshold) || lowBalanceThreshold < 0 || lowBalanceThreshold > 10000000) return res.status(400).json({ error: "Choose valid account display and alert settings." });
  if (!staffSql) return res.status(503).json({ error: "Account preference storage is not configured." });
  const owned = await staffSql`SELECT id FROM accounts WHERE id = ${accountId} AND user_id = ${user.userId} LIMIT 1`;
  if (!owned.length) return res.status(404).json({ error: "Account not found." });
  await staffSql`INSERT INTO account_display_preferences (user_id, account_id, nickname, display_online, display_activity, alerts_enabled, low_balance_threshold) VALUES (${user.userId}, ${accountId}, ${name || null}, ${visible}, ${activity}, ${alertsEnabled}, ${lowBalanceThreshold}) ON CONFLICT (user_id, account_id) DO UPDATE SET nickname = EXCLUDED.nickname, display_online = EXCLUDED.display_online, display_activity = EXCLUDED.display_activity, alerts_enabled = EXCLUDED.alerts_enabled, low_balance_threshold = EXCLUDED.low_balance_threshold, updated_at = now()`;
  return res.json({ ok: true });
});

// Customer ledger operations record activity only; no external payment network is connected.
app.get("/api/cards", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql) return res.json({ cards: [] });
  const cards = await staffSql`SELECT c.id, c.account_id AS "accountId", c.label, c.product, c.last4, c.network, c.holder, c.expires, c.is_active AS active, a.name AS "accountName" FROM cards c JOIN accounts a ON a.id = c.account_id WHERE c.user_id = ${user.userId} ORDER BY c.created_at, c.label`;
  return res.json({ cards });
});

app.patch("/api/cards/:id/status", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (typeof req.body?.active !== "boolean") return res.status(400).json({ error: "Choose active or frozen status." });
  const rows = await staffSql!`UPDATE cards SET is_active = ${req.body.active} WHERE id = ${String(req.params.id)} AND user_id = ${user.userId} RETURNING id, is_active AS active`;
  if (!rows.length) return res.status(404).json({ error: "Card not found for this account." });
  return res.json({ ok: true, active: Boolean(rows[0].active) });
});

app.post("/api/cards/:id/reissue", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql) return res.status(503).json({ error: "Card replacement service is unavailable." });
  const id = String(req.params.id);
  const issued = await staffSql.begin(async (tx) => {
    const cards = await tx`SELECT c.user_id, c.account_id, c.label, c.product, c.network, c.holder, a.name AS account_name FROM cards c JOIN accounts a ON a.id = c.account_id WHERE c.id = ${id} AND c.user_id = ${user.userId} FOR UPDATE OF c`;
    if (!cards.length) return null;
    const old = cards[0];
    await tx`UPDATE cards SET is_active = false WHERE id = ${id} AND user_id = ${user.userId}`;
    const replacementId = randomUUID();
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    const expires = `12/${String(new Date().getFullYear() + 4).slice(-2)}`;
    await tx`INSERT INTO cards (id, user_id, account_id, label, product, last4, network, holder, expires, is_active) VALUES (${replacementId}, ${user.userId}, ${old.account_id}, ${old.label}, ${old.product}, ${last4}, ${old.network}, ${old.holder}, ${expires}, true)`;
    return { id: replacementId, accountId: String(old.account_id), label: String(old.label), product: String(old.product), last4, network: String(old.network), holder: String(old.holder), expires, active: true, accountName: String(old.account_name) };
  });
  if (!issued) return res.status(404).json({ error: "Card not found for this account." });
  return res.status(201).json({ card: issued, simulated: true });
});

function externalAccountDto(row: any) {
  return {
    id: String(row.id), name: String(row.account_name), bankName: String(row.bank_name),
    accountType: String(row.account_type), type: "bank" as const,
    maskedAccount: `••${String(row.masked_account_number).slice(-4)}`,
    maskedRoutingNumber: `•••••${String(row.masked_routing_number).slice(-4)}`,
    balance: Number(row.balance_cents) / 100,
    asOf: dateOnly(row.created_at), logoColor: "#315f52",
  };
}

function isValidAbaRoutingNumber(value: string) {
  if (!/^\d{9}$/.test(value)) return false;
  const digits = [...value].map(Number);
  return (3 * (digits[0] + digits[3] + digits[6]) + 7 * (digits[1] + digits[4] + digits[7]) + digits[2] + digits[5] + digits[8]) % 10 === 0;
}

app.get("/api/customer/external-accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "External-account linking requires a customer account." });
  const rows = await staffSql`SELECT id, bank_name, account_name, account_type, masked_account_number, masked_routing_number, balance_cents, created_at FROM customer_external_accounts WHERE user_id = ${user.userId} ORDER BY created_at DESC`;
  return res.json({ accounts: rows.map(externalAccountDto) });
});

app.post("/api/customer/external-accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "External-account linking requires a customer account." });
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "";
  const bankName = typeof req.body?.bankName === "string" ? req.body.bankName.trim().slice(0, 80) : "";
  const accountType = req.body?.accountType;
  const accountNumber = typeof req.body?.accountNumber === "string" ? req.body.accountNumber.replace(/\D/g, "") : "";
  const routingNumber = typeof req.body?.routingNumber === "string" ? req.body.routingNumber.replace(/\D/g, "") : "";
  const openingBalance = Number(req.body?.openingBalance);
  if (!name || !bankName || !["checking", "savings"].includes(accountType) || accountNumber.length < 4 || accountNumber.length > 17 || !isValidAbaRoutingNumber(routingNumber) || !Number.isFinite(openingBalance) || openingBalance < 0 || openingBalance > 10000000) {
    return res.status(400).json({ error: "Enter a bank name, account nickname, valid checking or savings account number and routing number, and a non-negative opening balance." });
  }
  // Do not persist the full account or routing number. Only masked forms and a simulated balance are kept.
  const id = `ext-${randomUUID()}`;
  const rows = await staffSql`INSERT INTO customer_external_accounts (id, user_id, bank_name, account_name, account_type, masked_account_number, masked_routing_number, balance_cents) VALUES (${id}, ${user.userId}, ${bankName}, ${name}, ${accountType}, ${accountNumber.slice(-4)}, ${routingNumber.slice(-4)}, ${Math.round(openingBalance * 100)}) RETURNING id, bank_name, account_name, account_type, masked_account_number, masked_routing_number, balance_cents, created_at`;
  return res.status(201).json({ account: externalAccountDto(rows[0]) });
});

app.delete("/api/customer/external-accounts/:id", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "External-account linking requires a customer account." });
  const rows = await staffSql`DELETE FROM customer_external_accounts WHERE id = ${String(req.params.id)} AND user_id = ${user.userId} RETURNING id`;
  if (!rows.length) return res.status(404).json({ error: "Linked account not found." });
  return res.json({ ok: true });
});

app.post("/api/customer/external-transfers", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!staffSql || !user.databaseBacked) return res.status(503).json({ error: "External-account transfers require a customer account." });
  const externalId = String(req.body?.externalAccountId || "");
  const internalId = String(req.body?.internalAccountId || "");
  const direction = req.body?.direction;
  const cents = Math.round(Number(req.body?.amount) * 100);
  const memo = typeof req.body?.memo === "string" ? req.body.memo.trim().slice(0, 120) : "";
  if (!externalId || !internalId || !["into_bravera", "out_of_bravera"].includes(direction) || !Number.isSafeInteger(cents) || cents < 100 || cents > 5000000) {
    return res.status(400).json({ error: "Choose linked accounts and a transfer amount from $1.00 to $50,000." });
  }
  const result = await staffSql.begin(async (tx) => {
    const extRows = await tx`SELECT id, bank_name, account_name, account_type, masked_account_number, masked_routing_number, balance_cents, created_at FROM customer_external_accounts WHERE id = ${externalId} AND user_id = ${user.userId} FOR UPDATE`;
    const intRows = await tx`SELECT a.id, a.name, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${internalId} AND a.user_id = ${user.userId} AND a.account_kind = 'deposit' FOR UPDATE OF a`;
    if (!extRows.length || !intRows.length) return { error: "not_found" as const };
    const ext = extRows[0];
    const internal = intRows[0];
    const externalBalance = Number(ext.balance_cents);
    const internalBalance = Number(internal.balance_cents) + Number(internal.adjustment_cents);
    if (Boolean(internal.is_locked) || (direction === "out_of_bravera" && !Boolean(internal.can_spend))) return { error: "locked" as const };
    if (direction === "into_bravera" && externalBalance < cents) return { error: "insufficient_external" as const };
    if (direction === "out_of_bravera" && internalBalance < cents) return { error: "insufficient_internal" as const };
    const signedInternalCents = direction === "into_bravera" ? cents : -cents;
    const signedExternalCents = -signedInternalCents;
    await tx`UPDATE customer_external_accounts SET balance_cents = balance_cents + ${signedExternalCents} WHERE id = ${externalId}`;
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${internalId}, ${signedInternalCents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${signedInternalCents}, updated_at = now()`;
    const transactionName = direction === "into_bravera" ? `TRANSFER FROM ${String(ext.bank_name).toUpperCase()}` : `TRANSFER TO ${String(ext.bank_name).toUpperCase()}`;
    const description = `${direction === "into_bravera" ? "SIMULATED EXTERNAL TRANSFER IN" : "SIMULATED EXTERNAL TRANSFER OUT"} • ${String(ext.account_name)}${memo ? ` • ${memo}` : ""}`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference) VALUES (${`txn-${randomUUID()}`}, ${user.userId}, ${internalId}, ${transactionName}, ${signedInternalCents}, CURRENT_DATE, ${description}, 'Transfer', 'Posted', 'Simulated external transfer', ${`EXT-${randomUUID()}`})`;
    const updated = await tx`SELECT id, bank_name, account_name, account_type, masked_account_number, masked_routing_number, balance_cents, created_at FROM customer_external_accounts WHERE id = ${externalId}`;
    return { account: externalAccountDto(updated[0]) };
  });
  if ("error" in result) {
    const message = result.error === "not_found" ? "Choose one of your linked accounts and one of your Bravera deposit accounts." : result.error === "locked" ? "This Bravera account is locked or cannot make transfers." : result.error === "insufficient_external" ? "The linked account does not have enough simulated balance." : "The Bravera account does not have enough available funds.";
    return res.status(result.error === "not_found" ? 404 : result.error === "locked" ? 403 : 400).json({ error: message });
  }
  return res.json({ ok: true, account: result.account });
});

app.get("/api/accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (staffSql) {
    const rows = await staffSql`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS type, a.masked_number AS number, a.account_number, a.routing_number, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} ORDER BY a.created_at, a.name`;
    if (rows.length) return res.json({ accounts: rows.map((row) => ({ id: String(row.id), name: String(row.name), kind: String(row.kind), type: String(row.type), number: String(row.number), fullNumber: String(row.account_number), routingNumber: String(row.routing_number), balance: (Number(row.balance_cents) + Number(row.adjustment_cents)) / 100, balanceLabel: String(row.kind) === "credit" ? "Current balance" : "Available", description: String(row.name), canSpend: Boolean(row.can_spend) && !Boolean(row.is_locked), isLocked: Boolean(row.is_locked) })) });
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
      const transactionRows = await staffSql`SELECT t.id, t.account_id, a.dashboard_type, t.name, t.amount_cents, t.transaction_date, t.description, t.category, t.status, t.method, t.reference FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.user_id = ${user.userId} ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 1000`;
      const adjustments: Record<string, number> = {};
      for (const row of adjustmentsRows) {
        adjustments[String(row.id)] = Number(row.adjustment_cents || 0) / 100;
      }
      const transactions = transactionRows.map((row) => ({ id: String(row.id), accountId: String(row.account_id), name: String(row.name), amount: Number(row.amount_cents) / 100, date: new Date(String(row.transaction_date)).toISOString().slice(0, 10), description: String(row.description || ""), category: String(row.category || "Other"), status: String(row.status) as "Posted" | "Pending" | "Cancelled", method: String(row.method || ""), reference: String(row.reference || "") }));
      return res.json({ ledger: { adjustments, transactions } });
    }
  }
  return res.json({ ledger: getLedger(user.userId) });
});

app.get("/api/transactions", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const accountId = String(req.query.accountId || "");
  const ledger = getLedger(user.userId);
  const transactions = accountId
    ? ledger.transactions.filter((item) => item.accountId === accountId)
    : ledger.transactions;
  res.json({ transactions });
});

app.get("/api/scheduled", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (!user.databaseBacked || !staffSql) return res.json({ items: null });
  const items = await staffSql`SELECT id, kind, source_account_id AS "sourceId", destination_account_id AS "destinationId", amount_cents AS "amountCents", payee, memo, frequency, next_run_date - CASE WHEN frequency = 'Weekly' THEN interval '7 days' ELSE interval '1 month' END AS "startDate", next_run_date AS "nextRunDate", reference FROM scheduled_operations WHERE user_id = ${user.userId} ORDER BY next_run_date, created_at`;
  return res.json({ items: items.map((item) => ({ id: String(item.id), kind: String(item.kind), sourceId: String(item.sourceId), destinationId: item.destinationId ? String(item.destinationId) : undefined, amount: Number(item.amountCents) / 100, payee: item.payee ? String(item.payee) : undefined, memo: item.memo ? String(item.memo) : undefined, frequency: String(item.frequency), startDate: dateOnly(item.startDate), nextRunDate: dateOnly(item.nextRunDate), reference: String(item.reference) })) });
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
  if (user.databaseBacked && staffSql) {
    const kind = operation?.kind;
    const sourceId = typeof operation?.sourceId === "string" ? operation.sourceId : "";
    const destinationId = typeof operation?.destinationId === "string" ? operation.destinationId : "";
    const amount = Number(operation?.amount);
    const payee = typeof operation?.payee === "string" ? operation.payee.trim().slice(0, 120) : "";
    const memo = typeof operation?.memo === "string" ? operation.memo.trim().slice(0, 200) : "";
    const frequency = ["One-time", "Weekly", "Monthly"].includes(String(operation?.frequency)) ? String(operation.frequency) : "One-time";
    if (!["transfer", "deposit", "pay", "wire", "zelle"].includes(String(kind)) || !sourceId || !Number.isFinite(amount) || amount <= 0 || amount > 50000 || (kind === "transfer" && (!destinationId || sourceId === destinationId)) || ((kind === "pay" || kind === "wire" || kind === "zelle") && !payee)) return res.status(400).json({ error: "Enter a valid amount and choose valid source and destination accounts." });
    const cents = Math.round(amount * 100);
    const reference = typeof operation?.reference === "string" && operation.reference.length <= 120 ? operation.reference : `BRV-${randomUUID()}`;
    const result = await staffSql.begin(async (tx) => {
      const ids = [...new Set([sourceId, destinationId].filter(Boolean))];
      const records = await tx`SELECT a.id, a.name, a.account_kind, a.dashboard_type, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} AND a.id = ANY(${ids}::text[]) FOR UPDATE OF a`;
      const source = records.find((item) => String(item.id) === sourceId);
      const destination = destinationId ? records.find((item) => String(item.id) === destinationId) : null;
      if (!source || (destinationId && !destination)) return { error: "account_not_found" as const };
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
          const spentRows = await tx`SELECT COALESCE(sum(abs(amount_cents)), 0) AS spent FROM transactions WHERE account_id = ${sourceId} AND transaction_date = CURRENT_DATE AND amount_cents < 0`;
          if (Number(spentRows[0].spent) + debitCents > dailyLimit) return { error: "daily_limit" as const };
        }
      }
      const now = new Date().toISOString().slice(0, 10);
      const suffix = frequency === "Monthly" ? " (MONTHLY)" : frequency === "Weekly" ? " (WEEKLY)" : "";
      const memoNote = memo ? ` · ${memo}` : "";
      const transactionId = `txn-${randomUUID()}`;
      const movements: Array<{ accountId: string; amountCents: number; name: string; description: string; category: string; method: string }> = [];
      const deltas = new Map<string, number>();
      const adjust = (id: string, amount: number) => deltas.set(id, (deltas.get(id) || 0) + amount);
      if (kind === "deposit") {
        adjust(sourceId, cents); movements.push({ accountId: sourceId, amountCents: cents, name: "MOBILE DEPOSIT", description: `MOBILE CHECK DEPOSIT${memoNote}`, category: "Deposit", method: "Mobile Check Deposit" });
      } else if (kind === "pay" || kind === "wire" || kind === "zelle") {
        adjust(sourceId, -cents);
        const isWire = kind === "wire", isZelle = kind === "zelle";
        movements.push({ accountId: sourceId, amountCents: -cents, name: isZelle ? `ZELLE PAYMENT TO ${payee.toUpperCase()}` : payee.toUpperCase(), description: `${isWire ? "WIRE TO" : isZelle ? "ZELLE PAYMENT TO" : "BILL PAYMENT TO"} ${payee}${memoNote}`, category: isWire ? "Wire" : isZelle ? "Zelle®" : "Bill Pay", method: isWire ? "Wire" : isZelle ? "Zelle®" : "Bill Pay" });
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
        await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${index ? `${transactionId}-${index}` : transactionId}, ${user.userId}, ${item.accountId}, ${item.name}, ${item.amountCents}, ${now}, ${item.description}, ${item.category}, 'Posted', ${item.method}, ${reference}, ${JSON.stringify({ frequency, source: "customer_operation" })}::jsonb)`;
      }
      let scheduleId: string | undefined;
      if ((frequency === "Weekly" || frequency === "Monthly") && (kind === "transfer" || kind === "pay")) {
        const savedSchedule = await tx`INSERT INTO scheduled_operations (id, user_id, kind, source_account_id, destination_account_id, amount_cents, payee, memo, frequency, next_run_date, reference) VALUES (${`sched-${randomUUID()}`}, ${user.userId}, ${kind}, ${sourceId}, ${destinationId || null}, ${cents}, ${payee || null}, ${memo || null}, ${frequency}, CURRENT_DATE + CASE WHEN ${frequency} = 'Weekly' THEN interval '7 days' ELSE interval '1 month' END, ${reference}) ON CONFLICT (user_id, reference) DO UPDATE SET source_account_id = EXCLUDED.source_account_id, destination_account_id = EXCLUDED.destination_account_id, amount_cents = EXCLUDED.amount_cents, payee = EXCLUDED.payee, memo = EXCLUDED.memo, frequency = EXCLUDED.frequency, next_run_date = EXCLUDED.next_run_date, updated_at = now() RETURNING id`;
        scheduleId = String(savedSchedule[0].id);
      }
      return { ok: true as const, scheduleId };
    });
    if ("error" in result) {
      const messages: Record<string, string> = { account_not_found: "Choose accounts belonging to your profile.", account_locked: "A selected account is locked. Contact your account team.", source_not_spendable: "The source account cannot be used for this operation.", deposit_account_required: "Mobile deposits require a deposit account.", destination_required: "Choose a destination account.", destination_invalid: "Choose a valid destination account.", insufficient_funds: "Insufficient funds in the source account.", daily_limit: "This operation exceeds the product daily limit." };
      const errorKey = String(result.error || "unknown");
      return res.status(errorKey === "account_locked" ? 403 : 400).json({ error: messages[errorKey] || "This operation could not be completed." });
    }
    const [adjustmentRows, transactionRows] = await Promise.all([
      staffSql`SELECT a.id, la.adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId}`,
      staffSql`SELECT t.id, t.account_id, t.name, t.amount_cents, t.transaction_date, t.description, t.category, t.status, t.method, t.reference FROM transactions t WHERE t.user_id = ${user.userId} ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 1000`,
    ]);
    const adjustments: Record<string, number> = {}; for (const row of adjustmentRows) adjustments[String(row.id)] = Number(row.adjustment_cents || 0) / 100;
    const transactions = transactionRows.map((row) => ({ id: String(row.id), accountId: String(row.account_id), name: String(row.name), amount: Number(row.amount_cents) / 100, date: new Date(String(row.transaction_date)).toISOString().slice(0, 10), description: String(row.description || ""), category: String(row.category || "Other"), status: String(row.status) as "Posted" | "Pending" | "Cancelled", method: String(row.method || ""), reference: String(row.reference || "") }));
    return res.json({ ok: true, ledger: { adjustments, transactions }, scheduleId: result.scheduleId });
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
    reference: String(operation.reference || `SIM-${Date.now()}`),
  });
  setLedger(user.userId, next);
  res.json({ ok: true, ledger: next });
});

app.post("/api/ledger/reset", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  res.json({ ok: true, ledger: resetLedger(user.userId) });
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
