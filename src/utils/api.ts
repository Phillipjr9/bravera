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

export type ApiAccount = { id: string; name: string; kind: "deposit" | "credit" | "loan" | "escrow" | "wealth"; type: "checking" | "savings" | "business" | "loans" | "mortgages" | "credit-cards" | "private-banking"; number: string; fullNumber: string; routingNumber?: string; balance: number; balanceLabel: string; description: string; canSpend?: boolean; isLocked?: boolean; };
export type ApiCustomerCard = { id: string; accountId: string; label: string; product: string; last4: string; network: "Visa Debit" | "Visa Credit"; holder: string; expires: string; active: boolean; accountName: string };
export type ApiAccountPreference = { name: string; visible: boolean; activity: boolean; alertsEnabled: boolean; lowBalanceThreshold: number };
export async function apiGetAccountPreferences() { return request<{ preferences: Record<string, ApiAccountPreference> }>("/api/customer/account-preferences"); }
export async function apiSetAccountPreferences(accountId: string, preferences: ApiAccountPreference) { return request<{ ok: true }>(`/api/customer/account-preferences/${encodeURIComponent(accountId)}`, { method: "PUT", body: JSON.stringify(preferences) }); }
export async function apiGetCustomerCards() { try { return await request<{ cards: ApiCustomerCard[] }>("/api/cards"); } catch { return null; } }
export async function apiSetCustomerCardStatus(cardId: string, active: boolean) { return request<{ ok: true; active: boolean }>(`/api/cards/${encodeURIComponent(cardId)}/status`, { method: "PATCH", body: JSON.stringify({ active }) }); }
export async function apiReissueCustomerCard(cardId: string) { return request<{ card: ApiCustomerCard; simulated: true }>(`/api/cards/${encodeURIComponent(cardId)}/reissue`, { method: "POST" }); }

export async function apiGetAccounts() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try { return await request<{ accounts: ApiAccount[] }>("/api/accounts", { signal: controller.signal }); }
  catch { return null; }
  finally { window.clearTimeout(timeout); }
}

export type ExternalBankAccount = {
  id: string; name: string; bankName: string; accountType: "checking" | "savings"; type: "bank";
  maskedAccount: string; maskedRoutingNumber: string; balance: number; asOf: string; logoColor: string;
};
export async function apiGetExternalAccounts() { return request<{ accounts: ExternalBankAccount[] }>("/api/customer/external-accounts"); }
export async function apiLinkExternalAccount(input: { name: string; bankName: string; accountType: "checking" | "savings"; accountNumber: string; routingNumber: string; openingBalance: number }) {
  return request<{ account: ExternalBankAccount }>("/api/customer/external-accounts", { method: "POST", body: JSON.stringify(input) });
}
export async function apiUnlinkExternalAccount(id: string) { return request<{ ok: true }>(`/api/customer/external-accounts/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export async function apiTransferExternal(input: { externalAccountId: string; internalAccountId: string; direction: "into_bravera" | "out_of_bravera"; amount: number; memo?: string }) {
  return request<{ ok: true; account: ExternalBankAccount }>("/api/customer/external-transfers", { method: "POST", body: JSON.stringify(input) });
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
  kind: "transfer" | "deposit" | "pay" | "wire" | "zelle";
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

export type StaffDispute = { id: string; userId: string; first: string; last: string; transactionId: string; transactionName: string; amountCents: string | number; transactionDate: string; reason: string; details: string; status: "open" | "investigating" | "resolved" | "rejected"; resolution: string | null; refundTransactionId?: string | null; refundedAt?: string | null; createdAt: string; updatedAt: string };
export async function apiStaffDisputes() { return request<{ disputes: StaffDispute[] }>("/api/staff/disputes"); }
export async function apiUpdateStaffDispute(id: string, status: StaffDispute["status"], resolution: string) { return request<{ ok: true }>(`/api/staff/disputes/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status, resolution }) }); }
export async function apiIssueDisputeRefund(id: string) { return request<{ ok: true; refundId: string; amountCents: number }>(`/api/staff/disputes/${encodeURIComponent(id)}/refund`, { method: "POST" }); }
export type CustomerDispute = Pick<StaffDispute, "id" | "transactionId" | "transactionName" | "amountCents" | "transactionDate" | "reason" | "details" | "status" | "resolution" | "createdAt">;
export async function apiCustomerDisputes() { return request<{ disputes: CustomerDispute[] }>("/api/customer/disputes"); }
export async function apiCreateCustomerDispute(transactionId: string, reason: string, details: string) { return request<{ ok: true; id: string }>("/api/customer/disputes", { method: "POST", body: JSON.stringify({ transactionId, reason, details }) }); }

export type StaffConversation = { userId: string; first: string; last: string; email: string; lastMessage: string | null; lastSender: "staff" | "customer" | null; lastMessageAt: string | null };
export async function apiStaffInbox() { return request<{ conversations: StaffConversation[] }>("/api/staff/messages/inbox"); }

export type SupportContact = { email: string; phone: string };
export async function apiGetSupportContact() { return request<SupportContact>("/api/config/support"); }
export async function apiSetSupportContact(input: SupportContact) { return request<{ ok: true }>("/api/staff/settings/support", { method: "PUT", body: JSON.stringify(input) }); }

export type StaffOverviewData = { summary: { customers: number; accounts: number; deposit_cents: string | number }; monthly: Array<{ month: string; transactions: number; volumeCents: number }>; cases: Array<{ status: string; count: number }> };
export async function apiStaffOverview() { return request<StaffOverviewData>("/api/staff/overview"); }

export type StaffTransactionRow = { id: string; userId: string; first: string; last: string; name: string; amountCents: string | number; date: string; description: string | null; category: string | null; status: string; method: string | null; accountName: string };
export async function apiStaffTransactionExplorer(filters: { q?: string; status?: string; from?: string; to?: string; limit?: number; offset?: number } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "") params.set(key, String(value));
  return request<{ transactions: StaffTransactionRow[]; limit: number; offset: number }>(`/api/staff/transactions?${params.toString()}`);
}

export async function apiStaffCorrectTransaction(id: string, input: { name: string; amountCents: number; date: string; description: string }) {
  return request<{ ok: true }>(`/api/staff/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
}
export async function apiStaffRemoveTransaction(id: string) {
  return request<{ ok: true }>(`/api/staff/transactions/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export type StaffAuditEntry = { id: string; actor: string; role: string; action: string; target: string | null; detail: string | null; occurred_at: string };
export async function apiStaffAudit(filters: { q?: string; from?: string; to?: string } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return request<{ entries: StaffAuditEntry[] }>(`/api/staff/audit?${params.toString()}`);
}

export type StaffCaseSummary = { id: string; subject: string; severity: "low" | "medium" | "high"; status: "open" | "investigating" | "escalated" | "dismissed"; created_at: string; updated_at: string };
export async function apiStaffCases() { return request<{ cases: StaffCaseSummary[] }>("/api/staff/cases"); }

export async function apiStaffUsers() {
  return request<{ users: StaffBankingUser[] }>("/api/staff/users");
}

export type StaffRecord = { id: string; name: string; email: string; role: "super_admin" | "limited_admin" | "compliance" | "teller"; active: boolean; createdAt?: string };
export async function apiAdminStaffList() { return request<{ staff: StaffRecord[] }>("/api/staff/members"); }
export async function apiAdminStaffCreate(input: { name: string; email: string; role: StaffRecord["role"]; password: string }) { return request<StaffRecord>("/api/staff/members", { method: "POST", body: JSON.stringify(input) }); }
export async function apiAdminStaffUpdate(id: string, input: { name: string; email: string; role: StaffRecord["role"]; active: boolean; password?: string }) { return request<{ ok: true }>(`/api/staff/members/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }); }
export async function apiAdminStaffDelete(id: string) { return request<{ ok: true }>(`/api/staff/members/${encodeURIComponent(id)}`, { method: "DELETE" }); }

export async function apiSetCustomerPin(userId: string, pin: string) {
  return request<{ ok: true }>(`/api/staff/users/${encodeURIComponent(userId)}/pin`, { method: "POST", body: JSON.stringify({ pin }) });
}

export async function apiCreateCustomer(input: { first: string; last: string; email: string; userId?: string; password: string }) { return request<{ user: StaffBankingUser; accountId: string }>("/api/staff/users", { method: "POST", body: JSON.stringify(input) }); }
export async function apiUpdateCustomerProfile(userId: string, input: { first: string; last: string; email: string }) { return request<{ ok: true }>(`/api/staff/users/${encodeURIComponent(userId)}/profile`, { method: "PATCH", body: JSON.stringify(input) }); }
export async function apiSetCustomerOwner(userId: string, ownerStaffId: string | null) { return request<{ ok: true; ownerStaffId: string | null }>(`/api/staff/users/${encodeURIComponent(userId)}/owner`, { method: "PATCH", body: JSON.stringify({ ownerStaffId }) }); }
export async function apiResetCustomerPassword(userId: string, password: string) { return request<{ ok: true; sessionsRevoked: boolean }>(`/api/staff/users/${encodeURIComponent(userId)}/password`, { method: "POST", body: JSON.stringify({ password }) }); }
export type StaffAccount = { id: string; name: string; kind: string; dashboardType: string; maskedNumber: string; accountNumber: string; routingNumber: string; balanceCents: string | number; isLocked: boolean };
export async function apiStaffSetAccountLocked(userId: string, accountId: string, locked: boolean) { return request<{ ok: true; isLocked: boolean }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts/${encodeURIComponent(accountId)}/lock`, { method: "PATCH", body: JSON.stringify({ locked }) }); }
export async function apiStaffBulkLockAccounts(userId: string, accountIds: string[], locked: boolean) { return request<{ ok: true; count: number; locked: boolean }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts/bulk-lock`, { method: "POST", body: JSON.stringify({ accountIds, locked }) }); }
export async function apiStaffAccounts(userId: string) { return request<{ accounts: StaffAccount[] }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts`); }
export async function apiStaffUpdateAccount(userId: string, accountId: string, input: { name: string; balanceCents: number; reason: string }) { return request<{ ok: true; balanceCents: number }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts/${encodeURIComponent(accountId)}`, { method: "PATCH", body: JSON.stringify(input) }); }
export async function apiStaffDeleteAccount(userId: string, accountId: string) { return request<{ ok: true }>(`/api/staff/users/${encodeURIComponent(userId)}/accounts/${encodeURIComponent(accountId)}`, { method: "DELETE" }); }
export type StaffAccountStatement = { account: { id: string; name: string; kind: string; maskedNumber: string }; from: string; to: string; openingBalanceCents: number; netCents: number; closingBalanceCents: number; transactions: Array<{ id: string; name: string; amountCents: string | number; date: string; description: string | null; category: string | null; status: string; method: string | null }> };
export async function apiStaffAccountStatement(userId: string, accountId: string, from?: string, to?: string) {
  const params = new URLSearchParams(); if (from) params.set("from", from); if (to) params.set("to", to);
  return request<StaffAccountStatement>(`/api/staff/users/${encodeURIComponent(userId)}/accounts/${encodeURIComponent(accountId)}/statement?${params.toString()}`);
}
export async function apiCreateCustomerAccount(userId: string, name: string, productType: string) { return request<StaffAccount>(`/api/staff/users/${encodeURIComponent(userId)}/accounts`, { method: "POST", body: JSON.stringify({ name, productType }) }); }
export async function apiFundCustomer(userId: string, amount: number, accountId?: string) { return request<{ ok: true; accountId: string; transactionId: string }>(`/api/staff/users/${encodeURIComponent(userId)}/fund`, { method: "POST", body: JSON.stringify({ amount, ...(accountId ? { accountId } : {}) }) }); }
export async function apiAddCustomerTransaction(userId: string, input: { amount: number; direction: "credit" | "debit"; name: string; description?: string; category?: string; date?: string; accountId?: string }) { return request<{ ok: true; id: string }>(`/api/staff/users/${encodeURIComponent(userId)}/transactions`, { method: "POST", body: JSON.stringify(input) }); }
export async function apiGenerateCustomerTransactions(userId: string, input: { count?: number; accountId: string; startDate?: string; endDate?: string; cadence?: "daily" | "weekly" | "monthly" | "yearly"; perPeriod?: number; randomize?: boolean }) { return request<{ ok: true; count: number; eventsGenerated?: number }>(`/api/staff/users/${encodeURIComponent(userId)}/transactions/generate`, { method: "POST", body: JSON.stringify(input) }); }
export type StaffTransaction = { id: string; name: string; amountCents: string | number; date: string; description: string | null; category: string | null; status: string; method: string | null; accountName: string };
export async function apiStaffTransactions(userId: string) { return request<{ transactions: StaffTransaction[] }>(`/api/staff/users/${encodeURIComponent(userId)}/transactions`); }
export type StaffChatMessage = { id: string; staffId: string | null; staffName: string; sender: "staff" | "customer"; body: string; createdAt: string };
export async function apiStaffMessages(userId: string) { return request<{ messages: StaffChatMessage[] }>(`/api/staff/users/${encodeURIComponent(userId)}/messages`); }
export async function apiSendStaffMessage(userId: string, body: string) { return request<{ id: string }>(`/api/staff/users/${encodeURIComponent(userId)}/messages`, { method: "POST", body: JSON.stringify({ body }) }); }

export async function apiBulkSetCustomerAccess(userIds: string[], action: "restrict" | "reinstate" | "delete") { return request<{ ok: true; count: number; isRestricted: boolean; deleted: boolean }>("/api/staff/users/bulk-access", { method: "POST", body: JSON.stringify({ userIds, action }) }); }

export async function apiSetCustomerAccess(userId: string, restricted: boolean) {
  return request<{ ok: true; isRestricted: boolean }>(`/api/staff/users/${encodeURIComponent(userId)}/access`, { method: "PATCH", body: JSON.stringify({ restricted }) });
}

export type StaffCard = { id: string; userId: string; accountId: string; label: string; product: string; last4: string; network: string; holder: string; expires: string; active: boolean };
export async function apiStaffCards() { return request<{ cards: StaffCard[] }>("/api/staff/cards"); }
export async function apiSetCardActive(id: string, active: boolean) { return request<{ ok: true }>(`/api/staff/cards/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ active }) }); }
export async function apiReissueCard(id: string) { return request<{ id: string; last4: string }>(`/api/staff/cards/${encodeURIComponent(id)}/reissue`, { method: "POST" }); }
export async function apiBulkSetCards(cardIds: string[], active: boolean) { return request<{ ok: true; count: number; active: boolean }>("/api/staff/cards/bulk", { method: "POST", body: JSON.stringify({ cardIds, active }) }); }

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

export type ApiScheduledOperation = { id: string; kind: "transfer" | "pay"; sourceId: string; destinationId?: string; payee?: string; amount: number; frequency: "Weekly" | "Monthly"; startDate: string; nextRunDate?: string; memo?: string; reference: string };
export type ApiZelleContact = { id: string; name: string; handle: string; kind: "mobile" | "email"; enrolled: boolean; note?: string };
export async function apiFindTransferRecipient(identifier: string) { return request<{ recipient: { userId: string; first: string; lastInitial: string } }>(`/api/transfers/recipients?identifier=${encodeURIComponent(identifier)}`); }
export async function apiSendInternalTransfer(input: { recipientId: string; amount: number }) { return request<{ ok: true; message: string }>("/api/transfers", { method: "POST", body: JSON.stringify(input) }); }
export async function apiGetZelleContacts() { try { return await request<{ contacts: ApiZelleContact[] }>("/api/zelle/contacts"); } catch { return null; } }
export async function apiSaveZelleContact(input: { name: string; handle: string; enrolled: boolean }) { return request<{ contact: ApiZelleContact }>("/api/zelle/contacts", { method: "POST", body: JSON.stringify(input) }); }
export async function apiDeleteZelleContact(contactId: string) { return request<{ ok: true }>(`/api/zelle/contacts/${encodeURIComponent(contactId)}`, { method: "DELETE" }); }
export async function apiGetScheduled() {
  try { const result = await request<{ items: ApiScheduledOperation[] | null }>("/api/scheduled"); return Array.isArray(result.items) ? result.items : null; } catch { return null; }
}
export async function apiCancelScheduled(id: string) { return request<{ ok: true }>(`/api/scheduled/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export async function apiPostOperation(operation: ApiOperation) {
  return request<{ ledger: ApiLedger; scheduleId?: string }>("/api/operations", { method: "POST", body: JSON.stringify(operation) });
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
