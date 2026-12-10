import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { ACCOUNT_BY_ID, SEED_ACCOUNTS } from "./accounts.js";
import { applyOperation, availableBalance, debitAvailable, validateOperation, type BankingOperation } from "./ledger.js";
import {
  SESSION_COOKIE,
  SESSION_MS,
  STAFF_COOKIE,
  assignTemporaryPinIfMissing,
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
  setUserPin,
  userFromToken,
  userHasPin,
  verifyPassword,
  verifyPin,
  type StaffRole,
} from "./store.js";

const PORT = Number(process.env.API_PORT || 3001);
const app = express();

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

function sessionTokenFromRequest(req: Request) {
  const authorization = String(req.headers.authorization || "");
  const bearer = authorization.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  return bearer || req.cookies?.[SESSION_COOKIE];
}

function currentUser(req: Request) {
  return userFromToken(sessionTokenFromRequest(req));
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
  const session = sessionFromToken(sessionTokenFromRequest(req));
  if (!session?.pinVerified) {
    res.status(403).json({ error: "Enter your PIN to continue." });
    return null;
  }
  return user;
}

const EMBEDDED_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "none" as const,
  secure: true,
  partitioned: true,
  path: "/",
};

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    ...EMBEDDED_COOKIE_OPTIONS,
    maxAge: SESSION_MS,
  });
}

const STAFF_ROLES: StaffRole[] = ["super_admin", "compliance", "teller"];

const STAFF_SESSIONS = new Map<string, { role: StaffRole; expiresAt: number }>();

function staffRoleFromCookie(req: Request): StaffRole | null {
  const token = String(req.cookies?.[STAFF_COOKIE] || "");
  const session = STAFF_SESSIONS.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    STAFF_SESSIONS.delete(token);
    return null;
  }
  return session.role;
}

function validStaffSecret(role: StaffRole, provided: unknown) {
  const expected = process.env[`BRAVERA_STAFF_${role.toUpperCase()}_SECRET`] || "";
  if (!expected || typeof provided !== "string") return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

function requireSuperAdmin(req: Request, res: Response) {
  if (staffRoleFromCookie(req) !== "super_admin") {
    res.status(403).json({ error: "Only a Super Admin can access this staff endpoint." });
    return false;
  }
  return true;
}

function sessionPayload(req: Request) {
  const user = currentUser(req);
  if (!user) return { signedIn: false, pinVerified: false, user: null };
  const session = sessionFromToken(sessionTokenFromRequest(req));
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
    message: "Bravera interactive banking sandbox API. No live banking or payment rails are connected.",
    simulated: true,
    externalPaymentRails: false,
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
    return res.status(401).json({
      error: "Those credentials do not match. Try michael.anderson / bravera2024.",
    });
  }
  const initialPin = assignTemporaryPinIfMissing(user);
  const session = createSession(user.userId);
  setSessionCookie(res, session.token);
  return res.json({
    ok: true,
    pinVerified: false,
    accessToken: session.token,
    user: publicUser(user),
    ...(initialPin ? { initialPin } : {}),
  });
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
    accessToken: session.token,
    user: publicUser(created.user),
    initialPin: created.initialPin,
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
  setSessionPinVerified(sessionTokenFromRequest(req), true);
  return res.json({ ok: true, pinVerified: true, user: publicUser(user) });
});

app.post("/api/auth/lock", (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  setSessionPinVerified(sessionTokenFromRequest(req), false);
  return res.json({ ok: true, pinVerified: false });
});

app.post("/api/staff/session", (req, res) => {
  const previousToken = String(req.cookies?.[STAFF_COOKIE] || "");
  STAFF_SESSIONS.delete(previousToken);
  res.clearCookie(STAFF_COOKIE, EMBEDDED_COOKIE_OPTIONS);
  const role = String(req.body?.role || "") as StaffRole;
  if (!STAFF_ROLES.includes(role)) {
    return res.status(400).json({ error: "Choose a valid staff role." });
  }
  if (!process.env[`BRAVERA_STAFF_${role.toUpperCase()}_SECRET`]) {
    return res.status(503).json({ error: `Staff access is not configured for ${role.replace("_", " ")}.` });
  }
  if (!validStaffSecret(role, req.body?.secret)) {
    return res.status(401).json({ error: "Staff credentials were not accepted." });
  }
  const token = randomBytes(32).toString("hex");
  STAFF_SESSIONS.set(token, { role, expiresAt: Date.now() + SESSION_MS });
  res.cookie(STAFF_COOKIE, token, {
    ...EMBEDDED_COOKIE_OPTIONS,
    maxAge: SESSION_MS,
  });
  return res.json({ ok: true, role });
});

app.post("/api/staff/logout", (req, res) => {
  STAFF_SESSIONS.delete(String(req.cookies?.[STAFF_COOKIE] || ""));
  res.clearCookie(STAFF_COOKIE, EMBEDDED_COOKIE_OPTIONS);
  return res.json({ ok: true });
});

app.get("/api/staff/users", (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  return res.json({ users: listBankingUsers() });
});

app.get("/api/staff/users/:userId/ledger", (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  const user = findUserByLogin(String(req.params.userId || ""));
  if (!user) return res.status(404).json({ error: "Customer not found." });
  const ledger = getLedger(user.userId);
  const accounts = SEED_ACCOUNTS.map((account) => ({
    id: account.id,
    name: account.name,
    kind: account.kind,
    type: account.type,
    last4: account.number,
    balance: Math.round((account.balance + (ledger.adjustments[account.id] || 0)) * 100) / 100,
  }));
  const sortedTransactions = [...ledger.transactions].sort((a, b) => b.date.localeCompare(a.date));
  return res.json({
    user: publicUser(user),
    accounts,
    transactions: sortedTransactions.slice(0, 50),
    transactionCount: sortedTransactions.length,
    simulated: true,
  });
});

app.post("/api/staff/users/:userId/pin",  (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  const userId = String(req.params.userId || "").trim();
  const pin = String(req.body?.pin || "").trim();
  const result = setUserPin(userId, pin);
  if ("error" in result && typeof result.error === "string") {
    const status = result.error.includes("not found") ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  return res.json({ ok: true, user: publicUser(result.user) });
});

app.post("/api/auth/logout", (req, res) => {
  destroySession(sessionTokenFromRequest(req));
  res.clearCookie(SESSION_COOKIE, EMBEDDED_COOKIE_OPTIONS);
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
  const operation = {
    ...req.body,
    reference: String(req.body?.reference || `BRV-${Date.now()}`),
  } as BankingOperation;
  const ledger = getLedger(user.userId);
  const error = validateOperation(operation, ledger);
  if (error) return res.status(400).json({ error });
  // The client may retry after a timeout. A reference is an idempotency key so
  // retries return the committed ledger rather than posting the transfer twice.
  if (ledger.transactions.some((transaction) => transaction.reference === operation.reference)) {
    return res.json({ ok: true, duplicate: true, ledger });
  }
  if (operation.kind !== "deposit" && debitAvailable(operation.sourceId, ledger) < operation.amount) {
    return res.status(400).json({ error: "Insufficient available funds or credit." });
  }
  if (operation.destinationId) {
    const destination = ACCOUNT_BY_ID[operation.destinationId];
    if ((destination.kind === "credit" || destination.kind === "loan") &&
      operation.amount > availableBalance(destination.id, ledger)) {
      return res.status(400).json({ error: `Payment cannot exceed the current ${destination.name} balance.` });
    }
  }
  const next = applyOperation(ledger, operation);
  setLedger(user.userId, next);
  res.json({ ok: true, ledger: next });
});

app.post("/api/ledger/reset", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  res.json({ ok: true, ledger: resetLedger(user.userId) });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Bravera API listening on port ${PORT}`);
  console.log("Login: michael.anderson / bravera2024");
});
