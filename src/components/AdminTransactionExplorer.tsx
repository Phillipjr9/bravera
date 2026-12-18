import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { apiStaffCorrectTransaction, apiStaffRemoveTransaction, apiStaffTransactionExplorer, type StaffTransactionRow } from "../utils/api";
import { staffTransactionDisplay } from "../utils/staffTransactionDisplay.js";

const PAGE_SIZE = 50;
const dollars = (cents: string | number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(cents) / 100);

export function AdminTransactionExplorer({ role }: { role: string }) {
  const canCorrect = role === "super_admin" || role === "limited_admin";
  const [rows, setRows] = useState<StaffTransactionRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<StaffTransactionRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setRows(null); setError(""); setNotice("");
    apiStaffTransactionExplorer({ q: search, status, from, to, limit: PAGE_SIZE, offset })
      .then((result) => { if (active) setRows(result.transactions); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Unable to load transactions."); });
    return () => { active = false; };
  // rows intentionally excluded: each filter/page change is a new request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status, from, to, offset, revision]);

  function beginEdit(row: StaffTransactionRow) {
    const display = staffTransactionDisplay(row);
    setEditing(row); setError(""); setNotice(""); setEditName(display.name); setEditAmount((Number(row.amountCents) / 100).toFixed(2));
    setEditDate(String(row.date).slice(0, 10)); setEditDescription(display.isStaffFunding ? display.description : row.description || "");
  }
  async function refreshAfterMissingTransaction(transactionId: string) {
    setEditing(null); setRows(null); setError(""); setNotice("");
    try {
      const result = await apiStaffTransactionExplorer({ q: search, status, from, to, limit: PAGE_SIZE, offset });
      setRows(result.transactions);
      setNotice(result.transactions.some((row) => row.id === transactionId)
        ? "The transaction is still in the refreshed list. No changes were saved; please try again."
        : "This transaction is no longer available in your current list. The list has been refreshed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to refresh transactions.");
    }
  }
  async function saveEdit(event: FormEvent) {
    event.preventDefault(); if (!editing) return;
    const amount = Number(editAmount);
    if (!Number.isFinite(amount) || Math.abs(amount) > 1000000) { setError("Enter an amount between -$1,000,000.00 and $1,000,000.00."); return; }
    setBusy(true); setError("");
    try {
      await apiStaffCorrectTransaction(editing.id, { name: editName.trim(), amountCents: Math.round(amount * 100), date: editDate, description: editDescription.trim() });
      setEditing(null); setRevision((value) => value + 1);
    } catch (err) {
      if (err instanceof Error && err.message === "Transaction not found.") await refreshAfterMissingTransaction(editing.id);
      else setError(err instanceof Error ? err.message : "Unable to correct transaction.");
    }
    finally { setBusy(false); }
  }
  async function remove(row: StaffTransactionRow) {
    const display = staffTransactionDisplay(row);
    const reversesBalance = row.status === "Posted";
    const confirmation = reversesBalance
      ? `Remove “${display.name}” for ${row.first} ${row.last}? Its posted amount will be reversed from the account balance.`
      : `Remove “${display.name}” for ${row.first} ${row.last}? This ${row.status.toLowerCase()} transaction will not change the account balance.`;
    if (!window.confirm(confirmation)) return;
    setBusy(true); setError("");
    try { await apiStaffRemoveTransaction(row.id); setRevision((value) => value + 1); }
    catch (err) {
      if (err instanceof Error && err.message === "Transaction not found.") await refreshAfterMissingTransaction(row.id);
      else setError(err instanceof Error ? err.message : "Unable to remove transaction.");
    }
    finally { setBusy(false); }
  }

  function exportCsv() {
    if (!rows?.length) return;
    const fields: (keyof StaffTransactionRow)[] = ["date", "first", "last", "userId", "accountName", "name", "amountCents", "status", "category", "method", "description"];
    const quote = (value: unknown) => {
      const text = String(value ?? "").replace(/[\r\n]+/g, " ");
      const safe = /^[\s]*[=+@\-\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [fields.join(","), ...rows.map((row) => {
      const display = staffTransactionDisplay(row);
      return fields.map((field) => {
        if (field === "amountCents") return quote(dollars(row.amountCents));
        if (field === "name") return quote(display.name);
        if (field === "description") return quote(display.isStaffFunding ? display.description : row.description);
        if (field === "category") return quote(display.category);
        if (field === "method") return quote(display.method);
        return quote(row[field]);
      }).join(",");
    })].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "bravera-transactions.csv"; link.click(); URL.revokeObjectURL(url);
  }

  return <section className="ac-panel">
    <div className="ac-panel-head"><div><h2>Transaction explorer</h2><p>Search and review posted, pending, and cancelled customer activity.</p></div><button className="ac-primary" onClick={exportCsv} disabled={!rows?.length}><Download size={15} /> Export this page</button></div>
    <form className="ac-explorer-filters" onSubmit={(event) => { event.preventDefault(); setOffset(0); setSearch(query.trim()); }}>
      <label className="ac-explorer-search"><span>Search</span><div><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Customer, account, description…" /></div></label>
      <label>Status<select value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }}><option value="">All statuses</option><option>Posted</option><option>Pending</option><option>Cancelled</option></select></label>
      <label>From<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setOffset(0); }} /></label>
      <label>To<input type="date" value={to} onChange={(event) => { setTo(event.target.value); setOffset(0); }} /></label>
      <button className="ac-primary" type="submit">Search</button>
    </form>
    {notice && <div className="ac-empty" role="status">{notice}</div>}
    {error ? <div className="ac-empty ac-error" role="alert">{error}</div> : !rows ? <div className="ac-empty">Loading transactions…</div> : rows.length === 0 ? <div className="ac-empty">No transactions match these filters.</div> : <div className="ac-table-wrap"><table><thead><tr><th>DATE</th><th>CUSTOMER</th><th>ACCOUNT</th><th>ACTIVITY</th><th>AMOUNT</th><th>STATUS</th><th className="ac-txn-actions">ACTIONS</th></tr></thead><tbody>{rows.map((row) => { const display = staffTransactionDisplay(row); return <tr key={row.id}><td>{new Date(`${String(row.date).slice(0, 10)}T00:00:00`).toLocaleDateString()}</td><td><strong>{row.first} {row.last}</strong><small>{row.userId}</small></td><td>{row.accountName}</td><td><strong>{display.name}</strong><small>{display.description}</small></td><td className={Number(row.amountCents) < 0 ? "ac-amount-debit" : "ac-amount-credit"}>{dollars(row.amountCents)}</td><td><span className="ac-badge">{row.status}</span></td><td className="ac-txn-actions"><button className="ac-link" disabled={!canCorrect || busy} title={canCorrect ? "Correct transaction" : "Full Administrator or Admin permission required"} onClick={() => beginEdit(row)}>Edit</button>{" · "}<button className="ac-link ac-danger-link" disabled={!canCorrect || busy} title={canCorrect ? (row.status === "Posted" ? "Remove and reverse posted amount" : "Remove without changing account balance") : "Full Administrator or Admin permission required"} onClick={() => void remove(row)}>Remove</button></td></tr>; })}</tbody></table></div>}
    {editing && <div className="ac-edit-overlay"><form className="ac-edit-dialog" onSubmit={saveEdit} aria-labelledby="ac-edit-title"><div className="ac-panel-head"><div><h2 id="ac-edit-title">Correct transaction</h2><p>{editing.first} {editing.last} · {editing.accountName}</p></div><button type="button" className="ac-link" onClick={() => setEditing(null)}>Close</button></div><div className="ac-edit-fields"><label>Description<input value={editName} maxLength={120} onChange={(event) => setEditName(event.target.value)} required /></label><label>Amount ($)<input type="number" step="0.01" min="-1000000" max="1000000" value={editAmount} onChange={(event) => setEditAmount(event.target.value)} required /></label><label>Date<input type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} required /></label><label>Additional details<input value={editDescription} maxLength={500} onChange={(event) => setEditDescription(event.target.value)} /></label></div>{error && <p className="ac-error ac-edit-error" role="alert">{error}</p>}<div className="ac-edit-actions"><button type="button" className="ac-explorer-page" onClick={() => setEditing(null)} disabled={busy}>Cancel</button><button className="ac-primary" disabled={busy}>{busy ? "Saving…" : "Save correction"}</button></div></form></div>}
    <div className="ac-explorer-pagination"><span>{rows?.length ? `Showing ${offset + 1}–${offset + rows.length}` : "No results"}</span><div><button className="ac-explorer-page" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ChevronLeft size={16} /> Previous</button><button className="ac-explorer-page" disabled={!rows || rows.length < PAGE_SIZE} onClick={() => setOffset(offset + PAGE_SIZE)}>Next <ChevronRight size={16} /></button></div></div>
  </section>;
}
