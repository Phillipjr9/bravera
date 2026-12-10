import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowRight, CreditCard, FileClock, LayoutDashboard, LockKeyhole, LogOut, Search, Settings2, ShieldCheck, ShieldAlert, Users, Wallet } from "lucide-react";
import { apiChangeStaffPassword, apiSetCustomerAccess, apiSetCustomerPin, apiStaffAudit, apiStaffLogin, apiStaffLogout, apiStaffSession, apiStaffUsers, type StaffBankingUser, type StaffAuditEntry } from "../utils/api";
import { AdminMonitoring } from "../components/AdminMonitoring";
import { AdminCards, AdminLimits } from "../components/AdminOperations";
import { AdminStaffManager } from "../components/AdminStaffManager";
import { AdminCustomerManager } from "../components/AdminCustomerManager";
import "../styles/admin-console.css";

type Staff = Awaited<ReturnType<typeof apiStaffSession>>;
type Tab = "Overview" | "Customers" | "Monitoring" | "Cards" | "Limits & fees" | "Audit log" | "Settings";
const navigation: { label: Tab; icon: typeof Users }[] = [
  { label: "Overview", icon: LayoutDashboard }, { label: "Customers", icon: Users },
  { label: "Monitoring", icon: Activity }, { label: "Cards", icon: CreditCard },
  { label: "Limits & fees", icon: Wallet }, { label: "Audit log", icon: FileClock },
  { label: "Settings", icon: Settings2 },
];
const roles: Record<Staff["role"], string> = { super_admin: "Super Admin", limited_admin: "Limited Admin", compliance: "Compliance Officer", teller: "Teller" };
const unavailable: Record<Exclude<Tab, "Overview" | "Customers" | "Settings">, { description: string; actions: string[] }> = {
  Monitoring: { description: "Review alerts and investigate suspicious activity in one place.", actions: ["Assign case", "Add case note", "Mark investigating", "Dismiss case", "File SAR"] },
  Cards: { description: "Manage card security and replacement requests.", actions: ["Freeze card", "Unfreeze card", "Reissue card"] },
  "Limits & fees": { description: "Review and manage product limits and fee schedules.", actions: ["Edit limits", "Update fee schedule"] },
  "Audit log": { description: "Review staff activity and export an audit trail.", actions: ["View audit entries", "Export CSV"] },
};

export function AdminDashboard() {
  const [staff, setStaff] = useState<Staff | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("Overview");
  const [users, setUsers] = useState<StaffBankingUser[] | null>(null);
  const [usersError, setUsersError] = useState("");
  const [audit, setAudit] = useState<StaffAuditEntry[] | null>(null);
  const [auditError, setAuditError] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [pin, setPin] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => { apiStaffSession().then(setStaff).catch(() => {}).finally(() => setChecking(false)); }, []);
  useEffect(() => {
    if (!staff || !["super_admin", "limited_admin"].includes(staff.role)) { setUsers(null); return; }
    setUsersError("");
    apiStaffUsers().then((result) => setUsers(result.users)).catch((err) => setUsersError(err instanceof Error ? err.message : "Unable to load customers."));
  }, [staff]);
  useEffect(() => {
    if (!staff || tab !== "Audit log") return;
    setAudit(null); setAuditError("");
    apiStaffAudit().then((result) => setAudit(result.entries)).catch((err) => setAuditError(err instanceof Error ? err.message : "Unable to load audit log."));
  }, [staff, tab]);
  function exportAudit() {
    if (!audit) return;
    const escapeCell = (value: unknown) => {
      const text = String(value ?? "");
      // Prevent spreadsheet programs from evaluating untrusted cell content as formulas.
      const safe = /^[\s]*[=+@\-\t\r]/.test(text) ? "'" + text : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [["Timestamp", "Actor", "Role", "Action", "Target", "Detail"], ...audit.map((e) => [e.occurred_at, e.actor, e.role, e.action, e.target, e.detail])];
    const url = URL.createObjectURL(new Blob([rows.map((row) => row.map(escapeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "bravera-audit-log.csv"; link.click(); URL.revokeObjectURL(url);
  }
  async function signIn(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try { const result = await apiStaffLogin(email, password); setStaff(result); setPassword(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }
  async function signOut() { await apiStaffLogout(); setStaff(null); setUsers(null); setMessage(""); setTab("Overview"); }
  async function savePin(event: FormEvent) {
    event.preventDefault(); setMessage(""); setBusy(true);
    try { await apiSetCustomerPin(selected, pin); setPin(""); setMessage("Customer PIN updated successfully."); const result = await apiStaffUsers(); setUsers(result.users); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Unable to set PIN."); }
    finally { setBusy(false); }
  }
  async function changeAccess(userId: string, restricted: boolean) {
    setBusy(true); setMessage("");
    try {
      await apiSetCustomerAccess(userId, restricted);
      setUsers((current) => current?.map((user) => user.userId === userId ? { ...user, isRestricted: restricted } : user) ?? null);
      setMessage(restricted ? "Customer access restricted." : "Customer access reinstated.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to update customer access."); }
    finally { setBusy(false); }
  }
  async function changePassword(event: FormEvent) {
    event.preventDefault(); setMessage(""); setBusy(true);
    try { await apiChangeStaffPassword(currentPassword, newPassword); setCurrentPassword(""); setNewPassword(""); setMessage("Password updated."); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Unable to change password."); }
    finally { setBusy(false); }
  }
  const canManageCustomers = staff?.role === "super_admin" || staff?.role === "limited_admin";
  const filtered = (users ?? []).filter((user) => `${user.first} ${user.last} ${user.email} ${user.userId}`.toLowerCase().includes(query.toLowerCase()));
  const openTab = (next: Tab) => { setMessage(""); setTab(next); };

  if (!staff) return <div className="ac-login-page"><div className="ac-login-brand"><img src="/images/mobile/logo-light.png" alt="Bravera Bank" /><span> / staff console</span></div><main className="ac-login-layout"><div className="ac-login-intro"><span className="ac-eyebrow">BRAVERA BANK · INTERNAL</span><h1>A clearer view of<br />your operations.</h1><p>A central workspace for your team to manage customers, monitor activity and keep your bank moving.</p><div className="ac-login-features"><div><ShieldCheck size={19} /> Secure staff access</div><div><Users size={19} /> Customer administration</div><div><Activity size={19} /> Operational oversight</div></div></div><form className="ac-login-card" onSubmit={signIn}><div className="ac-login-icon"><LockKeyhole size={22} /></div><span className="ac-eyebrow">STAFF ACCESS</span><h2>Welcome back</h2><p>Sign in with your staff credentials to access the console.</p><label>Staff email<input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required placeholder="you@braverabank.com" /></label><label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required placeholder="Enter your password" /></label>{error && <p className="ac-error" role="alert">{error}</p>}<button className="ac-primary" disabled={busy || checking}>{checking ? "Checking session…" : busy ? "Signing in…" : "Sign in to console"} <ArrowRight size={17} /></button><div className="ac-secure"><ShieldCheck size={15} /> Authorized personnel only</div></form></main><footer>© Bravera Bank <span>Staff administration portal</span></footer></div>;

  return <div className="ac-app"><aside className="ac-sidebar"><div className="ac-side-brand"><span className="ac-mark">b.</span><div><strong>bravera</strong><small>STAFF CONSOLE</small></div></div><div className="ac-nav-label">WORKSPACE</div><nav aria-label="Admin navigation">{navigation.map(({ label, icon: Icon }) => <button key={label} className={tab === label ? "active" : ""} onClick={() => openTab(label)}><Icon size={18} />{label}</button>)}</nav><div className="ac-sidebar-bottom"><div className="ac-side-profile"><div className="ac-avatar">{staff.name.slice(0, 1).toUpperCase()}</div><div><strong>{staff.name}</strong><small>{roles[staff.role]}</small></div></div><button onClick={signOut}><LogOut size={17} /> Sign out</button></div></aside><main className="ac-main"><header className="ac-top"><div><span>WORKSPACE</span><strong> / {tab}</strong></div><div className="ac-top-right"><span className="ac-online"><i /> Staff session</span><button className="ac-mobile-signout" onClick={signOut}>Sign out</button><span className="ac-top-avatar">{staff.name.slice(0, 1).toUpperCase()}</span></div></header><div className="ac-content"><div className="ac-heading"><div><div className="ac-eyebrow">BRAVERA ADMINISTRATION</div><h1>{tab === "Overview" ? `Welcome back, ${staff.name.split(" ")[0]}` : tab}</h1><p>{tab === "Overview" ? "Here’s your operational workspace at a glance." : tab === "Customers" ? "Find customers and manage their banking access." : tab === "Settings" ? "Manage your account security and review available administration tools." : tab === "Cards" ? unavailable.Cards.description : tab === "Limits & fees" ? unavailable["Limits & fees"].description : tab === "Audit log" ? unavailable["Audit log"].description : unavailable.Monitoring.description}</p></div><span className="ac-role"><ShieldCheck size={15} /> {roles[staff.role]}</span></div>
  {tab === "Overview" && <><div className="ac-banner"><div><div className="ac-banner-icon"><ShieldCheck size={22} /></div><div><strong>Your administration workspace</strong><p>Review your customers and access all console tools from one place.</p></div></div><button onClick={() => openTab("Customers")}>View customers <ArrowRight size={16} /></button></div><div className="ac-stats"><div><span>REGISTERED CUSTOMERS</span><strong>{users ? users.length : "—"}</strong><small>{usersError || (canManageCustomers ? "From customer directory" : "Customer operations access required")}</small><Users size={20} /></div><div><span>PIN ASSIGNED</span><strong>{users ? users.filter((u) => u.hasPin).length : "—"}</strong><small>Customers with a banking PIN</small><LockKeyhole size={20} /></div><div><span>MONITORING CASES</span><strong>—</strong><small>Service not connected</small><Activity size={20} /></div><div><span>ACTIVE CARDS</span><strong>—</strong><small>Service not connected</small><CreditCard size={20} /></div></div><div className="ac-section-title"><div><h2>Workspace tools</h2><p>Quick access to your administration workflows.</p></div></div><div className="ac-tools">{navigation.slice(1).map(({ label, icon: Icon }) => <button key={label} onClick={() => openTab(label)}><span className="ac-tool-icon"><Icon size={20} /></span><span><strong>{label}</strong><small>{label === "Customers" ? "Directory & customer access" : label === "Settings" ? "Account & security" : "View available actions"}</small></span><ArrowRight size={17} /></button>)}</div><div className="ac-info"><ShieldAlert size={19} /><div><strong>Some services are not connected</strong><p>Cards, customer access, and product controls are available to Super Admin and Limited Admin. Monitoring is a manual case queue, not automated monitoring or external SAR filing.</p></div></div></>}
  {tab === "Customers" && <><div className="ac-panel"><div className="ac-panel-head"><div><h2>Customer directory</h2><p>Customers registered with online banking</p></div><div className="ac-search"><Search size={17} /><input aria-label="Search customers" placeholder="Search customers" value={query} onChange={(e) => setQuery(e.target.value)} /></div></div>{!canManageCustomers ? <div className="ac-empty">Customer operations access is required.</div> : usersError ? <div className="ac-empty ac-error">{usersError}</div> : !users ? <div className="ac-empty">Loading customers…</div> : filtered.length === 0 ? <div className="ac-empty">No customers found.</div> : <div className="ac-table-wrap"><table><thead><tr><th>CUSTOMER</th><th>USER ID</th><th>MEMBER SINCE</th><th>PIN STATUS</th><th>ACTION</th></tr></thead><tbody>{filtered.map((u) => <tr key={u.userId}><td><strong>{u.first} {u.last}</strong><small>{u.email}</small></td><td>{u.userId}</td><td>{u.memberSince}</td><td><span className={u.hasPin ? "ac-badge" : "ac-badge pending"}>{u.hasPin ? "Assigned" : "Not assigned"}</span></td><td><button className="ac-link" onClick={() => { setSelected(u.userId); setPin(""); setMessage(""); }}>Set / reset PIN</button>{" · "}<button className="ac-link" onClick={() => void changeAccess(u.userId, !u.isRestricted)}>{u.isRestricted ? "Reinstate" : "Restrict"}</button></td></tr>)}</tbody></table></div>}</div><div className="ac-two"><div className="ac-panel ac-pad"><h2>Customer access</h2><p>Assign or reset the four-digit PIN used at the customer's next PIN verification.</p><form onSubmit={savePin}><label>Customer<select value={selected} onChange={(e) => setSelected(e.target.value)} required><option value="">Select a customer</option>{(users ?? []).map((u) => <option key={u.userId} value={u.userId}>{u.first} {u.last} · {u.userId}</option>)}</select></label><label>New PIN<input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4 digits" required /></label><button className="ac-primary" disabled={!canManageCustomers || !users || busy}>Set customer PIN</button></form>{message && <p role="status">{message}</p>}</div><div className="ac-panel ac-pad"><h2>Customer access</h2><p>Restriction and reinstatement are available from each customer row and are recorded in the audit log.</p><div className="ac-disabled-actions"><button disabled title="Impersonation is not implemented">View as customer</button></div><small>Unavailable · Customer impersonation is not implemented.</small></div></div><AdminCustomerManager /></>}
  {tab === "Monitoring" && <AdminMonitoring role={staff.role} />}
  {tab === "Cards" && <AdminCards />}
  {tab === "Limits & fees" && <AdminLimits />}
  {tab === "Audit log" && <div className="ac-panel"><div className="ac-panel-head"><div><h2>Staff activity</h2><p>Most recent 500 recorded staff and operational events.</p></div><button className="ac-primary" disabled={!audit || audit.length === 0} onClick={exportAudit}>Export CSV</button></div>{auditError ? <div className="ac-empty ac-error">{auditError}</div> : !audit ? <div className="ac-empty">Loading audit log…</div> : !audit.length ? <div className="ac-empty">No audit entries yet.</div> : <div className="ac-table-wrap"><table><thead><tr><th>TIME</th><th>ACTOR</th><th>ROLE</th><th>ACTION</th><th>TARGET</th><th>DETAIL</th></tr></thead><tbody>{audit.map((entry) => <tr key={entry.id}><td>{new Date(entry.occurred_at).toLocaleString()}</td><td>{entry.actor}</td><td>{entry.role}</td><td>{entry.action}</td><td>{entry.target}</td><td>{entry.detail}</td></tr>)}</tbody></table></div>}</div>}
  {tab === "Settings" && <div className="ac-two"><div className="ac-panel ac-pad"><h2>Change password</h2><p>Update the password used to access your staff account.</p><form onSubmit={changePassword}><label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></label><label>New password<input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Update password</button></form>{message && <p role="status">{message}</p>}</div><AdminStaffManager canManage={staff.role === "super_admin"} /></div>}
  <div className="ac-footer">BRAVERA BANK <span>Internal use only · {roles[staff.role]}</span></div></div></main></div>;
}
