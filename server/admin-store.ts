import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = process.env.BRAVERA_ADMIN_STORE_PATH || path.join(ROOT, "data", "admin-store.json");
export const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
export const ADMIN_COOKIE = "bravera_staff";

export const SUPER_PRIVILEGES = [
  "allCustomers", "manageStaff", "promoteCustomers", "assignOwners", "overdraft",
  "manageSettings", "backupRestore", "batchEngines", "fullAudit",
] as const;
export type SuperPrivilege = typeof SUPER_PRIVILEGES[number];
export type SuperPrivileges = Record<SuperPrivilege, boolean>;
export type AdminRole = "admin" | "auditor";
export type AdminPermission = "createCustomers" | "generateActivity" | "sendMessages";
export type AdminCapability =
  | "manageAccounts" | "managePayments" | "editLedger" | "customerAccess"
  | "manageDisputes" | "manageNotices" | "impersonate" | "setCustomerPin";

const DEFAULT_SUPER: SuperPrivileges = Object.fromEntries(SUPER_PRIVILEGES.map((key) => [key, false])) as SuperPrivileges;
const PERMISSIONS: AdminPermission[] = ["createCustomers", "generateActivity", "sendMessages"];
const CAPABILITIES: AdminCapability[] = ["manageAccounts", "managePayments", "editLedger", "customerAccess", "manageDisputes", "manageNotices", "impersonate", "setCustomerPin"];

export type StaffRecord = {
  id: string;
  username: string;
  fullName: string;
  role: AdminRole;
  active: boolean;
  passwordHash: string;
  salt: string;
  sessionVersion: number;
  permissions: Record<AdminPermission, boolean>;
  capabilities: Record<AdminCapability, boolean>;
  superAdmin: boolean;
  superPrivileges: SuperPrivileges;
  createdAt: string;
  updatedAt: string;
};

type AuditRecord = { id: string; actor: string; role: string; action: string; target: string; details: Record<string, unknown>; at: string };
export type CardProfile = { label?: string; product?: string; holder?: string; last4?: string; expires?: string };
type AdminStore = { staff: StaffRecord[]; owners: Record<string, string>; audit: AuditRecord[]; cardProfiles: Record<string, Record<string, CardProfile>> };
export type StaffSession = { token: string; staffId: string; isRoot: boolean; expiresAt: number; sessionVersion: number };
export type ResolvedAdminSession = StaffSession & { staff: StaffRecord | null };

const sessions = new Map<string, StaffSession>();
const rootId = "__bravera_root__";
const empty = (): AdminStore => ({ staff: [], owners: {}, audit: [], cardProfiles: {} });

function load(): AdminStore {
  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, "utf8")) as Partial<AdminStore>;
    return {
      staff: Array.isArray(parsed.staff) ? parsed.staff : [],
      owners: parsed.owners && typeof parsed.owners === "object" ? parsed.owners : {},
      audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      cardProfiles: parsed.cardProfiles && typeof parsed.cardProfiles === "object" && !Array.isArray(parsed.cardProfiles) ? parsed.cardProfiles : {},
    };
  } catch { return empty(); }
}
let state = load();
function commit(next: AdminStore) {
  mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  const tmp = `${STORE_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, STORE_PATH);
  state = next;
}
function now() { return new Date().toISOString(); }
function hash(password: string, salt: string) { return scryptSync(password, salt, 64).toString("hex"); }
function passwordRecord(password: string) { const salt = randomBytes(16).toString("hex"); return { salt, passwordHash: hash(password, salt) }; }
function sameSecret(expected: string, provided: unknown) {
  if (typeof provided !== "string") return false;
  const a = Buffer.from(expected); const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}
function normalizedUser(value: unknown) { return typeof value === "string" ? value.trim().toLowerCase() : ""; }
function normalizeSuper(value: Partial<SuperPrivileges> = {}): SuperPrivileges {
  return Object.fromEntries(SUPER_PRIVILEGES.map((key) => [key, value[key] === true])) as SuperPrivileges;
}
export function effectiveSuperPrivileges(staff?: StaffRecord | null): SuperPrivileges {
  if (!staff) return Object.fromEntries(SUPER_PRIVILEGES.map((key) => [key, true])) as SuperPrivileges;
  if (staff.role === "auditor") return { ...DEFAULT_SUPER };
  if (staff.superAdmin) return Object.fromEntries(SUPER_PRIVILEGES.map((key) => [key, true])) as SuperPrivileges;
  return normalizeSuper(staff.superPrivileges);
}
export function isRootCredentials(username: unknown, password: unknown) {
  const expectedUser = process.env.BRAVERA_STAFF_SUPER_ADMIN_USER || "";
  const expectedPassword = process.env.BRAVERA_STAFF_SUPER_ADMIN_PASSWORD || "";
  return Boolean(expectedUser && expectedPassword)
    && sameSecret(normalizedUser(expectedUser), normalizedUser(username))
    && sameSecret(expectedPassword, password);
}
export function rootConfigured() {
  return Boolean(process.env.BRAVERA_STAFF_SUPER_ADMIN_USER && process.env.BRAVERA_STAFF_SUPER_ADMIN_PASSWORD);
}
export function authenticateStaff(username: unknown, password: unknown): StaffRecord | "root" | null {
  if (isRootCredentials(username, password)) return "root";
  const normalized = normalizedUser(username);
  const staff = state.staff.find((record) => record.username === normalized);
  if (!staff || !staff.active || typeof password !== "string") return null;
  const actual = Buffer.from(hash(password, staff.salt), "hex");
  const expected = Buffer.from(staff.passwordHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? staff : null;
}
export function createAdminSession(identity: StaffRecord | "root") {
  const token = randomBytes(32).toString("hex");
  const session: StaffSession = {
    token, staffId: identity === "root" ? rootId : identity.id,
    isRoot: identity === "root", expiresAt: Date.now() + ADMIN_SESSION_MS,
    sessionVersion: identity === "root" ? 0 : identity.sessionVersion,
  };
  sessions.set(token, session);
  return session;
}
export function getAdminSession(token: unknown): ResolvedAdminSession | null {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) { sessions.delete(token); return null; }
  if (!session.isRoot) {
    const staff = state.staff.find((item) => item.id === session.staffId);
    if (!staff || !staff.active || staff.sessionVersion !== session.sessionVersion) { sessions.delete(token); return null; }
    return { ...session, staff };
  }
  return { ...session, staff: null };
}
export function destroyAdminSession(token: unknown) { if (typeof token === "string") sessions.delete(token); }
export function invalidateStaffSessions(staffId: string) {
  for (const [token, session] of sessions) if (session.staffId === staffId) sessions.delete(token);
}
export function revokeAllRootSessions() {
  let revoked = 0;
  for (const [token, session] of sessions) {
    if (!session.isRoot) continue;
    sessions.delete(token);
    revoked += 1;
  }
  return revoked;
}
export function publicStaff(staff: StaffRecord) {
  const { passwordHash: _hash, salt: _salt, ...safe } = staff;
  return { ...safe, superPrivileges: effectiveSuperPrivileges(staff) };
}
export function listStaff() { return state.staff.map(publicStaff); }
export function findStaff(id: string) { return state.staff.find((staff) => staff.id === id) || null; }
export function hasPrivilege(staff: StaffRecord | null, key: SuperPrivilege, root = false) {
  return root || effectiveSuperPrivileges(staff)[key];
}
export function getOwner(userId: string) { return state.owners[userId] || null; }
export function getCardProfiles(userId: string) { return { ...(state.cardProfiles[userId] || {}) }; }
export type AuditContext = { actor: string; role: string };
export function updateCardProfile(userId: string, cardId: string, patch: CardProfile, context: AuditContext) {
  const customerProfiles = state.cardProfiles[userId] || {};
  const before = customerProfiles[cardId] || {};
  const profile = { ...before, ...patch };
  const audit = auditEntries(state.audit, context.actor, context.role, "Updated simulated card details", `${userId}:${cardId}`, { before, after: profile });
  commit({
    ...state,
    cardProfiles: { ...state.cardProfiles, [userId]: { ...customerProfiles, [cardId]: profile } },
    audit,
  });
  return profile;
}
export function assignOwner(userId: string, staffId: string | null, context?: AuditContext, action = "Assigned customer owner") {
  const owners = { ...state.owners };
  if (staffId === null) delete owners[userId]; else owners[userId] = staffId;
  const audit = context ? auditEntries(state.audit, context.actor, context.role, action, userId, { ownerAdminId: staffId }) : state.audit;
  commit({ ...state, owners, audit });
}
function auditEntries(current: AuditRecord[], actor: string, role: string, action: string, target: string, details: Record<string, unknown> = {}) {
  const entries = [...current, { id: `audit-${randomBytes(10).toString("hex")}`, actor, role, action, target, details, at: now() }];
  return entries.slice(-10_000);
}
export function recordAdminAudit(actor: string, role: string, action: string, target: string, details: Record<string, unknown> = {}) {
  commit({ ...state, audit: auditEntries(state.audit, actor, role, action, target, details) });
}
export function getAdminAudit(limit = 500) { return state.audit.slice(-Math.max(1, Math.min(limit, 5000))).reverse(); }
export function createStaff(input: {
  username: string; fullName: string; password: string; role: AdminRole;
  permissions?: Partial<Record<AdminPermission, boolean>>;
  capabilities?: Partial<Record<AdminCapability, boolean>>;
  superAdmin?: boolean; superPrivileges?: Partial<SuperPrivileges>;
}, context?: AuditContext) {
  if (!input || typeof input !== "object") return { error: "Provide staff account details." } as const;
  const username = normalizedUser(input.username);
  if (!/^[a-z0-9._-]{4,32}$/.test(username)) return { error: "Username must be 4–32 letters, numbers, dots, underscores or hyphens." } as const;
  if (typeof input.fullName !== "string" || !input.fullName.trim()) return { error: "Enter the staff member's full name." } as const;
  if (typeof input.password !== "string" || input.password.length < 10) return { error: "Staff passwords must be at least 10 characters." } as const;
  if (!(["admin", "auditor"] as string[]).includes(input.role)) return { error: "Choose admin or auditor role." } as const;
  if (state.staff.some((item) => item.username === username) || normalizedUser(process.env.BRAVERA_STAFF_SUPER_ADMIN_USER) === username) return { error: "That staff username is already in use." } as const;
  const privilegeKeys = input.superPrivileges ? Object.keys(input.superPrivileges) : [];
  if (privilegeKeys.some((key) => !SUPER_PRIVILEGES.includes(key as SuperPrivilege)) || privilegeKeys.some((key) => typeof input.superPrivileges?.[key as SuperPrivilege] !== "boolean")) return { error: "Invalid Super Administrator privilege." } as const;
  const superPrivileges = normalizeSuper(input.superPrivileges);
  const superAdmin = input.superAdmin === true;
  if (input.role === "auditor" && (superAdmin || Object.values(superPrivileges).some(Boolean))) return { error: "Auditors cannot hold Super Administrator access." } as const;
  const credentials = passwordRecord(input.password);
  const staff: StaffRecord = {
    id: `staff-${randomBytes(12).toString("hex")}`, username, fullName: input.fullName.trim(), role: input.role,
    active: true, ...credentials, sessionVersion: 1,
    permissions: Object.fromEntries(PERMISSIONS.map((key) => [key, input.permissions?.[key] !== undefined ? input.role === "admin" && input.permissions[key] === true : input.role === "admin" && key === "createCustomers"])) as StaffRecord["permissions"],
    capabilities: Object.fromEntries(CAPABILITIES.map((key) => [key, input.capabilities?.[key] !== undefined ? input.role === "admin" && input.capabilities[key] === true : input.role === "admin" && key !== "setCustomerPin"])) as StaffRecord["capabilities"],
    superAdmin, superPrivileges, createdAt: now(), updatedAt: now(),
  };
  const audit = context ? auditEntries(state.audit, context.actor, context.role, superAdmin || Object.values(superPrivileges).some(Boolean) ? "Granted staff Super Administrator access" : "Created staff account", staff.id, { username: staff.username, role: staff.role }) : state.audit;
  commit({ ...state, staff: [...state.staff, staff], audit });
  return { staff } as const;
}
export function updateStaff(id: string, patch: {
  fullName?: string; username?: string; role?: AdminRole; active?: boolean; password?: string;
  permissions?: Partial<Record<AdminPermission, boolean>>;
  capabilities?: Partial<Record<AdminCapability, boolean>>;
  superAdmin?: boolean; superPrivileges?: Partial<SuperPrivileges>;
}, context?: AuditContext) {
  const staff = findStaff(id);
  if (!staff) return { error: "Staff account not found." } as const;
  const updated = { ...staff };
  if (patch.username !== undefined) {
    const username = normalizedUser(patch.username);
    if (!/^[a-z0-9._-]{4,32}$/.test(username) || (normalizedUser(process.env.BRAVERA_STAFF_SUPER_ADMIN_USER) === username) || state.staff.some((item) => item.id !== id && item.username === username)) return { error: "Choose a unique valid staff username." } as const;
    updated.username = username;
  }
  if (patch.fullName !== undefined) { if (typeof patch.fullName !== "string" || !patch.fullName.trim()) return { error: "Full name is required." } as const; updated.fullName = patch.fullName.trim(); }
  if (patch.role !== undefined) { if (patch.role !== "admin" && patch.role !== "auditor") return { error: "Choose admin or auditor role." } as const; updated.role = patch.role; }
  if (patch.active !== undefined) { if (typeof patch.active !== "boolean") return { error: "Active status must be true or false." } as const; updated.active = patch.active; }
  if (patch.password !== undefined) { if (typeof patch.password !== "string" || patch.password.length < 10) return { error: "Staff passwords must be at least 10 characters." } as const; Object.assign(updated, passwordRecord(patch.password)); }
  for (const key of PERMISSIONS) if (patch.permissions?.[key] !== undefined) updated.permissions[key] = patch.permissions[key] === true;
  for (const key of CAPABILITIES) if (patch.capabilities?.[key] !== undefined) updated.capabilities[key] = patch.capabilities[key] === true;
  const touchesSuper = patch.superAdmin !== undefined || patch.superPrivileges !== undefined;
  if (patch.superAdmin !== undefined) updated.superAdmin = patch.superAdmin === true;
  if (patch.superPrivileges !== undefined) {
    if (Object.keys(patch.superPrivileges).some((key) => !SUPER_PRIVILEGES.includes(key as SuperPrivilege)) || Object.values(patch.superPrivileges).some((value) => typeof value !== "boolean")) return { error: "Invalid Super Administrator privilege." } as const;
    updated.superPrivileges = normalizeSuper(patch.superPrivileges);
  }
  if (updated.role === "auditor" && (updated.superAdmin || Object.values(updated.superPrivileges).some(Boolean))) {
    if (patch.role === "auditor" && !touchesSuper) { updated.superAdmin = false; updated.superPrivileges = { ...DEFAULT_SUPER }; }
    else return { error: "Auditors cannot hold Super Administrator access." } as const;
  }
  if (updated.role === "auditor") {
    updated.permissions = Object.fromEntries(PERMISSIONS.map((key) => [key, false])) as StaffRecord["permissions"];
    updated.capabilities = Object.fromEntries(CAPABILITIES.map((key) => [key, false])) as StaffRecord["capabilities"];
  }
  updated.updatedAt = now();
  updated.sessionVersion += 1;
  const nextStaff = state.staff.map((item) => item.id === id ? updated : item);
  const superAccessChanged = touchesSuper || (patch.role === "auditor" && (staff.superAdmin || Object.values(staff.superPrivileges).some(Boolean)));
  const nextAudit = context ? auditEntries(state.audit, context.actor, context.role, superAccessChanged ? "Changed staff Super Administrator access" : "Staff record changed", id, {
    username: updated.username,
    before: { role: staff.role, active: staff.active, superAdmin: staff.superAdmin, superPrivileges: effectiveSuperPrivileges(staff) },
    after: { role: updated.role, active: updated.active, superAdmin: updated.superAdmin, superPrivileges: effectiveSuperPrivileges(updated) },
  }) : state.audit;
  commit({ ...state, staff: nextStaff, audit: nextAudit });
  invalidateStaffSessions(id);
  return { staff: updated } as const;
}
export function removeStaff(id: string, context?: AuditContext) {
  const staff = findStaff(id);
  if (!staff) return { error: "Staff account not found." } as const;
  if (Object.values(state.owners).includes(id)) return { error: "Reassign this staff member's customers before removing the account." } as const;
  const nextStaff = state.staff.filter((item) => item.id !== id);
  const nextAudit = context ? auditEntries(state.audit, context.actor, context.role, "Staff account removed", id, { username: staff.username }) : state.audit;
  commit({ ...state, staff: nextStaff, audit: nextAudit });
  invalidateStaffSessions(id);
  return { staff } as const;
}
export function staffHasPermission(staff: StaffRecord | null, key: AdminPermission, root = false) {
  return root || Boolean(staff && staff.role === "admin" && (staff.superAdmin || staff.permissions[key]));
}
export function staffHasCapability(staff: StaffRecord | null, key: AdminCapability, root = false) {
  return root || Boolean(staff && staff.role === "admin" && (staff.superAdmin || staff.capabilities[key]));
}
export function rootIdentity() {
  return { id: rootId, username: normalizedUser(process.env.BRAVERA_STAFF_SUPER_ADMIN_USER), fullName: "Environment Super Administrator", role: "super_admin" as const, isRoot: true };
}
export function staffSessionPayload(session: ResolvedAdminSession | null) {
  if (!session) return null;
  if (session.isRoot) return { ...rootIdentity(), active: true, superAdmin: true, superPrivileges: effectiveSuperPrivileges(null), permissions: { createCustomers: true, generateActivity: true, sendMessages: true }, capabilities: Object.fromEntries(CAPABILITIES.map((key) => [key, true])) };
  if (!session.staff) return null;
  const staff = session.staff;
  return { id: staff.id, username: staff.username, fullName: staff.fullName, role: staff.role, active: staff.active, superAdmin: staff.superAdmin, superPrivileges: effectiveSuperPrivileges(staff), permissions: staff.permissions, capabilities: staff.capabilities };
}
