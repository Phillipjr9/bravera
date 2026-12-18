import { useEffect, useState, type FormEvent } from "react";
import { apiGetSupportContact, apiSetSupportContact } from "../utils/api";

export function AdminPlatformSettings({ role }: { role: string }) {
  const canEdit = role === "super_admin" || role === "limited_admin";
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { apiGetSupportContact().then((value) => { setEmail(value.email); setPhone(value.phone); }).catch((e) => setError(e instanceof Error ? e.message : "Unable to load support contacts.")); }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try { await apiSetSupportContact({ email, phone }); setMessage("Customer support contacts saved."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save support contacts."); }
    finally { setBusy(false); }
  }
  return <section className="ac-panel ac-pad ac-platform-settings"><h2>Customer support contacts</h2><p>These contacts appear in the customer support chat. They are contact details only; no email or phone service is connected.</p>{error && <p className="ac-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}<form onSubmit={save}><label>Support email<input type="email" maxLength={254} value={email} disabled={!canEdit || busy} onChange={(e) => setEmail(e.target.value)} placeholder="support@example.com" /></label><label>Support phone<input type="tel" maxLength={32} value={phone} disabled={!canEdit || busy} onChange={(e) => setPhone(e.target.value)} placeholder="+1 800 555 0100" /></label><button className="ac-primary" disabled={!canEdit || busy}>{busy ? "Saving…" : "Save support contacts"}</button></form>{!canEdit && <small>Full Administrator or Admin permission required to change customer support contacts.</small>}</section>;
}
