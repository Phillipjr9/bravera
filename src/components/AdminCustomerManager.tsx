import { useEffect, useState, type FormEvent } from "react";
import { apiAddCustomerTransaction, apiGenerateCustomerTransactions, apiCreateCustomer, apiCreateCustomerAccount, apiFundCustomer, apiSendStaffMessage, apiStaffAccounts, apiStaffUpdateAccount, apiStaffDeleteAccount, apiStaffSetAccountLocked, apiStaffBulkLockAccounts, apiStaffAccountStatement, apiStaffMessages, apiStaffTransactions, apiStaffUsers, type StaffAccount, type StaffBankingUser, type StaffChatMessage, type StaffTransaction } from "../utils/api";

export function AdminCustomerManager({ role }: { role: string }) {
  const canEditAccount = role === "super_admin";
  const historyTemplates = [
    { category: "Payroll", direction: "credit" as const, names: ["Salary payment", "Payroll deposit"] },
    { category: "Cash deposit", direction: "credit" as const, names: ["Branch cash deposit", "ATM cash deposit"] },
    { category: "Refund", direction: "credit" as const, names: ["Card purchase refund", "Merchant refund"] },
    { category: "Interest", direction: "credit" as const, names: ["Monthly interest", "Savings interest"] },
    { category: "Card purchase", direction: "debit" as const, names: ["Grocery purchase", "Online purchase", "Restaurant payment"] },
    { category: "Bill payment", direction: "debit" as const, names: ["Utility bill", "Phone bill", "Internet bill"] },
    { category: "ATM withdrawal", direction: "debit" as const, names: ["ATM withdrawal", "Cash withdrawal"] },
    { category: "Transfer", direction: "debit" as const, names: ["Online transfer", "Account transfer"] },
    { category: "Bank fee", direction: "debit" as const, names: ["Monthly service fee", "Transfer fee"] },
  ];
  const [customers, setCustomers] = useState<StaffBankingUser[]>([]);
  const [selected, setSelected] = useState("");
  const [messages, setMessages] = useState<StaffChatMessage[]>([]);
  const [transactions, setTransactions] = useState<StaffTransaction[]>([]);
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [editingAccount, setEditingAccount] = useState("");
  const [editAccountName, setEditAccountName] = useState("");
  const [editAccountBalance, setEditAccountBalance] = useState("");
  const [editAccountReason, setEditAccountReason] = useState("");
  const [first, setFirst] = useState(""); const [last, setLast] = useState(""); const [email, setEmail] = useState(""); const [userId, setUserId] = useState(""); const [password, setPassword] = useState("");
  const [historyNotice, setHistoryNotice] = useState("");
  const [historyStart, setHistoryStart] = useState(() => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString().slice(0, 10); });
  const [historyEnd, setHistoryEnd] = useState(new Date().toISOString().slice(0, 10));
  const [historyThroughToday, setHistoryThroughToday] = useState(true);
  const [historyCadence, setHistoryCadence] = useState<"daily" | "weekly" | "monthly" | "yearly">("weekly");
  const [historyPerPeriod, setHistoryPerPeriod] = useState("2");
  const [historyAccountId, setHistoryAccountId] = useState("all");
  const [historyRandomize, setHistoryRandomize] = useState(true); const [fund, setFund] = useState(""); const [newAccountType, setNewAccountType] = useState("checking"); const [amount, setAmount] = useState(""); const [direction, setDirection] = useState<"credit"|"debit">("credit"); const [transactionCategory, setTransactionCategory] = useState("Payroll"); const [transactionName, setTransactionName] = useState(""); const [description, setDescription] = useState(""); const [date, setDate] = useState(new Date().toISOString().slice(0,10)); const [message, setMessage] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function loadCustomers() { const result = await apiStaffUsers(); setCustomers(result.users); }
  async function loadMessages(id: string) { setMessages((await apiStaffMessages(id)).messages); }
  async function loadTransactions(id: string) { setTransactions((await apiStaffTransactions(id)).transactions); }
  async function loadAccounts(id: string) { const result = await apiStaffAccounts(id); setAccounts(result.accounts); setAccountId((current) => result.accounts.some((a) => a.id === current) ? current : result.accounts.find((a) => a.kind === "deposit")?.id || ""); }
  async function createAccount(event: FormEvent) { event.preventDefault(); if (!selected) return; const customer = customers.find((user) => user.userId === selected); const accountName = `${customer?.first ?? ""} ${customer?.last ?? ""}`.trim(); if (!accountName) { setError("Customer name is unavailable. Refresh the customer list and try again."); return; } setBusy(true); setError(""); try { await apiCreateCustomerAccount(selected, accountName, newAccountType); await loadAccounts(selected); } catch (e) { setError(e instanceof Error ? e.message : "Unable to open account."); } finally { setBusy(false); } }
  async function saveAccount(event: FormEvent) {
    event.preventDefault(); if (!selected || !editingAccount) return;
    const value = Number(editAccountBalance);
    if (!Number.isFinite(value) || Math.abs(value) > 1000000) { setError("Enter a balance between -$1,000,000.00 and $1,000,000.00."); return; }
    setBusy(true); setError("");
    try {
      await apiStaffUpdateAccount(selected, editingAccount, { name: editAccountName.trim(), balanceCents: Math.round(value * 100), reason: editAccountReason.trim() });
      setEditingAccount(""); setEditAccountReason(""); await loadAccounts(selected); await loadTransactions(selected);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update account."); }
    finally { setBusy(false); }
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
  useEffect(() => { setSelectedAccountIds([]); if (!selected) { setMessages([]); setTransactions([]); setAccounts([]); setAccountId(""); return; } let cancelled = false; const refreshMessages = async () => { try { const result = await apiStaffMessages(selected); if (!cancelled) setMessages(result.messages); } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load chat."); } }; void refreshMessages(); const timer = window.setInterval(() => void refreshMessages(), 5000); void loadTransactions(selected).catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load transaction history."); }); void loadAccounts(selected).catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load accounts."); }); return () => { cancelled = true; window.clearInterval(timer); }; }, [selected]);
  async function create(event: FormEvent) { event.preventDefault(); setBusy(true); setError("");
    try { const result = await apiCreateCustomer({ first, last, email, userId: userId || undefined, password }); setFirst(""); setLast(""); setEmail(""); setUserId(""); setPassword(""); setSelected(result.user.userId); await loadCustomers(); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to create customer."); } finally { setBusy(false); }
  }
  async function fundCustomer(event: FormEvent) { event.preventDefault(); if (!selected) return; setBusy(true); setError("");
    try { await apiFundCustomer(selected, Number(fund), accountId); setFund(""); await Promise.all([loadTransactions(selected), loadAccounts(selected)]); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to add funds."); } finally { setBusy(false); }
  }
  function randomizeHistoryEntry() {
    const template = historyTemplates[Math.floor(Math.random() * historyTemplates.length)];
    const name = template.names[Math.floor(Math.random() * template.names.length)];
    const cents = 100 + Math.floor(Math.random() * 499900);
    setDirection(template.direction); setTransactionCategory(template.category); setTransactionName(name);
    setDescription(`Sample ${template.category.toLowerCase()} transaction`); setAmount((cents / 100).toFixed(2));
  }
  function estimateHistoryEvents() {
    const endDate = historyThroughToday ? new Date().toISOString().slice(0, 10) : historyEnd;
    const startMs = Date.parse(`${historyStart}T00:00:00Z`), endMs = Date.parse(`${endDate}T00:00:00Z`), per = Number(historyPerPeriod);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs || !Number.isInteger(per) || per < 1 || per > 5) return 0;
    const days = Math.floor((endMs - startMs) / 86400000) + 1, start = new Date(startMs), end = new Date(endMs);
    const periods = historyCadence === "daily" ? days : historyCadence === "weekly" ? Math.ceil(days / 7) : historyCadence === "monthly" ? (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1 : end.getUTCFullYear() - start.getUTCFullYear() + 1;
    const eligible = historyAccountId === "all" ? accounts.filter((item) => ["deposit", "credit", "loan"].includes(item.kind)).length : 1;
    return Math.max(0, periods) * per * eligible;
  }
  async function generateHistory() {
    if (!selected) return;
    const endDate = historyThroughToday ? new Date().toISOString().slice(0, 10) : historyEnd;
    const estimated = estimateHistoryEvents();
    if (!estimated || estimated > 250000) { setError("Choose a valid range up to the 250,000-event safety limit."); return; }
    if (!window.confirm(`Create approximately ${estimated.toLocaleString()} historical entries from ${historyStart} through ${endDate}? Account balances and transaction history will be updated.`)) return;
    setBusy(true); setError("");
    try {
      const result = await apiGenerateCustomerTransactions(selected, { startDate: historyStart, endDate, cadence: historyCadence, perPeriod: Number(historyPerPeriod), accountId: historyAccountId, randomize: historyRandomize });
      setHistoryNotice(`${result.eventsGenerated ?? result.count} account transactions created.`);
      await Promise.all([loadTransactions(selected), loadAccounts(selected)]);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to generate transaction history."); }
    finally { setBusy(false); }
  }
  async function addTransaction(event: FormEvent) { event.preventDefault(); if (!selected) return; setBusy(true); setError("");
    try { await apiAddCustomerTransaction(selected, { amount: Number(amount), direction, name: transactionName, description, category: transactionCategory, date, accountId }); setAmount(""); setTransactionName(""); setDescription(""); await Promise.all([loadTransactions(selected), loadAccounts(selected)]); setError(""); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to add transaction."); } finally { setBusy(false); }
  }
  async function sendMessage(event: FormEvent) { event.preventDefault(); if (!selected || !message.trim()) return; setBusy(true); setError("");
    try { await apiSendStaffMessage(selected, message); setMessage(""); await loadMessages(selected); }
    catch(e) { setError(e instanceof Error ? e.message : "Unable to send message."); } finally { setBusy(false); }
  }
  return <div className="ac-two" style={{ marginTop: 20 }}>
    <section className="ac-panel ac-pad"><h2>Create customer account</h2><p>Creates a database customer and a checking account. The initial password is set here.</p><form onSubmit={create}><label>First name<input value={first} onChange={(e)=>setFirst(e.target.value)} required /></label><label>Last name<input value={last} onChange={(e)=>setLast(e.target.value)} required /></label><label>Email<input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} required /></label><label>User ID (optional)<input value={userId} onChange={(e)=>setUserId(e.target.value)} /></label><label>Temporary password (8+ characters)<input type="password" minLength={8} value={password} onChange={(e)=>setPassword(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Create customer</button></form></section>
    <section className="ac-panel ac-pad"><h2>Customer funding &amp; transaction history</h2><label>Customer<select value={selected} onChange={(e)=>setSelected(e.target.value)}><option value="">Select a customer</option>{customers.map((u)=><option key={u.userId} value={u.userId}>{u.first} {u.last} · {u.userId}</option>)}</select></label>{error && <p className="ac-error" role="alert">{error}</p>}{selected && <><form onSubmit={createAccount}><h3>Open another account</h3><label>Account name<input value={customers.find((user) => user.userId === selected)?.first && customers.find((user) => user.userId === selected)?.last ? `${customers.find((user) => user.userId === selected)?.first} ${customers.find((user) => user.userId === selected)?.last}` : ""} readOnly /></label><label>Account type<select value={newAccountType} onChange={(e)=>setNewAccountType(e.target.value)}><option value="checking">Checking</option><option value="savings">Savings</option><option value="business">Business checking</option><option value="private_checking">Private checking</option><option value="credit_card">Credit card</option><option value="personal_loan">Personal loan</option><option value="mortgage">Mortgage</option><option value="escrow">Escrow</option><option value="investment">Investment account</option></select></label><button className="ac-primary" disabled={busy}>Open account</button></form><h3 style={{ marginTop: 20 }}>Customer accounts</h3>{!canEditAccount && <p className="ac-permission-note">Admins can add funds and credit/debit history entries for customers they created. Direct target-balance edits and account deletion require Full Administrator access.</p>}{accounts.length ? <><div className="ac-account-bulk"><span>{selectedAccountIds.length} selected</span><button type="button" className="ac-link" disabled={!selected || !selectedAccountIds.length || busy} onClick={() => void bulkLockAccounts(true)}>Lock selected</button><button type="button" className="ac-link" disabled={!selected || !selectedAccountIds.length || busy} onClick={() => void bulkLockAccounts(false)}>Unlock selected</button></div><div className="ac-account-list">{accounts.map((account) => <div className="ac-account-row" key={account.id}><input type="checkbox" aria-label={`Select ${account.name}`} checked={selectedAccountIds.includes(account.id)} onChange={(event) => setSelectedAccountIds((current) => event.target.checked ? [...new Set([...current, account.id])] : current.filter((id) => id !== account.id))} /><div><strong>{account.name} {account.isLocked && <span className="ac-badge pending">Locked</span>}</strong><small>{account.kind} ···· {account.maskedNumber} · {`$${(Number(account.balanceCents) / 100).toFixed(2)}`}</small></div><button type="button" className="ac-link" disabled={busy} onClick={() => void setAccountLocked(account.id, !account.isLocked)}>{account.isLocked ? "Unlock" : "Lock"}</button><button type="button" className="ac-link" disabled={!canEditAccount || busy} title={canEditAccount ? "Edit account name and balance" : "Full Administrator permission required"} onClick={() => { setEditingAccount(account.id); setEditAccountName(account.name); setEditAccountBalance((Number(account.balanceCents) / 100).toFixed(2)); setEditAccountReason(""); }}>Edit account</button><button type="button" className="ac-link" disabled={busy} onClick={() => void exportStatement(account)}>Statement</button><button type="button" className="ac-link ac-danger-link" disabled={!canEditAccount || busy} title={canEditAccount ? "Permanently delete this account" : "Full Administrator permission required"} onClick={() => void deleteAccount(account)}>Delete</button></div>)}</div></> : <p>No accounts available.</p>}{editingAccount && <form className="ac-account-edit" onSubmit={saveAccount}><h3>Edit account · Full Administrator</h3><label>Account name<input value={editAccountName} maxLength={80} onChange={(e) => setEditAccountName(e.target.value)} required /></label><label>Target balance ($)<input type="number" step="0.01" min="-1000000" max="1000000" value={editAccountBalance} onChange={(e) => setEditAccountBalance(e.target.value)} required /></label><label>Reason for adjustment<textarea value={editAccountReason} maxLength={300} minLength={3} onChange={(e) => setEditAccountReason(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>{busy ? "Saving…" : "Save account change"}</button><button type="button" className="ac-explorer-page" onClick={() => setEditingAccount("")}>Cancel</button></form>}<label>Deposit account<select value={accountId} onChange={(e)=>setAccountId(e.target.value)} required><option value="">Select account</option>{accounts.filter((a)=>a.kind === "deposit").map((a)=><option key={a.id} value={a.id}>{a.name} ···· {a.maskedNumber}</option>)}</select></label><form onSubmit={fundCustomer}><label>Add funds ($)<input type="number" min="0.01" step="0.01" value={fund} onChange={(e)=>setFund(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Fund account</button></form><hr /><div className="ac-history-generator"><h3>Ledger history generator</h3><p>Generate dated activity across eligible customer accounts, following the selected cadence through today or a chosen end date. Generated events update account balances and transaction history.</p><div className="ac-history-grid"><label>Start date<input type="date" max={new Date().toISOString().slice(0,10)} value={historyStart} onChange={(e)=>setHistoryStart(e.target.value)} /></label><label>End date<input type="date" max={new Date().toISOString().slice(0,10)} disabled={historyThroughToday} value={historyThroughToday ? new Date().toISOString().slice(0,10) : historyEnd} onChange={(e)=>setHistoryEnd(e.target.value)} /></label><label>Cadence<select value={historyCadence} onChange={(e)=>setHistoryCadence(e.target.value as typeof historyCadence)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label><label>Events per period (1–5)<input type="number" min="1" max="5" step="1" value={historyPerPeriod} onChange={(e)=>setHistoryPerPeriod(e.target.value)} /></label><label>Account<select value={historyAccountId} onChange={(e)=>setHistoryAccountId(e.target.value)}><option value="all">All eligible accounts</option>{accounts.filter((item)=>["deposit", "credit", "loan"].includes(item.kind)).map((item)=><option key={item.id} value={item.id}>{item.name} ···· {item.maskedNumber}</option>)}</select></label></div><div className="ac-history-options"><label><input type="checkbox" checked={historyThroughToday} onChange={(e)=>setHistoryThroughToday(e.target.checked)} /> Through present day</label><label><input type="checkbox" checked={historyRandomize} onChange={(e)=>setHistoryRandomize(e.target.checked)} /> Randomize dates, amounts, and descriptions</label><span>Estimated events: {estimateHistoryEvents().toLocaleString()}</span></div><button type="button" className="ac-primary" disabled={busy || !selected || !estimateHistoryEvents() || estimateHistoryEvents() > 250000} onClick={()=>void generateHistory()}>{busy ? "Generating…" : "Generate history"}</button>{historyNotice && <p role="status">{historyNotice}</p>}</div><hr /><form onSubmit={addTransaction}><div style={{display:"flex",gap:10,alignItems:"end",flexWrap:"wrap"}}><label>Transaction type<select value={`${direction}:${transactionCategory}`} onChange={(e)=>{const [nextDirection,nextCategory]=e.target.value.split(":");setDirection(nextDirection as "credit"|"debit");setTransactionCategory(nextCategory);}}>{historyTemplates.map((item)=><option key={item.category} value={`${item.direction}:${item.category}`}>{item.category} · {item.direction}</option>)}</select></label><button type="button" className="ac-link" disabled={busy} onClick={randomizeHistoryEntry}>Randomize sample</button></div><label>Amount ($)<input type="number" min="0.01" max="1000000" step="0.01" value={amount} onChange={(e)=>setAmount(e.target.value)} required /></label><label>Description<input value={transactionName} onChange={(e)=>setTransactionName(e.target.value)} maxLength={120} required /></label><label>Details<input value={description} onChange={(e)=>setDescription(e.target.value)} maxLength={500} /></label><label>Date<input type="date" max={new Date().toISOString().slice(0,10)} value={date} onChange={(e)=>setDate(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Add history transaction</button></form><h3 style={{ marginTop: 20 }}>Recent account activity</h3>{transactions.length ? <div className="ac-table-wrap"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>ACCOUNT</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>{transactions.map((t) => <tr key={t.id}><td>{String(t.date).slice(0, 10)}</td><td><strong>{t.name}</strong><small>{t.description || t.category || "Account activity"}</small></td><td>{t.accountName}</td><td>{Number(t.amountCents) < 0 ? "−" : "+"}${(Math.abs(Number(t.amountCents)) / 100).toFixed(2)}</td><td>{t.status}</td></tr>)}</tbody></table></div> : <p>No account activity yet.</p>}</>}</section>
    <section className="ac-panel ac-pad" style={{ gridColumn: "1 / -1" }}><h2>One-to-one customer chat</h2><p>Admin can message only customers they created. Messages are saved in the database.</p>{selected ? <><div className="ac-case-list">{messages.map((m)=><article key={m.id}><strong>{m.sender === "staff" ? m.staffName : "Customer"}</strong><small>{new Date(m.createdAt).toLocaleString()}</small><p>{m.body}</p></article>)}</div><form onSubmit={sendMessage}><label>Message<textarea maxLength={4000} value={message} onChange={(e)=>setMessage(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Send message</button></form></> : <p>Select a customer you created to open their conversation.</p>}</section>
  </div>;
}
