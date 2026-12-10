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

const PORT = Number(process.env.API_PORT || 3001);
const app = express();
const staffSql = process.env.DATABASE_URL
  ? postgres(process.env.DATABASE_URL, { ssl: "require", max: 5 })
  : null;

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
    if (record) {
      if (record.is_restricted) return null;
      return { id: String(record.id), userId: String(record.user_id), email: String(record.email), passwordHash: String(record.password_hash), salt: String(record.password_salt), pinHash: record.pin_hash ? String(record.pin_hash) : undefined, pinSalt: record.pin_salt ? String(record.pin_salt) : undefined, first: String(record.first_name), last: String(record.last_name), memberSince: String(record.member_since), sessionPinVerified: Boolean(record.pin_verified), databaseBacked: true };
    }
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
    res.status(403).json({ error: "Only a Super Admin can manage staff accounts." });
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
    res.status(403).json({ error: "This action requires Super Admin or Limited Admin access." });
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

app.post("/api/auth/login", async (req, res) => {
  const userId = String(req.body?.userId || "").trim();
  const password = String(req.body?.password || "");
  if (!userId) return res.status(400).json({ error: "Enter your user ID." });
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }
  if (staffSql) {
    const rows = await staffSql`SELECT id, user_id, email, password_hash, password_salt, first_name, last_name, member_since, is_restricted FROM users WHERE lower(user_id) = ${userId.toLowerCase()} OR lower(email) = ${userId.toLowerCase()} LIMIT 1`;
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
  }
  const user = findUserByLogin(userId);
  if (!user || !verifyPassword(user, password)) return res.status(401).json({ error: "Those credentials do not match." });
  const session = createSession(user.userId);
  setSessionCookie(res, session.token);
  return res.json({ ok: true, pinVerified: false, user: publicUser(user) });
});

app.post("/api/auth/signup", (req, res) => {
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
  const userId = String(req.body?.userId || email.split("@")[0] || email).trim().toLowerCase();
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

app.get("/api/auth/session", async (req, res) => {
  return res.json(await sessionPayload(req));
});

app.post("/api/auth/pin", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const pin = String(req.body?.pin || "").trim();
  if (!isValidPin(pin)) return res.status(400).json({ error: "Enter the 4-digit PIN assigned by your bank." });
  let validPin = false;
  let databaseUserExists = false;
  if (staffSql) {
    const rows = await staffSql`SELECT pin_hash, pin_salt, is_restricted FROM users WHERE lower(user_id) = ${user.userId.toLowerCase()} LIMIT 1`;
    const record = rows[0];
    databaseUserExists = Boolean(record);
    if (record?.is_restricted) return res.status(403).json({ error: "Customer access is restricted. Contact the bank for assistance." });
    if (record?.pin_hash && record?.pin_salt) {
      const actual = Buffer.from(scryptSync(pin, String(record.pin_salt), 64).toString("hex"), "hex");
      const expected = Buffer.from(String(record.pin_hash), "hex");
      validPin = actual.length === expected.length && timingSafeEqual(actual, expected);
    }
  }
  if (!validPin && !databaseUserExists) validPin = userHasPin(user) && verifyPin(user, pin);
  if (!validPin) return res.status(401).json({ error: "That PIN is incorrect or has not been assigned." });
  if (user.databaseBacked && staffSql) await staffSql`UPDATE sessions SET pin_verified = true WHERE token = ${staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""))}`;
  else setSessionPinVerified(req.cookies?.[SESSION_COOKIE], true);
  return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
});

app.post("/api/auth/lock", async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  if (user.databaseBacked && staffSql) await staffSql`UPDATE sessions SET pin_verified = false WHERE token = ${staffTokenHash(String(req.cookies?.[SESSION_COOKIE] || ""))}`;
  else setSessionPinVerified(req.cookies?.[SESSION_COOKIE], false);
  return res.json({ ok: true, pinVerified: false });
});

app.get("/api/staff/session", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  return res.json({ ok: true, name: staff.name, email: staff.email, role: staff.role });
});

// Only staff with audit access can read the log. Entries never include secrets.
app.get("/api/staff/audit", async (req, res) => {
  const staff = await currentStaff(req);
  if (!staff) return res.status(401).json({ error: "Sign in to the staff console first." });
  if (!staffSql || !["super_admin", "limited_admin", "compliance"].includes(String(staff.role)))
    return res.status(403).json({ error: "Your role cannot view the audit log." });
  const entries = await staffSql`
    SELECT id, actor, role, action, target, detail, occurred_at
    FROM audit_entries ORDER BY occurred_at DESC, id DESC LIMIT 500`;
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
  if (result === "last_super_admin") return res.status(409).json({ error: "At least one active Super Admin must remain." });
  return res.json({ ok: true, id, name, email, role, active });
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
    const maskedNumber = String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0");
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, balance_cents, can_spend) VALUES (${newAccountId}, ${userId}, 'Checking', 'deposit', 'checking', ${maskedNumber}, 0, true)`;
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

async function ensureStaffOwnsCustomer(staff: any, userId: string, res: Response) {
  if (String(staff.role) === "super_admin") return true;
  const rows = await staffSql!`SELECT created_by_staff_id FROM users WHERE lower(user_id) = ${userId.toLowerCase()} LIMIT 1`;
  if (!rows.length) { res.status(404).json({ error: "Customer not found." }); return false; }
  if (String(rows[0].created_by_staff_id || "") !== String(staff.id)) { res.status(403).json({ error: "Limited Admins can manage funding, transactions, and chat only for customers they created." }); return false; }
  return true;
}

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
  const maskedNumber = String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0");
  await staffSql!.begin(async (tx) => {
    await tx`INSERT INTO accounts (id, user_id, name, account_kind, dashboard_type, masked_number, balance_cents, can_spend) VALUES (${id}, ${userId}, ${name}, ${product.kind}, ${product.dashboardType}, ${maskedNumber}, 0, ${product.canSpend})`;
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
  const accounts = await staffSql!`SELECT id, name, account_kind AS kind, dashboard_type AS "dashboardType", masked_number AS "maskedNumber", balance_cents AS "balanceCents" FROM accounts WHERE user_id = ${userId} ORDER BY created_at, name`;
  return res.json({ accounts });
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
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return res.status(400).json({ error: "Enter a funding amount between $0.01 and $1,000,000." });
  const cents = Math.round(amount * 100);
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
  const date = req.body?.date === undefined ? new Date().toISOString().slice(0, 10) : String(req.body.date);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  const validCalendarDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date);
  const today = new Date().toISOString().slice(0, 10);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || !["credit", "debit"].includes(direction) || !name || name.length > 120 || description.length > 500 || !validCalendarDate || date > today) return res.status(400).json({ error: "Enter a valid transaction date (not in the future), name, direction, and amount." });
  const cents = Math.round(amount * 100) * (direction === "debit" ? -1 : 1);
  const requestedAccountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
  const result = await staffSql!.begin(async (tx) => {
    const accounts = requestedAccountId
      ? await tx`SELECT id, created_at::date AS opened_date FROM accounts WHERE id = ${requestedAccountId} AND user_id = ${userId} AND account_kind = 'deposit' FOR UPDATE`
      : await tx`SELECT id, created_at::date AS opened_date FROM accounts WHERE user_id = ${userId} AND account_kind = 'deposit' AND dashboard_type = 'checking' ORDER BY created_at LIMIT 1 FOR UPDATE`;
    if (!accounts.length) return { error: "no_account" as const };
    const accountId = String(accounts[0].id);
    const openedDate = String(accounts[0].opened_date).slice(0, 10);
    if (date < openedDate) return { error: "before_open_date" as const };
    if (cents < 0) {
      const current = await tx`SELECT COALESCE(la.adjustment_cents, 0) AS adjustment, a.balance_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.id = ${accountId}`;
      if (Number(current[0].balance_cents) + Number(current[0].adjustment) < Math.abs(cents)) return { error: "insufficient_funds" as const };
    }
    await tx`INSERT INTO ledger_adjustments (account_id, adjustment_cents) VALUES (${accountId}, ${cents}) ON CONFLICT (account_id) DO UPDATE SET adjustment_cents = ledger_adjustments.adjustment_cents + ${cents}, updated_at = now()`;
    const id = `txn-${randomUUID()}`;
    await tx`INSERT INTO transactions (id, user_id, account_id, name, amount_cents, transaction_date, description, category, status, method, reference, metadata) VALUES (${id}, ${userId}, ${accountId}, ${name}, ${cents}, ${date}, ${description || 'Staff-injected historical demo transaction'}, 'Staff adjustment', 'Posted', 'Staff Entry', ${randomUUID()}, ${JSON.stringify({ staffId: String(staff.id), direction })}::jsonb)`;
    await tx`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer transaction added', ${userId}, ${'Amount cents: ' + cents + '; date: ' + date})`;
    return { id };
  });
  if (result.error === "no_account") return res.status(404).json({ error: "Customer has no deposit account." });
  if (result.error === "before_open_date") return res.status(400).json({ error: "Transaction date cannot be before the account opening date." });
  if (result.error === "insufficient_funds") return res.status(400).json({ error: "This debit would make the account balance negative." });
  return res.status(201).json({ ok: true, id: result.id });
});

app.get("/api/staff/users/:userId/messages", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
  const userId = String(req.params.userId || "").trim().toLowerCase();
  if (!await ensureStaffOwnsCustomer(staff, userId, res)) return;
  const messages = await staffSql!`SELECT id, staff_id AS "staffId", sender, body, created_at AS "createdAt" FROM customer_staff_messages WHERE user_id = ${userId} ORDER BY created_at ASC LIMIT 500`;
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
  await staffSql!`INSERT INTO customer_staff_messages (id, user_id, staff_id, sender, body) VALUES (${id}, ${userId}, ${String(staff.id)}, 'staff', ${body})`;
  await staffSql!`INSERT INTO audit_entries (id, actor, role, action, target, detail) VALUES (${randomUUID()}, ${String(staff.email)}, ${String(staff.role)}, 'Customer message sent', ${userId}, 'One-to-one staff message')`;
  return res.status(201).json({ id });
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
  await staffSql`INSERT INTO customer_staff_messages (id, user_id, staff_id, sender, body) VALUES (${id}, ${user.userId}, ${String(staffRows[0].id)}, 'customer', ${body})`;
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
  if (!await requireOperationalStaff(req, res)) return;
  const cards = await staffSql!`SELECT id, user_id AS "userId", account_id AS "accountId", label, product, last4, network, holder, expires, is_active AS active FROM cards ORDER BY created_at DESC`;
  return res.json({ cards });
});

app.patch("/api/staff/cards/:id", async (req, res) => {
  const staff = await requireOperationalStaff(req, res);
  if (!staff) return;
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

// Simulator only: account catalog and ledger operations do not move real money.
app.get("/api/accounts", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  if (staffSql) {
    const rows = await staffSql`SELECT a.id, a.name, a.account_kind AS kind, a.dashboard_type AS type, a.masked_number AS number, a.balance_cents, a.can_spend, COALESCE(la.adjustment_cents, 0) AS adjustment_cents FROM accounts a LEFT JOIN ledger_adjustments la ON la.account_id = a.id WHERE a.user_id = ${user.userId} ORDER BY a.created_at, a.name`;
    if (rows.length) return res.json({ accounts: rows.map((row) => ({ id: String(row.id), name: String(row.name), kind: String(row.kind), type: String(row.type), number: String(row.number), fullNumber: String(row.number), balance: (Number(row.balance_cents) + Number(row.adjustment_cents)) / 100, balanceLabel: String(row.kind) === "credit" ? "Current balance" : "Available", description: String(row.name), canSpend: Boolean(row.can_spend) })) });
  }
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

app.post("/api/operations", async (req, res) => {
  const user = await requireUnlockedUser(req, res);
  if (!user) return;
  const operation = req.body as BankingOperation;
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
