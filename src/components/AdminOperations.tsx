import { useEffect, useState } from "react";
import { apiProductControls, apiUpdateProductControl, type ProductControl } from "../utils/api";

export function AdminCards(_props: { role: string }) {
  return <section className="ac-panel ac-pad"><h2>Card administration unavailable</h2><p>Card status, replacement, and related actions require a verified card-issuing provider. No card changes can be made from this console.</p></section>;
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
  return <section className="ac-panel ac-pad"><h2>Limits &amp; fees</h2><p>Provider-backed limits and fees are unavailable. No changes can be applied from this console.</p>{error && <p className="ac-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}{!limits ? <p>Loading product controls…</p> : !limits.length ? <p>Provider limits are unavailable. No controls are configured.</p> : <div className="ac-two">{limits.map((item) => <form key={item.productId} className="ac-panel ac-pad" onSubmit={(e) => { e.preventDefault(); void save(item.productId); }}><h3>{item.productId}</h3><label>Daily limit ($)<input type="number" min="0" step="0.01" value={values[item.productId]?.daily ?? ""} onChange={(e) => setValues((v) => ({ ...v, [item.productId]: { ...v[item.productId], daily: e.target.value, fee: v[item.productId]?.fee ?? "0" } }))} required /></label><label>Transfer fee ($)<input type="number" min="0" step="0.01" value={values[item.productId]?.fee ?? ""} onChange={(e) => setValues((v) => ({ ...v, [item.productId]: { ...v[item.productId], fee: e.target.value, daily: v[item.productId]?.daily ?? "0" } }))} required /></label><button className="ac-primary" disabled={Boolean(busy)}>Save {busy === item.productId ? "…" : "changes"}</button></form>)}</div>}</section>;
}
