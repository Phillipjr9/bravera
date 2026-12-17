import { useEffect, useState, type FormEvent } from "react";
import { apiAddCustomerTransaction, apiCreateCustomer, apiCreateCustomerAccount, apiFundCustomer, apiSendStaffMessage, apiStaffAccounts, apiStaffUpdateAccount, apiStaffDeleteAccount, apiStaffSetAccountLocked, apiStaffBulkLockAccounts, apiStaffAccountStatement, apiStaffMessages, apiStaffTransactions, apiStaffUsers, type StaffAccount, type StaffBankingUser, type StaffChatMessage, type StaffTransaction } from "../utils/api";
import { CustomerHistoryGenerator } from "./CustomerHistoryGenerator";

function accountProductLabel(account: StaffAccount) {
  if (account.kind === "deposit") {
    return ({ checking: "checking", savings: "savings", business: "business checking", "private-banking": "private checking" } as Record<string, string>)[account.dashboardType] || "deposit";
  }
  if (account.kind === "credit") return "credit card";
  if (account.kind === "loan") return account.dashboardType === "mortgages" ? "mortgage" : "personal loan";
  if (account.kind === "escrow") return "escrow";
  if (account.kind === "wealth") return "investment";
  return account.kind.replace(/_/g, " ");
}

export function AdminCustomerManager({ role }: { role: string }) {
  const canEditAccount = role === "super_admin" || role === "limited_admin";
  const canAdjustBalance = role === "super_admin" || role === "limited_admin";
  const [customers, setCustomers] = useState<StaffBankingUser[]>([]);
  const [selected, setSelected] = useState("");
  const [messages, setMessages] = useState<StaffChatMessage[]>([]);
  const [transactions, setTransactions] = useState<StaffTransaction[]>([]);
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [editingAccount, setEditingAccount] = useState("");
  const [editAccountName, setEditAccountName] = useState("");
  const [editAccountReason, setEditAccountReason] = useState("");
  const [adjustingAccountId, setAdjustingAccountId] = useState("");
  const [adjustmentMode, setAdjustmentMode] = useState<"credit" | "debit" | "target">("credit");
  const [adjustmentAmount, setAdjustmentAmount] = useState("");
  const [adjustmentName, setAdjustmentName] = useState("Staff balance credit");
  const [adjustmentDetails, setAdjustmentDetails] = useState("");
  const [adjustmentDate, setAdjustmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [adjustmentError, setAdjustmentError] = useState("");
  const [first, setFirst] = useState(""); const [last, setLast] = useState(""); const [email, setEmail] = useState(""); const [userId, setUserId] = useState(""); const [password, setPassword] = useState("");
  const [fund, setFund] = useState(""); const [newAccountName, setNewAccountName] = useState(""); const [newAccountType, setNewAccountType] = useState("checking"); const [amount, setAmount] = useState(""); const [direction, setDirection] = useState<"credit"|"debit">("credit"); const [transactionName, setTransactionName] = useState(""); const [description, setDescription] = useState(""); const [date, setDate] = useState(new Date().toISOString().slice(0,10)); const [message, setMessage] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function loadCustomers() { const result = await apiStaffUsers(); setCustomers(result.users); }
  async function loadMessages(id: string) { setMessages((await apiStaffMessages(id)).messages); }
  async function loadTransactions(id: string) { setTransactions((await apiStaffTransactions(id)).transactions); }
  async function loadAccounts(id: string) { const result = await apiStaffAccounts(id); setAccounts(result.accounts); setAccountId((current) => result.accounts.some((a) => a.id === current) ? current : result.accounts.find((a) => a.kind === "deposit")?.id || result.accounts[0]?.id || ""); }
  async function refreshSelectedHistory() { if (!selected) return; await Promise.all([loadTransactions(selected), loadAccounts(selected)]); }
  async function createAccount(event: FormEvent) { event.preventDefault(); if (!selected) return; setBusy(true); setError(""); try { await apiCreateCustomerAccount(selected, newAccountName, newAccountType); setNewAccountName(""); await loadAccounts(selected); } catch (e) { setError(e instanceof Error ? e.message : "Unable to open account."); } finally { setBusy(false); } }
  async function saveAccount(event: FormEvent) {
    event.preventDefault(); if (!selected || !editingAccount) return;
    setBusy(true); setError("");
    try {
      await apiStaffUpdateAccount(selected, editingAccount, { name: editAccountName.trim(), reason: editAccountReason.trim() });
      setEditingAccount(""); setEditAccountReason(""); await loadAccounts(selected);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update account."); }
    finally { setBusy(false); }
  }
  function openBalanceAdjustment(account: StaffAccount) {
    setAdjustingAccountId(account.id);
    setAdjustmentMode(account.kind === "deposit" ? "credit" : "target");
    setAdjustmentAmount("");
    setAdjustmentName("Staff balance credit");
    setAdjustmentDetails("");
    setAdjustmentDate(new Date().toISOString().slice(0, 10));
    setAdjustmentReason("");
    setAdjustmentError("");
  }
  function closeBalanceAdjustment() {
    setAdjustingAccountId("");
    setAdjustmentError("");
  }
  async function saveBalanceAdjustment(event: FormEvent) {
    event.preventDefault();
    const account = accounts.find((item) => item.id === adjustingAccountId);
    if (!selected || !account) return;

    const value = Number(adjustmentAmount);
    if (!adjustmentAmount.trim() || !Number.isFinite(value)) {
      setAdjustmentError("Enter a valid adjustment amount.");
      return;
    }
    if (adjustmentMode === "target") {
      if (!canEditAccount) {
        setAdjustmentError("Your role cannot set an exact balance.");
        return;
      }
      if (Math.abs(value) > 1000000) {
        setAdjustmentError("Enter a target balance between -$1,000,000.00 and $1,000,000.00.");
        return;
      }
      if (adjustmentReason.trim().length < 3 || adjustmentReason.trim().length > 300) {
        setAdjustmentError("Enter an adjustment reason between 3 and 300 characters.");
        return;
      }
    } else {
      if (account.kind !== "deposit") {
        setAdjustmentError("Credits and debits are available for deposit accounts only.");
        return;
      }
      if (value <= 0 || value > 1000000) {
        setAdjustmentError("Enter an adjustment between $0.01 and $1,000,000.00.");
        return;
      }
      if (!adjustmentName.trim() || adjustmentName.trim().length > 120) {
        setAdjustmentError("Enter a transaction description of up to 120 characters.");
        return;
      }
      if (adjustmentDetails.trim().length > 500) {
        setAdjustmentError("Details must be 500 characters or fewer.");
        return;
      }
      if (adjustmentMode === "debit" && Math.round(value * 100) > Number(account.balanceCents)) {
        setAdjustmentError("This debit would make the account balance negative. An Admin or Full Administrator can use exact-balance mode to set an overdraft.");
        return;
      }
    }

    setBusy(true);
    setAdjustmentError("");
    setError("");
    try {
      if (adjustmentMode === "target") {
        await apiStaffUpdateAccount(selected, account.id, {
          name: account.name,
          balanceCents: Math.round(value * 100),
          reason: adjustmentReason.trim(),
        });
      } else {
        await apiAddCustomerTransaction(selected, {
          amount: value,
          direction: adjustmentMode,
          name: adjustmentName.trim(),
          description: adjustmentDetails.trim(),
          date: adjustmentDate,
          accountId: account.id,
        });
      }
      setAdjustingAccountId("");
      setAdjustmentAmount("");
      try {
        await Promise.all([loadTransactions(selected), loadAccounts(selected)]);
      } catch (refreshError) {
        setError(`The balance adjustment was saved, but the account could not be refreshed: ${refreshError instanceof Error ? refreshError.message : "Please reload the customer."}`);
      }
    } catch (e) {
      setAdjustmentError(e instanceof Error ? e.message : "Unable to adjust the account balance.");
    } finally {
      setBusy(false);
    }
  }
  async function deleteAccount(account: StaffAccount) {
    if (!selected || !window.confirm(`Permanently delete “${account.name}” and its transactions and cards? This cannot be undone.`)) return;
    setBusy(true); setError("");
    try { await apiStaffDeleteAccount(selected, account.id); await loadAccounts(selected); await loadTransactions(selected); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to delete account."); }
    finally { setBusy(false); }
  }
  async function setAccountLocked(accountId: string, locked: boolean) {
    if (!selected) return;
    setBusy(true); setError("");
    try { await apiStaffSetAccountLocked(selected, accountId, locked); await loadAccounts(selected); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update account access."); }
    finally { setBusy(false); }
  }
  async function bulkLockAccounts(locked: boolean) {
    if (!selected || !selectedAccountIds.length || !window.confirm(`${locked ? "Lock" : "Unlock"} ${selectedAccountIds.length} selected account(s)?`)) return;
    setBusy(true); setError("");
    try { await apiStaffBulkLockAccounts(selected, selectedAccountIds, locked); setSelectedAccountIds([]); await loadAccounts(selected); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update selected accounts."); }
    finally { setBusy(false); }
  }
  async function exportStatement(account: StaffAccount) {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const statement = await apiStaffAccountStatement(selected, account.id);
      const fields: unknown[][] = [["Bravera account statement"], ["Account", statement.account.name], ["Account number", `•••• ${statement.account.maskedNumber}`], ["Period", statement.from, statement.to], ["Opening balance", (statement.openingBalanceCents / 100).toFixed(2)], ["Date", "Description", "Category", "Status", "Amount"]];
      for (const transaction of statement.transactions) fields.push([String(transaction.date).slice(0, 10), transaction.name + (transaction.description ? ` — ${transaction.description}` : ""), transaction.category || "", transaction.status, (Number(transaction.amountCents) / 100).toFixed(2)]);
      fields.push(["Closing balance", (statement.closingBalanceCents / 100).toFixed(2)]);
      const quote = (value: unknown) => { const text = String(value ?? "").replace(/[\r\n]+/g, " "); const safe = /^[\s]*[=+@\-\t\r]/.test(text) ? `'${text}` : text; return `"${safe.replace(/"/g, '""')}"`; };
      const url = URL.createObjectURL(new Blob([fields.map((row) => row.map(quote).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a"); link.href = url; link.download = `bravera-statement-${selected}-${account.id}.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to export statement."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void loadCustomers().catch((e) => setError(e instanceof Error ? e.message : "Unable to load customers.")); }, []);
  useEffect(() => { setSelectedAccountIds([]); setAdjustingAccountId(""); setAdjustmentError(""); if (!selected) { setMessages([]); setTransactions([]); setAccounts([]); setAccountId(""); return; } let cancelled = false; const refreshMessages = async () => { try { const result = await apiStaffMessages(selected); if (!cancelled) setMessages(result.messages); } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load chat."); } }; void refreshMessages(); const timer = window.setInterval(() => void refreshMessages(), 5000); void loadTransactions(selected).catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load transaction history."); }); void loadAccounts(selected).catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load accounts."); }); return () => { cancelled = true; window.clearInterval(timer); }; }, [selected]);
  async function create(event: FormEvent) { event.preventDefault(); setBusy(true); setError("");
    try { const result = await apiCreateCustomer({ first, last, email, userId: userId || undefined, password }); setFirst(""); setLast(""); setEmail(""); setUserId(""); setPassword(""); setSelected(result.user.userId); await loadCustomers(); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to create customer."); } finally { setBusy(false); }
  }
  async function fundCustomer(event: FormEvent) { event.preventDefault(); if (!selected || !accountId) return; setBusy(true); setError("");
    try { await apiFundCustomer(selected, Number(fund), accountId); setFund(""); await Promise.all([loadTransactions(selected), loadAccounts(selected)]); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to add funds."); } finally { setBusy(false); }
  }
  async function addTransaction(event: FormEvent) { event.preventDefault(); if (!selected || !accountId) return; setBusy(true); setError("");
    const account = accounts.find((item) => item.id === accountId);
    const transactionDirection = account?.kind === "deposit" ? direction : "credit";
    try { await apiAddCustomerTransaction(selected, { amount: Number(amount), direction: transactionDirection, name: transactionName, description, date, accountId }); setAmount(""); setTransactionName(""); setDescription(""); await Promise.all([loadTransactions(selected), loadAccounts(selected)]); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to add transaction."); } finally { setBusy(false); }
  }
  async function sendMessage(event: FormEvent) { event.preventDefault(); if (!selected || !message.trim()) return; setBusy(true); setError("");
    try { await apiSendStaffMessage(selected, message); setMessage(""); await loadMessages(selected); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to send message."); } finally { setBusy(false); }
  }
  const adjustingAccount = accounts.find((account) => account.id === adjustingAccountId) || null;
  const selectedAccount = accounts.find((account) => account.id === accountId) || null;
  const historyDebitAllowed = selectedAccount?.kind === "deposit";
  const adjustmentValue = adjustmentAmount.trim() ? Number(adjustmentAmount) : Number.NaN;
  const adjustmentCurrentCents = adjustingAccount ? Number(adjustingAccount.balanceCents) : 0;
  const adjustmentPreviewCents = adjustmentMode === "target"
    ? Math.round(adjustmentValue * 100)
    : adjustmentCurrentCents + (adjustmentMode === "credit" ? 1 : -1) * Math.round(Math.abs(adjustmentValue) * 100);
  const showAdjustmentPreview = Boolean(adjustingAccount && adjustmentAmount.trim() && Number.isFinite(adjustmentValue));
  const formatAdjustmentMoney = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
  return <div className="ac-two" style={{ marginTop: 20 }}>
    <section className="ac-panel ac-pad"><h2>Create customer account</h2><p>Creates a database customer and a checking account. The initial password is set here.</p><form onSubmit={create}><label>First name<input value={first} onChange={(e)=>setFirst(e.target.value)} required /></label><label>Last name<input value={last} onChange={(e)=>setLast(e.target.value)} required /></label><label>Email<input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} required /></label><label>User ID (optional)<input value={userId} onChange={(e)=>setUserId(e.target.value)} /></label><label>Temporary password (8+ characters)<input type="password" minLength={8} value={password} onChange={(e)=>setPassword(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Create customer</button></form></section>
    <section className="ac-panel ac-pad"><h2>Customer funding &amp; transaction history</h2><label>Customer<select value={selected} onChange={(e)=>{setAccountId("");setDirection("credit");setSelected(e.target.value);}}><option value="">Select a customer</option>{customers.map((u)=><option key={u.userId} value={u.userId}>{u.first} {u.last} · {u.userId}</option>)}</select></label>{error && <p className="ac-error" role="alert">{error}</p>}{selected && <><form onSubmit={createAccount}><h3>Open another account</h3><label>Account name<input value={newAccountName} onChange={(e)=>setNewAccountName(e.target.value)} maxLength={80} required placeholder="e.g. Vacation savings" /></label><label>Account type<select value={newAccountType} onChange={(e)=>setNewAccountType(e.target.value)}><option value="checking">Checking</option><option value="savings">Savings</option><option value="business">Business checking</option><option value="private_checking">Private checking</option><option value="credit_card">Credit card</option><option value="personal_loan">Personal loan</option><option value="mortgage">Mortgage</option><option value="escrow">Escrow</option><option value="investment">Investment account</option></select></label><button className="ac-primary" disabled={busy}>Open account</button></form><h3 style={{ marginTop: 20 }}>Customer accounts</h3>{!canEditAccount && <p className="ac-permission-note">Admins can edit and manage accounts for assigned customers. Exact-balance adjustments require a reason, and every customer must retain at least one deposit account.</p>}{accounts.length ? <><div className="ac-account-bulk"><span>{selectedAccountIds.length} selected</span><button type="button" className="ac-link" disabled={!selected || !selectedAccountIds.length || busy} onClick={() => void bulkLockAccounts(true)}>Lock selected</button><button type="button" className="ac-link" disabled={!selected || !selectedAccountIds.length || busy} onClick={() => void bulkLockAccounts(false)}>Unlock selected</button></div><div className="ac-account-list">{accounts.map((account) => <div className="ac-account-row" key={account.id}><input type="checkbox" aria-label={`Select ${account.name}`} checked={selectedAccountIds.includes(account.id)} onChange={(event) => setSelectedAccountIds((current) => event.target.checked ? [...new Set([...current, account.id])] : current.filter((id) => id !== account.id))} /><div><strong>{account.name} {account.isLocked && <span className="ac-badge pending">Locked</span>}</strong><small>{account.kind} ···· {account.maskedNumber} · {`$${(Number(account.balanceCents) / 100).toFixed(2)}`}</small></div><button type="button" className="ac-link" disabled={busy} onClick={() => void setAccountLocked(account.id, !account.isLocked)}>{account.isLocked ? "Unlock" : "Lock"}</button>{canAdjustBalance && (account.kind === "deposit" || canEditAccount) && <button type="button" className="ac-link" disabled={busy} title={account.kind === "deposit" ? "Credit, debit, or set this account balance with the available permissions" : "Set an exact balance with a reason; use Fund account to post a positive credit"} onClick={() => openBalanceAdjustment(account)}>Adjust balance</button>}<button type="button" className="ac-link" disabled={!canEditAccount || busy} title={canEditAccount ? "Edit account name" : "Full Administrator permission required"} onClick={() => { setEditingAccount(account.id); setEditAccountName(account.name); setEditAccountReason(""); }}>Edit account</button><button type="button" className="ac-link" disabled={busy} onClick={() => void exportStatement(account)}>Statement</button><button type="button" className="ac-link ac-danger-link" disabled={!canEditAccount || busy} title={canEditAccount ? "Permanently delete this account" : "Full Administrator permission required"} onClick={() => void deleteAccount(account)}>Delete</button></div>)}</div></> : <p>No accounts available.</p>}{editingAccount && <form className="ac-account-edit" onSubmit={saveAccount}><h3>Edit account name</h3><label>Account name<input value={editAccountName} maxLength={80} onChange={(e) => setEditAccountName(e.target.value)} required /></label><label>Reason for account update<textarea value={editAccountReason} maxLength={300} minLength={3} onChange={(e) => setEditAccountReason(e.target.value)} required /></label><p>Use Adjust balance for credited or debited entries, or to set an exact target balance.</p><button className="ac-primary" disabled={busy}>{busy ? "Saving…" : "Save account name"}</button><button type="button" className="ac-explorer-page" disabled={busy} onClick={() => setEditingAccount("")}>Cancel</button></form>}<label>Account to fund<select value={accountId} onChange={(e)=>{const nextId=e.target.value;setAccountId(nextId);if(accounts.find((a)=>a.id===nextId)?.kind!=="deposit")setDirection("credit");}} required><option value="">Select account</option>{accounts.map((a)=><option key={a.id} value={a.id}>{a.name} · {accountProductLabel(a)} ···· {a.maskedNumber}</option>)}</select></label>{!accounts.length && <p className="ac-permission-note">This customer has no accounts available to fund.</p>}<p className="ac-permission-note">Funding increases the displayed balance for every account type.</p><form onSubmit={fundCustomer}><label>Add funds ($)<input type="number" min="0.01" max="1000000" step="0.01" value={fund} onChange={(e)=>setFund(e.target.value)} required /></label><button className="ac-primary" disabled={busy || !accountId}>Fund account</button></form><hr /><form onSubmit={addTransaction}><label>History entry type<select value={historyDebitAllowed ? direction : "credit"} onChange={(e)=>setDirection(e.target.value as "credit"|"debit")}><option value="credit">Credit</option>{historyDebitAllowed && <option value="debit">Debit</option>}</select></label><label>Amount ($)<input type="number" min="0.01" max="1000000" step="0.01" value={amount} onChange={(e)=>setAmount(e.target.value)} required /></label><label>Description<input value={transactionName} onChange={(e)=>setTransactionName(e.target.value)} maxLength={120} required /></label><label>Details<input value={description} onChange={(e)=>setDescription(e.target.value)} maxLength={500} /></label><label>Date<input type="date" max={new Date().toISOString().slice(0,10)} value={date} onChange={(e)=>setDate(e.target.value)} required /></label><button className="ac-primary" disabled={busy || !accountId}>Add history transaction</button></form><CustomerHistoryGenerator key={selected} userId={selected} accounts={accounts} busy={busy} setBusy={setBusy} onRefresh={refreshSelectedHistory} /><h3 style={{ marginTop: 20 }}>Recent account activity</h3>{transactions.length ? <div className="ac-table-wrap"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>ACCOUNT</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>{transactions.map((t) => <tr key={t.id}><td>{String(t.date).slice(0, 10)}</td><td><strong>{t.name}</strong><small>{t.description || t.category || "Account activity"}</small></td><td>{t.accountName}</td><td>{Number(t.amountCents) < 0 ? "−" : "+"}${(Math.abs(Number(t.amountCents)) / 100).toFixed(2)}</td><td>{t.status}</td></tr>)}</tbody></table></div> : <p>No account activity yet.</p>}</>}</section>
    <section className="ac-panel ac-pad" style={{ gridColumn: "1 / -1" }}><h2>One-to-one customer chat</h2><p>Message customers within your authorized customer scope. Messages are saved in the database.</p>{selected ? <><div className="ac-case-list">{messages.map((m)=><article key={m.id}><strong>{m.sender === "staff" ? m.staffName : "Customer"}</strong><small>{new Date(m.createdAt).toLocaleString()}</small><p>{m.body}</p></article>)}</div><form onSubmit={sendMessage}><label>Message<textarea maxLength={4000} value={message} onChange={(e)=>setMessage(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Send message</button></form></> : <p>Select a customer in your scope to open their conversation.</p>}</section>
    {adjustingAccountId && adjustingAccount && <div className="ac-edit-overlay"><form className="ac-edit-dialog ac-balance-adjust-dialog" onSubmit={saveBalanceAdjustment} role="dialog" aria-modal="true" aria-labelledby="ac-balance-adjust-title">
      <div className="ac-panel-head"><div><h2 id="ac-balance-adjust-title">Quick balance adjustment</h2><p>{adjustingAccount.name} ···· {adjustingAccount.maskedNumber} · {selected}</p></div><button type="button" className="ac-link" disabled={busy} aria-label="Close balance adjustment" onClick={closeBalanceAdjustment}>Close</button></div>
      <div className="ac-edit-fields ac-balance-adjust-fields">
        <label>Adjustment type<select value={adjustmentMode} onChange={(event) => { const nextMode = event.target.value as "credit" | "debit" | "target"; setAdjustmentMode(nextMode); setAdjustmentAmount(""); setAdjustmentError(""); setAdjustmentName(nextMode === "debit" ? "Staff balance debit" : "Staff balance credit"); }}>
          {adjustingAccount.kind === "deposit" && <><option value="credit">Credit / add funds (+)</option><option value="debit">Debit / withdrawal (−)</option></>}
          {canEditAccount && <option value="target">Set exact balance (=)</option>}
        </select></label>
        <label>{adjustmentMode === "target" ? "Target balance ($)" : "Amount ($)"}<input type="number" step="0.01" min={adjustmentMode === "target" ? undefined : "0.01"} max="1000000" value={adjustmentAmount} onChange={(event) => setAdjustmentAmount(event.target.value)} required placeholder={adjustmentMode === "target" ? "e.g. -250.00" : "e.g. 250.00"} /></label>
      </div>
      {adjustmentMode === "target" ? <div className="ac-edit-fields ac-balance-adjust-fields"><label style={{ gridColumn: "1 / -1" }}>Reason for exact-balance adjustment<textarea value={adjustmentReason} minLength={3} maxLength={300} onChange={(event) => setAdjustmentReason(event.target.value)} required /></label><p className="ac-balance-adjust-note">A changed target is recorded as a ledger adjustment and statement transaction, with this reason in the audit log.</p></div> : <div className="ac-edit-fields ac-balance-adjust-fields">
        <label style={{ gridColumn: "1 / -1" }}>Transaction description<input value={adjustmentName} maxLength={120} onChange={(event) => setAdjustmentName(event.target.value)} required /></label>
        <label style={{ gridColumn: "1 / -1" }}>Details (optional)<input value={adjustmentDetails} maxLength={500} onChange={(event) => setAdjustmentDetails(event.target.value)} /></label>
        <label>Transaction date<input type="date" max={new Date().toISOString().slice(0, 10)} value={adjustmentDate} onChange={(event) => setAdjustmentDate(event.target.value)} required /></label>
      </div>}
      {showAdjustmentPreview && <div className={`ac-balance-adjust-preview${adjustmentPreviewCents < 0 ? " is-negative" : ""}`} role="status"><span>Balance preview</span><strong>{formatAdjustmentMoney(adjustmentCurrentCents)} <span aria-hidden="true">→</span> {formatAdjustmentMoney(adjustmentPreviewCents)}</strong>{adjustmentPreviewCents < 0 && <small>{adjustmentMode === "target" ? "This target will create an overdraft. The adjustment will be recorded and audited." : "This adjustment would leave the account negative. Debit transactions cannot overdraw; an Admin or Full Administrator can use exact-balance mode."}</small>}</div>}
      {adjustmentError && <p className="ac-error ac-edit-error" role="alert">{adjustmentError}</p>}
      <div className="ac-edit-actions"><button type="button" className="ac-explorer-page" onClick={closeBalanceAdjustment} disabled={busy}>Cancel</button><button className="ac-primary" disabled={busy}>{busy ? "Saving…" : adjustmentMode === "target" ? "Apply target balance" : "Post adjustment"}</button></div>
    </form></div>}
  </div>;
}
