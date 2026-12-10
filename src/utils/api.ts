export type ApiUser = {
  first: string;
  last: string;
  email: string;
  memberSince: string;
  userId?: string;
  hasPin?: boolean;
};

export type StaffBankingUser = {
  id: string;
  userId: string;
  first: string;
  last: string;
  email: string;
  memberSince: string;
  hasPin: boolean;
  ownerAdminId?: string | null;
  ownerName?: string | null;
};

export type EditableCardProfile = {
  label?: string;
  product?: string;
  holder?: string;
  last4?: string;
  expires?: string;
};

export type StaffLedgerSnapshot = {
  user: StaffBankingUser;
  accounts: Array<{
    id: string;
    name: string;
    kind: "deposit" | "credit" | "loan" | "escrow" | "wealth";
    type: string;
    last4: string;
    balance: number;
  }>;
  transactions: ApiLedger["transactions"];
  transactionCount: number;
  simulated: true;
};

export type ApiLedger = {
  adjustments: Record<string, number>;
  transactions: Array<{
    id: string;
    accountId: string;
    name: string;
    amount: number;
    date: string;
    createdAt?: string;
    description: string;
    category?: string;
    status?: "Posted" | "Pending" | "Cancelled";
    method?: string;
    reference?: string;
    cancellableZelle?: boolean;
    zelleRecipient?: string;
  }>;
};

export type ApiOperation = {
  kind: "transfer" | "deposit" | "pay";
  sourceId: string;
  destinationId?: string;
  amount: number;
  payee?: string;
  memo?: string;
  frequency?: "One-time" | "Weekly" | "Monthly";
  rail?: "billpay" | "zelle" | "wire";
  pending?: boolean;
  zelleRecipient?: string;
  reference: string;
};

const ACCESS_TOKEN_KEY = "bravera-access-token";

function storedAccessToken() {
  try {
    const dedicatedToken = window.localStorage.getItem(ACCESS_TOKEN_KEY) || "";
    if (/^[a-f0-9]{64}$/i.test(dedicatedToken)) return dedicatedToken;
    const authState = JSON.parse(window.localStorage.getItem("bravera-session") || "null") as { accessToken?: unknown } | null;
    return typeof authState?.accessToken === "string" && /^[a-f0-9]{64}$/i.test(authState.accessToken)
      ? authState.accessToken
      : "";
  } catch {
    return "";
  }
}

export function apiRememberAccessToken(token: string) {
  if (!/^[a-f0-9]{64}$/i.test(token)) return;
  try {
    window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
  } catch {
    /* The token is also carried in the saved auth state; cookie is last fallback. */
  }
}

export function apiHasAccessToken() {
  try {
    window.localStorage.getItem(ACCESS_TOKEN_KEY);
    return Boolean(storedAccessToken());
  } catch {
    return true; // Allow cookie-only sessions when browser storage is unavailable.
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const accessToken = storedAccessToken();
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function apiHealth() {
  try {
    return await request<{ ok: boolean }>("/api/health");
  } catch {
    return null;
  }
}

export async function apiLogin(userId: string, password: string) {
  return request<{ ok: true; pinVerified: boolean; accessToken: string; user: ApiUser; initialPin?: string }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ userId, password }),
  });
}

export async function apiSignup(input: {
  first: string;
  last: string;
  email: string;
  password: string;
  userId?: string;
}) {
  return request<{ ok: true; pinVerified: boolean; accessToken: string; user: ApiUser; initialPin: string }>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function apiSession() {
  try {
    return await request<{
      signedIn: boolean;
      pinVerified: boolean;
      user: ApiUser | null;
    }>("/api/auth/session");
  } catch {
    return null;
  }
}

export async function apiVerifyPin(pin: string) {
  return request<{ ok: true; pinVerified: boolean; user: ApiUser }>("/api/auth/pin", {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
}

export async function apiLockPin() {
  try {
    await request("/api/auth/lock", { method: "POST" });
  } catch {
    /* Local lock still applies if the API is unreachable. */
  }
}

export type StaffIdentity = {
  id: string;
  username: string;
  fullName: string;
  role: "super_admin" | "admin" | "auditor";
  isRoot?: boolean;
  superAdmin?: boolean;
  superPrivileges?: Record<string, boolean>;
  permissions?: Record<string, boolean>;
  capabilities?: Record<string, boolean>;
};

export async function apiStaffSession(username: string, password: string) {
  return request<{ ok: true; staff: StaffIdentity }>("/api/staff/session", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export async function apiStaffMe() {
  return request<{ staff: StaffIdentity }>("/api/staff/me");
}

export async function apiStaffLogout() {
  try {
    await request("/api/staff/logout", { method: "POST" });
  } catch {
    /* Staff sign-out still leaves the browser without a privileged UI session. */
  }
}

export async function apiStaffUsers() {
  return request<{ users: StaffBankingUser[] }>("/api/staff/users");
}
export async function apiStaffCreateCustomer(input: { userId?: string; first: string; last: string; email: string; password: string }) {
  return request<{ user: ApiUser; customerId: string; ownerAdminId: string | null; initialPin: string; simulated: true }>("/api/staff/users", { method: "POST", body: JSON.stringify(input) });
}

export async function apiStaffUserLedger(userId: string) {
  return request<StaffLedgerSnapshot>(`/api/staff/users/${encodeURIComponent(userId)}/ledger`);
}

export async function apiStaffUserCards(userId: string) {
  return request<{ cardProfiles: Record<string, EditableCardProfile>; simulated: true }>(`/api/staff/users/${encodeURIComponent(userId)}/cards`);
}

export async function apiStaffUpdateCardProfile(userId: string, cardId: string, patch: EditableCardProfile) {
  return request<{ ok: true; profile: EditableCardProfile; simulated: true }>(`/api/staff/users/${encodeURIComponent(userId)}/cards/${encodeURIComponent(cardId)}`, {
    method: "PATCH", body: JSON.stringify(patch),
  });
}

export async function apiSetCustomerPin(userId: string, pin: string) {
  return request<{ ok: true; user: ApiUser }>(
    `/api/staff/users/${encodeURIComponent(userId)}/pin`,
    { method: "POST", body: JSON.stringify({ pin }) },
  );
}

export type StaffAdminRecord = {
  id: string; username: string; fullName: string; role: "admin" | "auditor"; active: boolean;
  permissions: Record<string, boolean>; capabilities: Record<string, boolean>;
  superAdmin: boolean; superPrivileges: Record<string, boolean>;
};

export async function apiStaffAdmins() {
  return request<{ admins: StaffAdminRecord[] }>("/api/staff/admins");
}
export async function apiCreateStaff(input: { username: string; fullName: string; password: string; role: "admin" | "auditor"; superAdmin?: boolean; superPrivileges?: Record<string, boolean> }) {
  return request<{ admin: StaffAdminRecord }>("/api/staff/admins", { method: "POST", body: JSON.stringify(input) });
}
export async function apiUpdateStaff(id: string, patch: Record<string, unknown>) {
  return request<{ admin: StaffAdminRecord }>(`/api/staff/admins/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
}
export async function apiDeleteStaff(id: string) {
  return request<{ ok: true }>(`/api/staff/admins/${encodeURIComponent(id)}`, { method: "DELETE" });
}
export async function apiAssignOwner(userId: string, ownerAdminId: string | null) {
  return request<{ ok: true; ownerAdminId: string | null }>(`/api/staff/users/${encodeURIComponent(userId)}/owner`, { method: "PUT", body: JSON.stringify({ ownerAdminId }) });
}
export async function apiStaffRevokeAllSessions() {
  return request<{ ok: true; revoked: number }>("/api/staff/revoke-all-sessions", { method: "POST" });
}
export async function apiStaffAudit(limit = 500) {
  return request<{ audit: Array<{ id: string; actor: string; role: string; action: string; target: string; details: Record<string, unknown>; at: string }> }>(`/api/staff/audit?limit=${limit}`);
}

export async function apiLogout() {
  try {
    await request("/api/auth/logout", { method: "POST" });
  } catch {
    /* Offline sign-out still clears the local session. */
  } finally {
    try {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    } catch {
      /* Session storage may be unavailable. */
    }
  }
}

export async function apiGetCardProfiles() {
  const data = await request<{ cardProfiles: Record<string, EditableCardProfile>; simulated: true }>("/api/cards");
  return data.cardProfiles;
}

export async function apiGetLedger() {
  try {
    const data = await request<{ ledger: ApiLedger }>("/api/ledger");
    return data.ledger;
  } catch {
    return null;
  }
}

export async function apiPostOperation(operation: ApiOperation) {
  const data = await request<{ ledger: ApiLedger }>("/api/operations", {
    method: "POST",
    body: JSON.stringify(operation),
  });
  return data.ledger;
}

export async function apiCancelPendingZelle(transactionId: string) {
  const data = await request<{ ledger: ApiLedger }>(`/api/transactions/${encodeURIComponent(transactionId)}/cancel-zelle`, {
    method: "POST",
  });
  return data.ledger;
}
