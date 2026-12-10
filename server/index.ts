import cors from "cors";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import {
  ADMIN_COOKIE, ADMIN_SESSION_MS, authenticateStaff, createAdminSession, destroyAdminSession,
  findStaff, getAdminAudit, getAdminSession, getCardProfiles, getOwner, hasPrivilege, listStaff, publicStaff,
  recordAdminAudit, removeStaff, revokeAllRootSessions, rootConfigured, staffHasCapability, staffHasPermission, staffSessionPayload, updateCardProfile,
  updateStaff, createStaff, assignOwner,
  type AdminPermission, type AdminRole, type CardProfile, type SuperPrivilege,
} from "./admin-store.js";
import { ACCOUNT_BY_ID, SEED_ACCOUNTS } from "./accounts.js";
import { applyOperation, availableBalance, debitAvailable, validateOperation, type BankingOperation } from "./ledger.js";
import {
  SESSION_COOKIE,
  SESSION_MS,
  assignTemporaryPinIfMissing,
  createSession,
  createUser,
  destroySession,
  findUserByLogin,
  getLedger,
  deleteBankingUser,
  isValidPin,
  listBankingUsers,
  publicUser,
  sessionFromToken,
  setLedger,
  setSessionPinVerified,
  setUserPin,
  userFromToken,
  userHasPin,
  verifyPassword,
  verifyPin,
} from "./store.js";

const PORT = Number(process.env.API_PORT || 3001);
const STAFF_CARD_IDS = new Set(["debit-checking", "debit-business", "credit-rewards", "credit-business", "debit-private"]);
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

type StaffContext = { session: NonNullable<ReturnType<typeof getAdminSession>>; root: boolean; staff: NonNullable<ReturnType<typeof findStaff>> | null; actor: string; role: string };

function staffToken(req: Request) {
  return String(req.cookies?.[ADMIN_COOKIE] || "");
}

function staffContext(req: Request): StaffContext | null {
  const token = staffToken(req);
  const session = getAdminSession(token);
  if (!session) return null;
  const root = session.isRoot;
  const staff = root ? null : session.staff || null;
  if (!root && !staff) return null;
  return { session, root, staff, actor: root ? "Environment Super Administrator" : staff!.username, role: root || staff?.superAdmin ? "super_admin" : staff!.role };
}

function requireStaff(req: Request, res: Response) {
  const context = staffContext(req);
  if (!context) { res.status(401).json({ error: "Staff sign-in required." }); return null; }
  return context;
}

function isBodyRecord(value: unknown): value is Record<string, any> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validateCardProfilePatch(value: unknown): { patch?: CardProfile; error?: string } {
  if (!isBodyRecord(value)) return { error: "Provide simulated card details." };
  const allowed = new Set(["label", "product", "holder", "last4", "expires"]);
  const keys = Object.keys(value);
  if (!keys.length || keys.some((key) => !allowed.has(key))) {
    return { error: "Only card label, product, cardholder, display digits, and expiration can be edited. Full card numbers and security codes are not accepted." };
  }
  const patch: CardProfile = {};
  for (const key of keys) {
    const field = value[key];
    if (typeof field !== "string") return { error: "Card detail fields must be text." };
    const text = field.trim();
    if (key === "label" && (text.length < 2 || text.length > 40)) return { error: "Card label must be 2–40 characters." };
    if (key === "product" && (text.length < 2 || text.length > 60)) return { error: "Card product name must be 2–60 characters." };
    if (key === "holder" && (text.length < 2 || text.length > 80)) return { error: "Cardholder name must be 2–80 characters." };
    if (key === "last4" && !/^\d{4}$/.test(text)) return { error: "Display digits must be exactly four digits." };
    if (key === "expires") {
      const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(text);
      if (!match) return { error: "Expiration must use MM/YY format." };
      const expiryYear = 2000 + Number(match[2]);
      const expiryMonth = Number(match[1]);
      const now = new Date();
      if (expiryYear < now.getUTCFullYear() || (expiryYear === now.getUTCFullYear() && expiryMonth < now.getUTCMonth() + 1)) return { error: "Expiration must be in the current or a future month." };
    }
    patch[key as keyof CardProfile] = text;
  }
  return { patch };
}

function requirePrivilege(context: StaffContext, res: Response, privilege: SuperPrivilege) {
  if (hasPrivilege(context.staff, privilege, context.root)) return true;
  res.status(403).json({ error: "Super Administrator privilege required.", required: privilege });
  recordAdminAudit(context.actor, context.role, "Blocked staff action", privilege, { required: privilege });
  return false;
}

function canAccessCustomer(context: StaffContext, userId: string) {
  return context.root || hasPrivilege(context.staff, "allCustomers") || getOwner(userId) === context.staff?.id;
}

function normalizedUsernameExists(username: string) {
  const needle = username.trim().toLowerCase();
  return String(process.env.BRAVERA_STAFF_SUPER_ADMIN_USER || "").trim().toLowerCase() === needle
    || listBankingUsers().some((user) => user.userId.toLowerCase() === needle || user.email.toLowerCase() === needle)
    || listStaff().some((staff) => staff.username.toLowerCase() === needle);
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
  if (normalizedUsernameExists(userId)) return res.status(409).json({ error: "That user ID is already used by a customer or staff account." });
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

const staffLoginAttempts = new Map<string, { count: number; resetAt: number }>();
const STAFF_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const STAFF_LOGIN_MAX_ATTEMPTS = 5;

app.post("/api/staff/session", (req, res) => {
  const attemptKey = `${req.ip || "unknown"}:${String(req.body?.username || "").trim().toLowerCase().slice(0, 80)}`;
  const priorAttempt = staffLoginAttempts.get(attemptKey);
  if (priorAttempt && priorAttempt.resetAt > Date.now() && priorAttempt.count >= STAFF_LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Too many staff sign-in attempts. Try again later." });
  }
  const previous = staffToken(req);
  destroyAdminSession(previous);
  res.clearCookie(ADMIN_COOKIE, EMBEDDED_COOKIE_OPTIONS);
  if (!rootConfigured()) return res.status(503).json({ error: "Staff sign-in is not configured. Set the environment Super Admin username and password first." });
  const identity = authenticateStaff(req.body?.username, req.body?.password);
  if (!identity) {
    const count = priorAttempt && priorAttempt.resetAt > Date.now() ? priorAttempt.count + 1 : 1;
    staffLoginAttempts.set(attemptKey, { count, resetAt: Date.now() + STAFF_LOGIN_WINDOW_MS });
    if (staffLoginAttempts.size > 10_000) {
      for (const [key, entry] of staffLoginAttempts) if (entry.resetAt <= Date.now()) staffLoginAttempts.delete(key);
      while (staffLoginAttempts.size > 10_000) staffLoginAttempts.delete(staffLoginAttempts.keys().next().value!);
    }
    recordAdminAudit("Unknown staff account", "unknown", "Failed staff sign-in", String(req.body?.username || "").slice(0, 80), { ip: req.ip || "unknown", count });
    return res.status(401).json({ error: "Staff username or password was not accepted." });
  }
  staffLoginAttempts.delete(attemptKey);
  const session = createAdminSession(identity);
  res.cookie(ADMIN_COOKIE, session.token, { ...EMBEDDED_COOKIE_OPTIONS, maxAge: ADMIN_SESSION_MS });
  const actor = identity === "root" ? "Environment Super Administrator" : identity.username;
  const role = identity === "root" || identity.superAdmin ? "super_admin" : identity.role;
  recordAdminAudit(actor, role, "Staff sign-in", actor);
  return res.json({ ok: true, staff: identity === "root" ? staffSessionPayload(getAdminSession(session.token)) : publicStaff(identity) });
});

app.get("/api/staff/me", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  return res.json({ staff: staffSessionPayload(context.session) });
});

app.post("/api/staff/logout", (req, res) => {
  const context = staffContext(req);
  if (context) recordAdminAudit(context.actor, context.role, "Staff sign-out", context.actor);
  destroyAdminSession(staffToken(req));
  res.clearCookie(ADMIN_COOKIE, EMBEDDED_COOKIE_OPTIONS);
  return res.json({ ok: true });
});

app.get("/api/staff/users", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  const users = listBankingUsers().filter((user) => canAccessCustomer(context, user.id)).map((user) => ({
    ...user,
    ownerAdminId: getOwner(user.id),
    ownerName: getOwner(user.id) ? findStaff(getOwner(user.id)!)?.fullName || "Staff member" : null,
  }));
  recordAdminAudit(context.actor, context.role, "Viewed customer directory", "sandbox customers", { count: users.length });
  return res.json({ users, simulated: true });
});

app.post("/api/staff/users", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (context.staff?.role === "auditor") {
    recordAdminAudit(context.actor, context.role, "Blocked auditor write attempt", "customer creation");
    return res.status(403).json({ error: "This auditor account has read-only access." });
  }
  if (!staffHasPermission(context.staff, "createCustomers", context.root)) {
    recordAdminAudit(context.actor, context.role, "Blocked customer creation", "sandbox customer", { permission: "createCustomers" });
    return res.status(403).json({ error: "You do not have permission to create customer profiles." });
  }
  if (!isBodyRecord(req.body)) return res.status(400).json({ error: "Provide customer details." });
  const first = typeof req.body.first === "string" ? req.body.first.trim() : "";
  const last = typeof req.body.last === "string" ? req.body.last.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const userId = (typeof req.body.userId === "string" && req.body.userId.trim() ? req.body.userId.trim() : email.split("@")[0]).toLowerCase();
  if (!first || !last || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email) || password.length < 8 || !/^[a-z0-9._-]{4,32}$/.test(userId)) {
    return res.status(400).json({ error: "Enter a first and last name, valid email, username (4–32 valid characters), and password of at least 8 characters." });
  }
  if (normalizedUsernameExists(userId)) return res.status(409).json({ error: "That username is already used by a customer or staff account." });
  let ownerId: string | null = context.root ? null : context.staff!.id;
  if (req.body.ownerAdminId !== undefined) {
    if (!hasPrivilege(context.staff, "assignOwners", context.root)) return requirePrivilege(context, res, "assignOwners");
    ownerId = req.body.ownerAdminId === null || req.body.ownerAdminId === "" ? null : String(req.body.ownerAdminId);
    if (ownerId) {
      const owner = findStaff(ownerId);
      if (!owner || !owner.active) return res.status(400).json({ error: "Choose an active staff account as the customer owner." });
    }
  }
  const created = createUser({ userId, password, first, last, email });
  if ("error" in created) return res.status(409).json({ error: created.error });
  try {
    assignOwner(created.user.id, ownerId, { actor: context.actor, role: context.role }, "Created customer profile");
  } catch {
    deleteBankingUser(created.user.userId);
    return res.status(503).json({ error: "Could not safely save ownership for the new customer; no profile was retained." });
  }
  return res.status(201).json({ user: publicUser(created.user), customerId: created.user.id, ownerAdminId: ownerId, initialPin: created.initialPin, simulated: true });
});

app.get("/api/staff/users/:userId/ledger", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  const user = findUserByLogin(String(req.params.userId || ""));
  if (!staffHasCapability(context.staff, "manageAccounts", context.root) || !user || !canAccessCustomer(context, user.id)) {
    recordAdminAudit(context.actor, context.role, "Blocked customer ledger access", String(req.params.userId || ""));
    return res.status(404).json({ error: "Customer not found." });
  }
  const ledger = getLedger(user.userId);
  const accounts = SEED_ACCOUNTS.map((account) => ({
    id: account.id, name: account.name, kind: account.kind, type: account.type,
    last4: account.number,
    balance: Math.round((account.balance + (ledger.adjustments[account.id] || 0)) * 100) / 100,
  }));
  const sortedTransactions = [...ledger.transactions].sort((a, b) => b.date.localeCompare(a.date));
  recordAdminAudit(context.actor, context.role, "Viewed customer ledger", user.userId, { transactions: sortedTransactions.length });
  return res.json({
    user: { ...publicUser(user), id: user.id, ownerAdminId: getOwner(user.id) }, accounts,
    transactions: sortedTransactions.slice(0, 50), transactionCount: sortedTransactions.length, simulated: true,
  });
});

app.get("/api/staff/users/:userId/cards", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  const user = findUserByLogin(String(req.params.userId || ""));
  if (!staffHasCapability(context.staff, "manageAccounts", context.root) || !user || !canAccessCustomer(context, user.id)) {
    recordAdminAudit(context.actor, context.role, "Blocked card details access", String(req.params.userId || ""));
    return res.status(404).json({ error: "Customer not found." });
  }
  recordAdminAudit(context.actor, context.role, "Viewed simulated card details", user.id);
  return res.json({ user: publicUser(user), cardProfiles: getCardProfiles(user.userId), simulated: true });
});

app.patch("/api/staff/users/:userId/cards/:cardId", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  const user = findUserByLogin(String(req.params.userId || ""));
  const cardId = String(req.params.cardId || "");
  if (!staffHasCapability(context.staff, "manageAccounts", context.root)) {
    recordAdminAudit(context.actor, context.role, "Blocked card detail update", cardId);
    return res.status(403).json({ error: "You do not have permission to manage account and card details." });
  }
  if (!user || !canAccessCustomer(context, user.id)) {
    recordAdminAudit(context.actor, context.role, "Blocked card detail update", String(req.params.userId || ""));
    return res.status(404).json({ error: "Customer not found." });
  }
  if (!STAFF_CARD_IDS.has(cardId)) return res.status(404).json({ error: "Card not found." });
  const validation = validateCardProfilePatch(req.body);
  if (!validation.patch) return res.status(400).json({ error: validation.error || "Invalid card details." });
  try {
    const profile = updateCardProfile(user.userId, cardId, validation.patch, { actor: context.actor, role: context.role });
    return res.json({ ok: true, profile, simulated: true });
  } catch {
    return res.status(503).json({ error: "Card details and their audit record could not be saved." });
  }
});

app.post("/api/staff/users/:userId/pin", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  const userId = String(req.params.userId || "").trim();
  if (context.staff?.role === "auditor") {
    recordAdminAudit(context.actor, context.role, "Blocked auditor write attempt", userId, { endpoint: req.path });
    return res.status(403).json({ error: "This auditor account has read-only access." });
  }
  const customer = findUserByLogin(userId);
  if (!customer || !canAccessCustomer(context, customer.id)) {
    recordAdminAudit(context.actor, context.role, "Blocked customer PIN access", userId);
    return res.status(404).json({ error: "Customer not found." });
  }
  if (!staffHasCapability(context.staff, "setCustomerPin", context.root)) {
    recordAdminAudit(context.actor, context.role, "Blocked customer PIN assignment", customer.id);
    return res.status(403).json({ error: "You do not have permission to assign customer PINs." });
  }
  const pin = String(req.body?.pin || "").trim();
  const result = setUserPin(customer.userId, pin);
  if ("error" in result && typeof result.error === "string") {
    const status = result.error.includes("not found") ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  recordAdminAudit(context.actor, context.role, "Assigned customer PIN", customer.id);
  return res.json({ ok: true, user: publicUser(result.user) });
});

app.get("/api/staff/admins", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!hasPrivilege(context.staff, "manageStaff", context.root) && !hasPrivilege(context.staff, "assignOwners", context.root)) return requirePrivilege(context, res, "manageStaff");
  recordAdminAudit(context.actor, context.role, "Viewed staff directory", "staff accounts");
  return res.json({ admins: listStaff() });
});

app.post("/api/staff/admins", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!requirePrivilege(context, res, "manageStaff")) return;
  if (!isBodyRecord(req.body)) return res.status(400).json({ error: "Provide staff account details." });
  const superRequested = req.body?.superAdmin === true || (req.body?.superPrivileges && Object.values(req.body.superPrivileges).some((value: unknown) => value === true));
  if (superRequested && !context.root) return res.status(403).json({ error: "Only the environment root may grant Super Administrator access." });
  const requestedUsername = String(req.body?.username || "").trim().toLowerCase();
  if (listBankingUsers().some((user) => user.userId.toLowerCase() === requestedUsername || user.email.toLowerCase() === requestedUsername)) return res.status(409).json({ error: "That username is already used by a customer profile." });
  const created = createStaff({ ...req.body, role: req.body?.role as AdminRole } as Parameters<typeof createStaff>[0], { actor: context.actor, role: context.role });
  if ("error" in created) return res.status(400).json({ error: created.error });
  return res.status(201).json({ admin: publicStaff(created.staff) });
});

app.patch("/api/staff/admins/:staffId", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!requirePrivilege(context, res, "manageStaff")) return;
  if (!isBodyRecord(req.body)) return res.status(400).json({ error: "Provide staff account changes." });
  const target = findStaff(String(req.params.staffId));
  if (!target) return res.status(404).json({ error: "Staff account not found." });
  if (typeof req.body.username === "string") {
    const username = req.body.username.trim().toLowerCase();
    if (listBankingUsers().some((user) => user.userId.toLowerCase() === username || user.email.toLowerCase() === username)) return res.status(409).json({ error: "That username is already used by a customer profile." });
  }
  const changesSuper = req.body?.superAdmin !== undefined || req.body?.superPrivileges !== undefined;
  if ((target.superAdmin || Object.values(target.superPrivileges).some(Boolean)) && !context.root) return res.status(403).json({ error: "Only the environment root may manage a Super Administrator account." });
  if (changesSuper && !context.root) return res.status(403).json({ error: "Only the environment root may grant or change Super Administrator access." });
  if (!context.root && target.id === context.staff?.id) return res.status(403).json({ error: "Staff cannot change their own role, status, permissions, or access." });
  const updated = updateStaff(target.id, req.body, { actor: context.actor, role: context.role });
  if ("error" in updated) return res.status(400).json({ error: updated.error });
  return res.json({ admin: publicStaff(updated.staff) });
});

app.delete("/api/staff/admins/:staffId", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!requirePrivilege(context, res, "manageStaff")) return;
  const target = findStaff(String(req.params.staffId));
  if (!target) return res.status(404).json({ error: "Staff account not found." });
  if ((target.superAdmin || Object.values(target.superPrivileges).some(Boolean)) && !context.root) return res.status(403).json({ error: "Only the environment root may remove a Super Administrator account." });
  if (!context.root && target.id === context.staff?.id) return res.status(403).json({ error: "Staff cannot remove their own account." });
  const removed = removeStaff(target.id, { actor: context.actor, role: context.role });
  if ("error" in removed) return res.status(409).json({ error: removed.error });
  return res.json({ ok: true });
});

app.put("/api/staff/users/:userId/owner", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!requirePrivilege(context, res, "assignOwners")) return;
  const user = findUserByLogin(String(req.params.userId || ""));
  if (!user) return res.status(404).json({ error: "Customer not found." });
  const ownerId = req.body?.ownerAdminId === null ? null : String(req.body?.ownerAdminId || "");
  if (ownerId) {
    const owner = findStaff(ownerId);
    if (!owner || !owner.active) return res.status(400).json({ error: "Choose an active staff account as the customer owner." });
  }
  assignOwner(user.id, ownerId || null, { actor: context.actor, role: context.role });
  return res.json({ ok: true, ownerAdminId: ownerId || null });
});

app.post("/api/staff/revoke-all-sessions", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!context.root) {
    recordAdminAudit(context.actor, context.role, "Blocked root session revocation", "staff sessions");
    return res.status(403).json({ error: "Only the environment root can revoke all Super Administrator sessions." });
  }
  const revoked = revokeAllRootSessions();
  const session = createAdminSession("root");
  try {
    recordAdminAudit(context.actor, context.role, "Revoked all Super Administrator sessions", "staff sessions", { revoked });
  } catch {
    destroyAdminSession(session.token);
    return res.status(503).json({ error: "Could not record the session revocation event. Sign in again." });
  }
  res.cookie(ADMIN_COOKIE, session.token, { ...EMBEDDED_COOKIE_OPTIONS, maxAge: ADMIN_SESSION_MS });
  return res.json({ ok: true, revoked });
});

app.get("/api/staff/audit", (req, res) => {
  const context = requireStaff(req, res);
  if (!context) return;
  if (!requirePrivilege(context, res, "fullAudit")) return;
  recordAdminAudit(context.actor, context.role, "Viewed audit trail", "staff audit");
  return res.json({ audit: getAdminAudit(Number(req.query.limit) || 500), simulated: true });
});

app.post("/api/auth/logout", (req, res) => {
  destroySession(sessionTokenFromRequest(req));
  res.clearCookie(SESSION_COOKIE, EMBEDDED_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.get("/api/cards", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  return res.json({ cardProfiles: getCardProfiles(user.userId), simulated: true });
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

app.post("/api/transactions/:transactionId/cancel-zelle", (req, res) => {
  const user = requireUnlockedUser(req, res);
  if (!user) return;
  const transactionId = String(req.params.transactionId || "");
  const ledger = getLedger(user.userId);
  const transaction = ledger.transactions.find((item) => item.id === transactionId);
  if (!transaction) return res.status(404).json({ error: "Transaction not found." });
  if (transaction.status === "Cancelled" && !transaction.cancellableZelle) {
    return res.json({ ok: true, duplicate: true, ledger });
  }
  if (transaction.category !== "Zelle®" || transaction.status !== "Pending" || !transaction.cancellableZelle) {
    return res.status(400).json({ error: "Only a pending sandbox Zelle payment can be cancelled." });
  }
  const adjustments = { ...ledger.adjustments };
  adjustments[transaction.accountId] = Math.round(((adjustments[transaction.accountId] || 0) + Math.abs(transaction.amount)) * 100) / 100;
  const next = {
    adjustments,
    transactions: ledger.transactions.map((item) => item.id === transactionId
      ? { ...item, status: "Cancelled" as const, cancellableZelle: false, description: `${item.description} • CANCELLED & REFUNDED` }
      : item),
  };
  setLedger(user.userId, next);
  return res.json({ ok: true, ledger: next });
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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Bravera API listening on port ${PORT}`);
  console.log("Login: michael.anderson / bravera2024");
});
