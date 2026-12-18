import { useEffect, useState } from "react";
import { apiStaffDisputes, apiUpdateStaffDispute, apiIssueDisputeRefund, type StaffDispute } from "../utils/api";

const money = (cents: string | number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(cents) / 100);
export function AdminDisputes({ role }: { role: string }) {
  const canRefund = role === "super_admin" || role === "limited_admin";
  const [items, setItems] = useState<StaffDispute[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { status: StaffDispute["status"]; resolution: string }>>({});
  async function load() {
    try { const result = await apiStaffDisputes(); setItems(result.disputes); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load disputes."); }
  }
  useEffect(() => { void load(); }, []);
  async function save(item: StaffDispute) {
    const draft = drafts[item.id] || { status: item.status, resolution: item.resolution || "" };
    setBusy(item.id); setError("");
    try { await apiUpdateStaffDispute(item.id, draft.status, draft.resolution); setDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update dispute."); }
    finally { setBusy(""); }
  }
  async function refund(item: StaffDispute) {
    if (!window.confirm(`Issue a refund of ${money(Math.abs(Number(item.amountCents)))} to ${item.first} ${item.last}? This will post a credit to their account and cannot be undone.`)) return;
    setBusy(item.id); setError("");
    try { await apiIssueDisputeRefund(item.id); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to issue refund."); }
    finally { setBusy(""); }
  }
  return <section className="ac-panel"><div className="ac-panel-head"><div><h2>Transaction disputes</h2><p>Internal review queue; no external claims processor is connected.</p></div><button className="ac-explorer-page" onClick={() => void load()}>Refresh</button></div>{error && <p className="ac-error" role="alert" style={{ padding: "0 20px" }}>{error}</p>}{!items ? <div className="ac-empty">Loading disputes…</div> : !items.length ? <div className="ac-empty">No transaction disputes have been filed.</div> : <div className="ac-disputes-list">{items.map((item) => { const draft = drafts[item.id] || { status: item.status, resolution: item.resolution || "" }; return <article className="ac-dispute-card" key={item.id}><div className="ac-dispute-head"><div><strong>{item.first} {item.last}</strong><small>{item.userId} · {item.transactionName} · {money(item.amountCents)}</small></div><span className="ac-badge">{item.status}</span></div><p><strong>{item.reason}</strong> · {item.details}</p><small>Transaction {item.transactionId} · {new Date(item.transactionDate).toLocaleDateString()} · Filed {new Date(item.createdAt).toLocaleString()}</small><div className="ac-dispute-controls"><label>Status<select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...draft, status: event.target.value as StaffDispute["status"] } }))}><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="rejected">Rejected</option></select></label><label>Resolution note<textarea maxLength={2000} value={draft.resolution} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...draft, resolution: event.target.value } }))} placeholder="Record the review outcome" /></label><button className="ac-primary" disabled={Boolean(busy)} onClick={() => void save(item)}>{busy === item.id ? "Saving…" : "Save review"}</button><button className="ac-explorer-page" disabled={!canRefund || Number(item.amountCents) >= 0 || Boolean(item.refundTransactionId) || Boolean(busy)} title={!canRefund ? "Full Administrator or Admin permission required" : Number(item.amountCents) >= 0 ? "A credit transaction cannot be refunded by this workflow" : item.refundTransactionId ? "Already refunded" : "Issue a ledger credit to the customer"} onClick={() => void refund(item)}>{item.refundTransactionId ? "Refund issued" : "Issue refund"}</button></div>{item.refundTransactionId && <small>Refund posted {item.refundedAt ? new Date(item.refundedAt).toLocaleString() : ""} · {item.refundTransactionId}</small>}</article>; })}</div>}</section>;
}
