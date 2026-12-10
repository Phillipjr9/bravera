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
  isRestricted: boolean;
  createdByStaffId?: string | null;
};

export type ApiAccount = { id: string; name: string; kind: "deposit" | "credit" | "loan" | "escrow" | "wealth"; type: "checking" | "savings" | "business" | "loans" | "mortgages" | "credit-cards" | "private-banking"; number: string; fullNumber: string; balance: number; balanceLabel: string; description: string; canSpend?: boolean; };
export async function apiGetAccounts() {
  try { return await request<{ accounts: ApiAccount[] }>("/api/accounts"); } catch { return null; }
}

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

export type StaffRecord = { id: string; name: string; email: string; role: "super_admin" | "limited_admin" | "compliance" | "teller"; active: boolean; createdAt?: string };
export async function apiAdminStaffList() { return request<{ staff: StaffRecord[] }>("/api/staff/members"); }
export async function apiAdminStaffCreate(input: { name: string; email: string; role: StaffRecord["role"]; password: string }) { return request<StaffRecord>("/api/staff/members", { method: "POST", body: JSON.stringify(input) }); }
export async function apiAdminStaffUpdate(id: string, input: { name: string; email: string; role: StaffRecord["role"]; active: boolean; password?: string }) { return request<{ ok: true }>(`/api/staff/members/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }); }

export async function apiSetCustomerPin(userId: string, pin: string) {
  return request<{ ok: true }>(`/api/staff/users/${encodeURIComponent(userId)}/pin`, { method: "POST", body: JSON.stringify({ pin }) });
}

export async function apiCreateCustomer(input: { first: string; last: string; email: string; userId?: string; password: string }) { return request<{ user: StaffBankingUser; accountId: string }>("/api/staff/users", { method: "POST", body: JSON.stringify(input) }); }
export type StaffAccount = { id: string; name: string; kind: string; dashboardType: string; maskedNumber: string; balanceCents: string | number };
export async function apiStaffAccounts(userId: string) { return request<{ accounts: StaffAccount[] }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts`); }
export async function apiCreateCustomerAccount(userId: string, name: string, productType: string) { return request<StaffAccount>(`/api/staff/users/${encodeURIComponent(userId)}/accounts`, { method: "POST", body: JSON.stringify({ name, productType }) }); }
export async function apiFundCustomer(userId: string, amount: number, accountId?: string) { return request<{ ok: true; accountId: string; transactionId: string }>(`/api/staff/users/${encodeURIComponent(userId)}/fund`, { method: "POST", body: JSON.stringify({ amount, ...(accountId ? { accountId } : {}) }) }); }
export async function apiAddCustomerTransaction(userId: string, input: { amount: number; direction: "credit" | "debit"; name: string; description?: string; date?: string; accountId?: string }) { return request<{ ok: true; id: string }>(`/api/staff/users/${encodeURIComponent(userId)}/transactions`, { method: "POST", body: JSON.stringify(input) }); }
export type StaffTransaction = { id: string; name: string; amountCents: string | number; date: string; description: string | null; category: string | null; status: string; method: string | null; accountName: string };
export async function apiStaffTransactions(userId: string) { return request<{ transactions: StaffTransaction[] }>(`/api/staff/users/${encodeURIComponent(userId)}/transactions`); }
export type StaffChatMessage = { id: string; staffId: string; sender: "staff" | "customer"; body: string; createdAt: string };
export async function apiStaffMessages(userId: string) { return request<{ messages: StaffChatMessage[] }>(`/api/staff/users/${encodeURIComponent(userId)}/messages`); }
export async function apiSendStaffMessage(userId: string, body: string) { return request<{ id: string }>(`/api/staff/users/${encodeURIComponent(userId)}/messages`, { method: "POST", body: JSON.stringify({ body }) }); }

export async function apiSetCustomerAccess(userId: string, restricted: boolean) {
  return request<{ ok: true; isRestricted: boolean }>(`/api/staff/users/${encodeURIComponent(userId)}/access`, { method: "PATCH", body: JSON.stringify({ restricted }) });
}

export type StaffCard = { id: string; userId: string; accountId: string; label: string; product: string; last4: string; network: string; holder: string; expires: string; active: boolean };
export async function apiStaffCards() { return request<{ cards: StaffCard[] }>("/api/staff/cards"); }
export async function apiSetCardActive(id: string, active: boolean) { return request<{ ok: true }>(`/api/staff/cards/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ active }) }); }
export async function apiReissueCard(id: string) { return request<{ id: string; last4: string }>(`/api/staff/cards/${encodeURIComponent(id)}/reissue`, { method: "POST" }); }

export type ProductControl = { productId: string; dailyLimitCents: string | number; transferFeeCents: string | number; updatedBy: string | null; updatedAt: string };
export async function apiProductControls() { return request<{ limits: ProductControl[] }>("/api/staff/limits"); }
export async function apiUpdateProductControl(productId: string, dailyLimitCents: number, transferFeeCents: number) { return request<{ ok: true }>(`/api/staff/limits/${encodeURIComponent(productId)}`, { method: "PUT", body: JSON.stringify({ dailyLimitCents, transferFeeCents }) }); }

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
