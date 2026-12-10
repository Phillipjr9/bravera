import { useEffect, useState } from "react";
import { apiProductControls, apiReissueCard, apiSetCardActive, apiStaffCards, apiUpdateProductControl, apiBulkSetCards, type ProductControl, type StaffCard } from "../utils/api";

export function AdminCards({ role }: { role: string }) {
  const canOperate = role === "super_admin" || role === "limited_admin";
  const [selected, setSelected] = useState<string[]>([]);
  const [cards, setCards] = useState<StaffCard[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const load = async () => { try { setCards((await apiStaffCards()).cards); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Unable to load cards."); } };
  useEffect(() => { void load(); }, []);
  async function act(id: string, action: "toggle" | "reissue", active?: boolean) {
    setBusy(id); setError("");
    try { if (action === "toggle") await apiSetCardActive(id, Boolean(active)); else await apiReissueCard(id); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Card update failed."); }
    finally { setBusy(""); }
  }
  async function bulk(active: boolean) {
    if (!selected.length || !window.confirm(`${active ? "Unfreeze" : "Freeze"} ${selected.length} selected card(s)?`)) return;
    setBusy("bulk"); setError("");
    try { await apiBulkSetCards(selected, active); setSelected([]); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Bulk card update failed."); }
    finally { setBusy(""); }
  }
  return <section className="ac-panel ac-pad"><h2>Card administration</h2><p>Freeze, unfreeze, or replace customer cards. Changes are scoped to your customer access and saved to the audit log.</p>{error && <p className="ac-error" role="alert">{error}</p>}{!cards ? <p>Loading cards…</p> : !cards.length ? <p>No cards found.</p> : <div className="ac-table-wrap"><div className="ac-bulk-toolbar"><span>{selected.length} selected</span><button className="ac-link" disabled={!canOperate || !selected.length || Boolean(busy)} onClick={() => void bulk(false)}>Freeze selected</button><button className="ac-link" disabled={!canOperate || !selected.length || Boolean(busy)} onClick={() => void bulk(true)}>Unfreeze selected</button></div><table><thead><tr><th><input type="checkbox" aria-label="Select all cards" checked={cards.length > 0 && cards.every((card) => selected.includes(card.id))} disabled={!canOperate} onChange={(event) => setSelected(event.target.checked ? cards.map((card) => card.id) : [])} /></th><th>CARD</th><th>HOLDER</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{cards.map((card) => <tr key={card.id}><td><input type="checkbox" aria-label={`Select ${card.label} ending ${card.last4}`} checked={selected.includes(card.id)} disabled={!canOperate} onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, card.id])] : current.filter((id) => id !== card.id))} /></td><td><strong>{card.label}</strong><small>{card.network} ···· {card.last4}</small></td><td>{card.holder}</td><td>{card.active ? "Active" : "Frozen"}</td><td><button className="ac-link" disabled={!canOperate || Boolean(busy)} onClick={() => void act(card.id, "toggle", !card.active)}>{card.active ? "Freeze" : "Unfreeze"}</button>{" · "}<button className="ac-link" disabled={!canOperate || Boolean(busy)} title={canOperate ? "Reissue card" : "Full Administrator or Limited Admin permission required"} onClick={() => void act(card.id, "reissue")}>Reissue</button></td></tr>)}</tbody></table></div>}{!canOperate && <small>Card actions require Full Administrator or Limited Admin access.</small>}</section>;
}

export function AdminLimits() {
  const [limits, setLimits] = useState<ProductControl[] | null>(null);
  const [values, setValues] = useState<Record<string, { daily: string; fee: string }>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  async function load() {
    try { const result = await apiProductControls(); setLimits(result.limits); setValues(Object.fromEntries(result.limits.map((x) => [x.productId, { daily: String(Number(x.dailyLimitCents) / 100), fee: String(Number(x.transferFeeCents) / 100) }]))); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load product limits."); }
  }
  useEffect(() => { void load(); }, []);
  async function save(productId: string) {
    const value = values[productId]; if (!value) return;
    const daily = Math.round(Number(value.daily) * 100); const fee = Math.round(Number(value.fee) * 100);
    if (!Number.isFinite(daily) || !Number.isFinite(fee) || daily < 0 || fee < 0) { setError("Enter non-negative dollar amounts."); return; }
    setBusy(productId); setError(""); setMessage("");
    try { await apiUpdateProductControl(productId, daily, fee); setMessage(`${productId} controls saved.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save controls."); }
    finally { setBusy(""); }
  }
  return <section className="ac-panel ac-pad"><h2>Limits &amp; fees</h2><p>Amounts are in dollars. Updates are saved to the database and audit log.</p>{error && <p className="ac-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}{!limits ? <p>Loading product controls…</p> : <div className="ac-two">{limits.map((item) => <form key={item.productId} className="ac-panel ac-pad" onSubmit={(e) => { e.preventDefault(); void save(item.productId); }}><h3>{item.productId}</h3><label>Daily limit ($)<input type="number" min="0" step="0.01" value={values[item.productId]?.daily ?? ""} onChange={(e) => setValues((v) => ({ ...v, [item.productId]: { ...v[item.productId], daily: e.target.value, fee: v[item.productId]?.fee ?? "0" } }))} required /></label><label>Transfer fee ($)<input type="number" min="0" step="0.01" value={values[item.productId]?.fee ?? ""} onChange={(e) => setValues((v) => ({ ...v, [item.productId]: { ...v[item.productId], fee: e.target.value, daily: v[item.productId]?.daily ?? "0" } }))} required /></label><button className="ac-primary" disabled={Boolean(busy)}>Save {busy === item.productId ? "…" : "changes"}</button></form>)}</div>}</section>;
}
