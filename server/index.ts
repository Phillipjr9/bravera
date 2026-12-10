import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import postgres from "postgres";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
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
  listBankingUsers,
  publicUser,
  resetLedger,
  sessionFromToken,
  setLedger,
  setSessionPinVerified,
  setUserPassword,
  setUserPin,
  userFromToken,
  userHasPin,
  verifyPassword,
  verifyPin,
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

function currentUser(req: Request) {
  return userFromToken(req.cookies?.[SESSION_COOKIE]);
}

function requireUser(req: Request, res: Response) {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Sign in first." });
    return null;
  }
  return user;
}

function requireUnlockedUser(req: Request, res: Response) {
  const user = requireUser(req, res);
  if (!user) return null;
  const session = sessionFromToken(req.cookies?.[SESSION_COOKIE]);
  if (!session?.pinVerified) {
    res.status(403).json({ error: "Enter your PIN to continue." });
    return null;
  }
  return user;
}

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SESSION_MS,
  });
}

const STAFF_ROLES: StaffRole[] = ["super_admin", "limited_admin", "compliance", "teller"];

function staffRoleFromCookie(req: Request): StaffRole | null {
  const role = String(req.cookies?.[STAFF_COOKIE] || "");
  return STAFF_ROLES.includes(role as StaffRole) ? (role as StaffRole) : null;
}

function requireSuperAdmin(req: Request, res: Response) {
  if (staffRoleFromCookie(req) !== "super_admin") {
    res.status(403).json({ error: "Only a Super Admin can set a customer PIN." });
    return false;
  }
  return true;
}

function sessionPayload(req: Request) {
  const user = currentUser(req);
  if (!user) return { signedIn: false, pinVerified: false, user: null };
  const session = sessionFromToken(req.cookies?.[SESSION_COOKIE]);
  return {
    signedIn: true,
    pinVerified: Boolean(session?.pinVerified),
    user: publicUser(user),
  };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "bravera-api",
    message: "Bravera online banking API.",
  });
});

app.post("/api/auth/login", (req, res) => {
  const userId = String(req.body?.userId || "").trim();
  const password = String(req.body?.password || "");
  if (!userId) return res.status(400).json({ error: "Enter your user ID." });
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }
  const user = findUserByLogin(userId);
  if (!user || !verifyPassword(user, password)) {
    return res.status(401).json({ error: "Those credentials do not match." });
  }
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

app.get("/api/auth/session", (req, res) => {
  return res.json(sessionPayload(req));
});

app.post("/api/auth/pin", (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const pin = String(req.body?.pin || "").trim();
  if (!isValidPin(pin)) {
    return res.status(400).json({ error: "Enter the 4-digit PIN assigned by your bank." });
  }
  if (!userHasPin(user)) {
    return res.status(403).json({
      error: "A Super Admin has not assigned a PIN for this account yet.",
    });
  }
  if (!verifyPin(user, pin)) {
    return res.status(401).json({ error: "That PIN is incorrect." });
  }
  setSessionPinVerified(req.cookies?.[SESSION_COOKIE], true);
  return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
});

app.post("/api/auth/lock", (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  setSessionPinVerified(req.cookies?.[SESSION_COOKIE], false);
  return res.json({ ok: true, pinVerified: false });
});

app.post("/api/staff/session", (req, res) => {
  const role = String(req.body?.role || "") as StaffRole;
  if (!STAFF_ROLES.includes(role)) {
    return res.status(400).json({ error: "Choose a valid staff role." });
  }
  res.cookie(STAFF_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SESSION_MS,
  });
  return res.json({ ok: true, role });
});

app.get("/api/staff/users", (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  return res.json({ users: listBankingUsers() });
});

app.post("/api/staff/users/:userId/pin", (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  const userId = String(req.params.userId || "").trim();
  const pin = String(req.body?.pin || "").trim();
  const result = setUserPin(userId, pin);
  if ("error" in result) {
    const message = typeof result.error === "string" ? result.error : "Unable to set PIN.";
    const status = message.includes("not found") ? 404 : 400;
    return res.status(status).json({ error: message });
  }
  return res.json({ ok: true, user: publicUser(result.user) });
});

app.post("/api/auth/logout", (req, res) => {
  destroySession(req.cookies?.[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

app.post("/api/staff/logout", (_req, res) => {
  res.clearCookie(STAFF_COOKIE, { path: "/" });
  res.clearCookie(STAFF_EMAIL_COOKIE, { path: "/" });
  res.json({ ok: true });
});

app.get("/api/accounts", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  const ledger = getLedger(user.userId);
  res.json({
    accounts: SEED_ACCOUNTS.map((account) => ({
      ...account,
      available: availableBalance(account.id, ledger),
    })),
  });
});

app.get("/api/ledger", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  res.json({ ledger: getLedger(user.userId) });
});

app.get("/api/transactions", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  const accountId = String(req.query.accountId || "");
  const ledger = getLedger(user.userId);
  const transactions = accountId
    ? ledger.transactions.filter((item) => item.accountId === accountId)
    : ledger.transactions;
  res.json({ transactions });
});

app.post("/api/operations", (req, res) => {
  const user = requireUnlockedUser(req, res);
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

app.post("/api/ledger/reset", (req, res) => {
  const user = requireUnlockedUser(req, res);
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
  res.cookie(STAFF_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SESSION_MS,
  });
  res.cookie(STAFF_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SESSION_MS,
  });
  return res.json({ ok: true, role, name: staff.name, email: staff.email });
});

app.post("/api/auth/password", (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!verifyPassword(user, currentPassword)) {
    return res.status(401).json({ error: "Your current password is incorrect." });
  }
  const result = setUserPassword(user.userId, newPassword);
  if ("error" in result) {
    return res.status(400).json({ error: result.error });
  }
  return res.json({ ok: true });
});

app.post("/api/staff/password", async (req, res) => {
  if (!staffSql) {
    return res.status(503).json({ error: "Staff authentication is unavailable." });
  }
  const email = String(req.cookies?.[STAFF_EMAIL_COOKIE] || "").trim().toLowerCase();
  if (!email) return res.status(401).json({ error: "Sign in to change your password." });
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
  await staffSql`
    UPDATE staff_members
    SET password_hash = ${hash}, password_salt = ${salt}
    WHERE id = ${staff.id}
  `;
  return res.json({ ok: true });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Bravera API on http://127.0.0.1:${PORT}`);
  console.log("Bravera API ready");
});
