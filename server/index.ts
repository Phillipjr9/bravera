import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import postgres from "postgres";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
type BankingOperation = { kind: "transfer" | "deposit" | "pay" | "wire" | "zelle"; sourceId: string; destinationId?: string; payee?: string; amount: number; memo?: string; frequency?: "One-time" | "Weekly" | "Monthly"; reference?: string };
import {
  SESSION_COOKIE,
  SESSION_MS,
  STAFF_COOKIE,
  STAFF_EMAIL_COOKIE,
  isValidPin,
  publicUser,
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
  return null;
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
  res.status(staffSql ? 200 : 503).json({
    ok: Boolean(staffSql),
    databaseConfigured: Boolean(staffSql),
    service: "bravera-api",
    message: staffSql ? "Bravera API connected to its persistent database." : "Persistent banking database is not configured.",
  });
});

app.use("/api", (_req, res, next) => {
  if (!staffSql) return res.status(503).json({ error: "Persistent banking services are not configured." });
  next();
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
  return res.status(503).json({ error: "Customer authentication is unavailable until persistent database service is configured." });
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
        await tx`INSERT INTO sessions (token, user_id, expires_at, pin_verified) VALUES (${staffTokenHash(token)}, ${userId}, ${new Date(Date.now() + SESSION_MS)}, false)`;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ error: "That user ID or email is already in use." });
      throw error;
    }
    setSessionCookie(res, token);
    return res.status(201).json({ ok: true, pinVerified: false, user: { first, last, email: normalizedEmail, memberSince: String(new Date().getFullYear()), userId, hasPin: false } });
  }
  return res.status(503).json({ error: "Customer applications are unavailable until persistent database service is configured." });
});

app.get("/api/transfers/recipients", async (_req, res) => { return res.status(503).json({ error: "Internal transfers are unavailable until a verified banking provider is connected." }); });
app.post("/api/transfers", async (_req, res) => { return res.status(503).json({ error: "Internal transfers are unavailable until a verified banking provider is connected." }); });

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
  return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
});

app.post("/api/auth/lock", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (user.databaseBacked && staffSql) await staffSql`UPDATE sessions SET pin_verified = false WHERE token = ${staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""))}`;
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

app.post("/api/staff/disputes/:id/refund", async (_req, res) => { return res.status(503).json({ error: "Refunds must be processed by the verified banking provider. No refund was posted." }); });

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

app.patch("/api/staff/transactions/:id", async (_req, res) => { return res.status(503).json({ error: "Ledger corrections must be made by the verified banking provider. No changes were made." }); });
app.delete("/api/staff/transactions/:id", async (_req, res) => { return res.status(503).json({ error: "Ledger corrections must be made by the verified banking provider. No changes were made." }); });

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
  await staffSql!`INSERT INTO users (id, user_id, email, password_hash, password_salt, first_name, last_name, member_since, created_by_staff_id) VALUES (${id}, ${userId}, ${email}, ${passwordHash}, ${salt}, ${first}, ${last}, ${String(new Date().getFullYear())}, ${String(staff.id)})`;
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer identity created', ${userId}, 'Account provisioning remains unavailable until a verified core banking provider is connected')`;
  return res.status(201).json({ user: { id, userId, email, first, last, memberSince: String(new Date().getFullYear()), hasPin: false, isRestricted: false, createdByStaffId: staff.id } });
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

app.post("/api/staff/users/:userId/accounts", async (_req, res) => { return res.status(503).json({ error: "Account provisioning is unavailable until a verified core banking provider is connected." }); });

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

app.get("/api/staff/users/:userId/accounts/:accountId/statement", async (_req, res) => { return res.status(503).json({ error: "Official account statements are unavailable until a verified banking provider is connected." }); });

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

app.patch("/api/staff/users/:userId/accounts/:accountId", async (_req, res) => { return res.status(503).json({ error: "Manual balance changes are disabled. Account balances must come from the banking provider." }); });

app.get("/api/staff/users/:userId/transactions", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const rows = await staffSql!`SELECT t.id, t.name, t.amount_cents AS "amountCents", t.transaction_date AS date, t.description, t.category, t.status, t.method, a.name AS "accountName" FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.user_id = ${userId} ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 500`;
  return res.json({ transactions: rows });
});

app.post("/api/staff/users/:userId/fund", async (_req, res) => { return res.status(503).json({ error: "Staff funding is disabled. Funds must be posted by the verified banking provider." }); });

app.post("/api/staff/users/:userId/transactions", async (_req, res) => { return res.status(503).json({ error: "Manual transaction injection is disabled. Transaction history must come from the banking provider." }); });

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

app.post("/api/staff/cards/bulk", async (_req, res) => { return res.status(503).json({ error: "Card controls are unavailable until a verified card issuer is connected." }); });
app.patch("/api/staff/cards/:id", async (_req, res) => { return res.status(503).json({ error: "Card controls are unavailable until a verified card issuer is connected." }); });

app.get("/api/staff/limits", async (req, res) => {
  if (!await requireOperationalStaff(req, res)) return;
  return res.json({ limits: [], unavailable: true, message: "Product limits and fees require a verified banking provider." });
});
app.put("/api/staff/limits/:productId", async (_req, res) => { return res.status(503).json({ error: "Product controls cannot be updated until a verified banking provider is connected." }); });

app.post("/api/auth/logout", async (req, res) => {
  const token = String(req.cookies?.[SESSION_COOKIE] || "");
  if (staffSql && token) await staffSql`DELETE FROM sessions WHERE token = ${staffTokenHash(token)}`;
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

app.patch("/api/cards/:id/status", async (_req, res) => { return res.status(503).json({ error: "Card controls are unavailable until a verified card issuer is connected." }); });

app.get("/api/accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (staffSql) {
    const rows = await staffSql`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS type, a.masked_number AS number, a.account_number, a.routing_number, a.balance_cents, a.can_spend, a.is_locked, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} ORDER BY a.created_at, a.name`;
    return res.json({ accounts: rows.map((row) => ({ id: String(row.id), name: String(row.name), kind: String(row.kind), type: String(row.type), number: String(row.number), fullNumber: String(row.account_number), routingNumber: row.routing_number == null ? undefined : String(row.routing_number), balance: (Number(row.balance_cents) + Number(row.adjustment_cents)) / 100, balanceLabel: String(row.kind) === "credit" ? "Current balance" : "Available", description: String(row.name), canSpend: Boolean(row.can_spend) && !Boolean(row.is_locked), isLocked: Boolean(row.is_locked) })) });
  }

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
    return res.json({ ledger: { adjustments: {}, transactions: [] } });
  }
  return res.status(503).json({ error: "Persistent ledger service unavailable." });
});

app.get("/api/transactions", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const accountId = String(req.query.accountId || "");
  const rows = accountId
    ? await staffSql!`SELECT id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference FROM transactions WHERE user_id = ${user.userId} AND account_id = ${accountId} ORDER BY transaction_date DESC, created_at DESC LIMIT 1000`
    : await staffSql!`SELECT id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference FROM transactions WHERE user_id = ${user.userId} ORDER BY transaction_date DESC, created_at DESC LIMIT 1000`;
  return res.json({ transactions: rows.map((row) => ({ id: String(row.id), accountId: String(row.account_id), name: String(row.name), amount: Number(row.amount_cents) / 100, date: dateOnly(row.transaction_date), description: String(row.description || ""), category: String(row.category || "Other"), status: String(row.status) as "Posted" | "Pending" | "Cancelled", method: String(row.method || ""), reference: String(row.reference || "") })) });
});;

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

app.post("/api/operations", async (_req, res) => { return res.status(503).json({ error: "Payments and deposits are unavailable until a verified banking provider is connected." }); });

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
  return res.status(503).json({ error: "Persistent password service is unavailable." });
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
