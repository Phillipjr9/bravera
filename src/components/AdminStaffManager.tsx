import { useEffect, useState, type FormEvent } from "react";
import { apiAdminStaffCreate, apiAdminStaffList, apiAdminStaffUpdate, apiAdminStaffDelete, type StaffRecord } from "../utils/api";

const roleLabels: Record<StaffRecord["role"], string> = { super_admin: "Full Administrator", limited_admin: "Admin", compliance: "Compliance Officer", teller: "Teller" };

export function AdminStaffManager({ canManage, currentEmail }: { canManage: boolean; currentEmail: string }) {
  const [staff, setStaff] = useState<StaffRecord[] | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRecord["role"]>("limited_admin");
  const [password, setPassword] = useState("");
  const [passwordResets, setPasswordResets] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<Record<string, { name: string; email: string; role: StaffRecord["role"]; active: boolean }>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  async function load() {
    try { const result = await apiAdminStaffList(); setStaff(result.staff); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load staff accounts."); }
  }
  useEffect(() => { if (canManage) void load(); }, [canManage]);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy("create"); setError(""); setMessage("");
    try {
      await apiAdminStaffCreate({ name, email, role, password });
      setName(""); setEmail(""); setPassword(""); setMessage("Staff account created."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create staff account."); }
    finally { setBusy(""); }
  }
  async function save(member: StaffRecord) {
const change = changes[member.id] ?? { name: member.name, email: member.email, role: member.role, active: member.active };
    const reset = passwordResets[member.id] ?? "";
    setBusy(member.id); setError(""); setMessage("");
    try {
      await apiAdminStaffUpdate(member.id, { name: change.name, email: change.email, role: change.role, active: change.active, ...(reset ? { password: reset } : {}) });
      setPasswordResets((v) => ({ ...v, [member.id]: "" })); setMessage(`${member.name} updated.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update staff account."); }
    finally { setBusy(""); }
  }
  async function remove(member: StaffRecord) {
    if (!window.confirm(`Permanently remove ${member.name} (${member.email})? Their customer assignments will become unassigned; saved chat messages will be retained with the author name.`)) return;
    setBusy(member.id); setError(""); setMessage("");
    try { await apiAdminStaffDelete(member.id); setMessage(`${member.name} removed.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to remove staff account."); }
    finally { setBusy(""); }
  }
  if (!canManage) return <section className="ac-panel ac-pad"><h2>Staff &amp; permissions</h2><p>Staff controls require Full Administrator or Admin permission. Compliance Officers and Tellers cannot create staff, change roles, reset another staff member’s password, or deactivate staff.</p><div className="ac-disabled-actions"><button disabled>Create staff account</button><button disabled>Change staff role</button><button disabled>Reset staff password</button><button disabled>Deactivate staff</button></div><small>Unavailable · Your role cannot manage staff accounts.</small></section>;
  return <section className="ac-panel ac-pad"><h2>Staff &amp; permissions</h2><p>Administrator control: create staff accounts, change roles, reset passwords, and activate or deactivate staff. At least one active Full Administrator must remain.</p>{error && <p className="ac-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <form onSubmit={create} className="ac-two"><label>Staff name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></label><label>Staff email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label><label>Initial role<select value={role} onChange={(e) => setRole(e.target.value as StaffRecord["role"])}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Initial password (12+ characters)<input type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></label><button className="ac-primary" disabled={busy === "create"}>Create staff account</button></form>
    <h3 style={{ marginTop: 24 }}>Existing staff</h3>{!staff ? <p>Loading staff accounts…</p> : <div className="ac-table-wrap"><table><thead><tr><th>STAFF</th><th>ROLE</th><th>STATUS</th><th>RESET PASSWORD</th><th>ACTION</th></tr></thead><tbody>{staff.map((member) => { const change = changes[member.id] ?? { name: member.name, email: member.email, role: member.role, active: member.active }; return <tr key={member.id}><td><input aria-label={`Name for ${member.name}`} value={change.name} onChange={(e) => setChanges((v) => ({ ...v, [member.id]: { ...change, name: e.target.value } }))} /><input aria-label={`Email for ${member.name}`} type="email" value={change.email} onChange={(e) => setChanges((v) => ({ ...v, [member.id]: { ...change, email: e.target.value } }))} /></td><td><select aria-label={`Role for ${member.name}`} value={change.role} onChange={(e) => setChanges((v) => ({ ...v, [member.id]: { ...change, role: e.target.value as StaffRecord["role"] } }))}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td><td><select aria-label={`Status for ${member.name}`} value={change.active ? "active" : "inactive"} onChange={(e) => setChanges((v) => ({ ...v, [member.id]: { ...change, active: e.target.value === "active" } }))}><option value="active">Active</option><option value="inactive">Inactive</option></select></td><td><input aria-label={`New password for ${member.name}`} type="password" minLength={12} placeholder="Leave blank to keep" value={passwordResets[member.id] ?? ""} onChange={(e) => setPasswordResets((v) => ({ ...v, [member.id]: e.target.value }))} autoComplete="new-password" /></td><td><button className="ac-link" disabled={Boolean(busy)} onClick={() => void save(member)}>Save</button>{" · "}<button className="ac-link ac-danger-link" disabled={Boolean(busy) || member.email.toLowerCase() === currentEmail.toLowerCase()} title={member.email.toLowerCase() === currentEmail.toLowerCase() ? "You cannot remove the account currently in use" : "Remove staff account"} onClick={() => void remove(member)}>Remove</button></td></tr>; })}</tbody></table></div>}
  </section>;
}
