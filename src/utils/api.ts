export type ApiUser = {
  first: string;
  last: string;
  email: string;
  memberSince: string;
  userId?: string;
  hasPin?: boolean;
};

export type StaffBankingUser = {
  userId: string;
  first: string;
  last: string;
  email: string;
  memberSince: string;
  hasPin: boolean;
};

export type ApiLedger = {
  adjustments: Record<string, number>;
  transactions: Array<{
    id: string;
    accountId: string;
    name: string;
    amount: number;
    date: string;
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
  reference: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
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
  return request<{ ok: true; pinVerified: boolean; user: ApiUser }>("/api/auth/login", {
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
  return request<{ ok: true; pinVerified: boolean; user: ApiUser }>("/api/auth/signup", {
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

export async function apiStaffLogin(email: string, password: string) {
  return request<{ ok: true; role: "super_admin" | "limited_admin" | "compliance" | "teller"; name: string; email: string }>("/api/staff/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function apiStaffLogout() {
  try {
    await request("/api/staff/logout", { method: "POST" });
  } catch {
    /* Local sign-out still closes the console UI. */
  }
}

export async function apiStaffSession() {
  return request<{ ok: true; role: "super_admin" | "limited_admin" | "compliance" | "teller"; name: string; email: string }>("/api/staff/session");
}

export type StaffAuditEntry = { id: string; actor: string; role: string; action: string; target: string | null; detail: string | null; occurred_at: string };
export async function apiStaffAudit() {
  return request<{ entries: StaffAuditEntry[] }>("/api/staff/audit");
}

export async function apiStaffUsers() {
  return request<{ users: StaffBankingUser[] }>("/api/staff/users");
}

export async function apiSetCustomerPin(userId: string, pin: string) {
  return request<{ ok: true; user: ApiUser }>(
    `/api/staff/users/${encodeURIComponent(userId)}/pin`,
    {
      method: "POST",
      body: JSON.stringify({ pin }),
    },
  );
}

export async function apiLogout() {
  try {
    await request("/api/auth/logout", { method: "POST" });
  } catch {
    /* Offline sign-out still clears the local session. */
  }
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
  try {
    const data = await request<{ ledger: ApiLedger }>("/api/operations", {
      method: "POST",
      body: JSON.stringify(operation),
    });
    return data.ledger;
  } catch {
    return null;
  }
}

export async function apiResetLedger() {
  try {
    const data = await request<{ ledger: ApiLedger }>("/api/ledger/reset", {
      method: "POST",
    });
    return data.ledger;
  } catch {
    return null;
  }
}

export async function apiChangePassword(currentPassword: string, newPassword: string) {
  return request<{ ok: true }>('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function apiChangeStaffPassword(currentPassword: string, newPassword: string) {
  return request<{ ok: true }>('/api/staff/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
