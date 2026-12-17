import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowRight, CreditCard, Eye, EyeOff, FileClock, FileWarning, LayoutDashboard, LockKeyhole, MessageSquare, ReceiptText, LogOut, Search, Settings2, ShieldCheck, ShieldAlert, Users, Wallet } from "lucide-react";
import { apiChangeStaffPassword, apiSetCustomerAccess, apiSetCustomerPin, apiStaffAudit, apiStaffCards, apiStaffCases, apiStaffLogin, apiStaffLogout, apiStaffSession, apiStaffUsers, apiUpdateCustomerProfile, apiResetCustomerPassword, apiBulkSetCustomerAccess, apiAdminStaffList, apiSetCustomerOwner, apiStaffOverview, type StaffOverviewData, type StaffBankingUser, type StaffAuditEntry, type StaffRecord } from "../utils/api";
import { AdminMonitoring } from "../components/AdminMonitoring";
import { AdminCards, AdminLimits } from "../components/AdminOperations";
import { AdminStaffManager } from "../components/AdminStaffManager";
import { AdminCustomerManager } from "../components/AdminCustomerManager";
import { AdminTransactionExplorer } from "../components/AdminTransactionExplorer";
import { AdminPlatformSettings } from "../components/AdminPlatformSettings";
import { AdminSupportInbox } from "../components/AdminSupportInbox";
import { AdminDisputes } from "../components/AdminDisputes";
import "../styles/admin-console.css";
import "../styles/admin-console-refined.css";

type Staff = Awaited<ReturnType<typeof apiStaffSession>>;
type Tab = "Overview" | "Customers" | "Customer funding & history" | "Support inbox" | "Transactions" | "Disputes" | "Monitoring" | "Cards" | "Limits & fees" | "Audit log" | "Settings";
const navigation: { label: Tab; icon: typeof Users }[] = [
  { label: "Overview", icon: LayoutDashboard }, { label: "Customers", icon: Users }, { label: "Customer funding & history", icon: Wallet }, { label: "Support inbox", icon: MessageSquare }, { label: "Transactions", icon: ReceiptText }, { label: "Disputes", icon: FileWarning },
  { label: "Monitoring", icon: Activity }, { label: "Cards", icon: CreditCard },
  { label: "Limits & fees", icon: Wallet }, { label: "Audit log", icon: FileClock },
  { label: "Settings", icon: Settings2 },
];
const roles: Record<Staff["role"], string> = { super_admin: "Full Administrator", limited_admin: "Admin", compliance: "Compliance Officer", teller: "Teller" };
function CustomerOwnerControl({ user, staff, canAssign, loading, loadError, onSaved }: { user: StaffBankingUser; staff: StaffRecord[]; canAssign: boolean; loading: boolean; loadError: string; onSaved: (userId: string, ownerStaffId: string | null) => void }) {
  const [owner, setOwner] = useState(user.createdByStaffId || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setOwner(user.createdByStaffId || ""), [user.createdByStaffId]);
  async function save() {
    setBusy(true); setError("");
    try { await apiSetCustomerOwner(user.userId, owner || null); onSaved(user.userId, owner || null); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to assign customer."); }
    finally { setBusy(false); }
  }
  const ownerName = staff.find((member) => member.id === user.createdByStaffId)?.name;
  const eligibleStaff = staff.filter((member) => member.role === "limited_admin" && member.active);
  return canAssign ? <div className="ac-owner-control"><select aria-label={`Customer owner for ${user.first} ${user.last}`} value={owner} onChange={(e) => setOwner(e.target.value)} disabled={busy || loading || Boolean(loadError)}><option value="">Unassigned</option>{eligibleStaff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><button className="ac-link" onClick={() => void save()} disabled={busy || loading || Boolean(loadError) || owner === (user.createdByStaffId || "")}>{busy ? "Saving…" : "Save"}</button>{loading && <small>Loading Admin accounts…</small>}{loadError && <small role="alert">Could not load assignment options: {loadError}</small>}{!loading && !loadError && eligibleStaff.length === 0 && <small>No active Admin accounts. Create or activate one in Settings → Staff &amp; permissions.</small>}{error && <small role="alert">{error}</small>}</div> : <span>{ownerName || (user.createdByStaffId ? "Assigned staff" : "Unassigned")}</span>;
}
const unavailable: Record<Exclude<Tab, "Overview" | "Customers" | "Customer funding & history" | "Support inbox" | "Transactions" | "Disputes" | "Settings">, { description: string; actions: string[] }> = {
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
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("Overview");
  const [users, setUsers] = useState<StaffBankingUser[] | null>(null);
  const [usersError, setUsersError] = useState("");
  const [staffMembers, setStaffMembers] = useState<StaffRecord[]>([]);
  const [staffMembersLoading, setStaffMembersLoading] = useState(false);
  const [staffMembersError, setStaffMembersError] = useState("");
  const [overview, setOverview] = useState<StaffOverviewData | null>(null);
  const [cases, setCases] = useState<Awaited<ReturnType<typeof apiStaffCases>>["cases"] | null>(null);
  const [cards, setCards] = useState<Awaited<ReturnType<typeof apiStaffCards>>["cards"] | null>(null);
  const [audit, setAudit] = useState<StaffAuditEntry[] | null>(null);
  const [auditError, setAuditError] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");
  const [auditApplied, setAuditApplied] = useState({ q: "", from: "", to: "" });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [profileEditing, setProfileEditing] = useState<StaffBankingUser | null>(null);
  const [profileFirst, setProfileFirst] = useState("");
  const [profileLast, setProfileLast] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [passwordResetTarget, setPasswordResetTarget] = useState<StaffBankingUser | null>(null);
  const [customerNewPassword, setCustomerNewPassword] = useState("");
  const [pin, setPin] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { apiStaffSession().then(setStaff).catch(() => {}).finally(() => setChecking(false)); }, []);
  useEffect(() => {
    if (!staff || !["super_admin", "limited_admin"].includes(staff.role)) { setUsers(null); return; }
    setUsersError("");
    apiStaffUsers().then((result) => setUsers(result.users)).catch((err) => setUsersError(err instanceof Error ? err.message : "Unable to load customers."));
  }, [staff]);
  useEffect(() => {
    if (staff?.role !== "super_admin") { setStaffMembers([]); setStaffMembersError(""); return; }
    let active = true;
    setStaffMembersLoading(true);
    setStaffMembersError("");
    apiAdminStaffList()
      .then((result) => { if (active) setStaffMembers(result.staff); })
      .catch((err) => { if (active) { setStaffMembers([]); setStaffMembersError(err instanceof Error ? err.message : "Unable to load staff accounts."); } })
      .finally(() => { if (active) setStaffMembersLoading(false); });
    return () => { active = false; };
  }, [staff]);
  useEffect(() => {
    if (!staff) { setCases(null); setCards(null); setOverview(null); return; }
    apiStaffOverview().then(setOverview).catch(() => setOverview(null));
    apiStaffCases().then((result) => setCases(result.cases)).catch(() => setCases(null));
    apiStaffCards().then((result) => setCards(result.cards)).catch(() => setCards(null));
  }, [staff]);
  useEffect(() => {
    if (!staff || tab !== "Audit log") return;
    setAudit(null); setAuditError("");
    apiStaffAudit(auditApplied).then((result) => setAudit(result.entries)).catch((err) => setAuditError(err instanceof Error ? err.message : "Unable to load audit log."));
  }, [staff, tab, auditApplied]);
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
  async function bulkCustomerAccess(action: "restrict" | "reinstate" | "delete", userIds = selectedCustomerIds) {
    if (!userIds.length) return;
    setBusy(true); setMessage("");
    try {
      const result = await apiBulkSetCustomerAccess(userIds, action);
      const selectedIds = new Set(userIds);
      setUsers((current) => current?.flatMap((user) => !selectedIds.has(user.userId) ? [user] : result.deleted ? [] : [{ ...user, isRestricted: result.isRestricted }]) ?? null);
      if (selected && selectedIds.has(selected) && result.deleted) setSelected("");
      setMessage(result.deleted ? `${result.count} customer${result.count === 1 ? "" : "s"} permanently deleted.` : `${result.count} customer${result.count === 1 ? "" : "s"} ${action === "restrict" ? "restricted" : "reinstated"}.`);
      setSelectedCustomerIds([]);
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to update selected customers."); }
    finally { setBusy(false); }
  }
  async function saveCustomerProfile(event: FormEvent) {
    event.preventDefault(); if (!profileEditing) return;
    setBusy(true); setMessage("");
    try {
      await apiUpdateCustomerProfile(profileEditing.userId, { first: profileFirst.trim(), last: profileLast.trim(), email: profileEmail.trim() });
      setUsers((current) => current?.map((user) => user.userId === profileEditing.userId ? { ...user, first: profileFirst.trim(), last: profileLast.trim(), email: profileEmail.trim() } : user) ?? null);
      setProfileEditing(null); setMessage("Customer profile updated.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to update customer profile."); }
    finally { setBusy(false); }
  }
  async function resetCustomerPassword(event: FormEvent) {
    event.preventDefault(); if (!passwordResetTarget) return;
    setBusy(true); setMessage("");
    try {
      await apiResetCustomerPassword(passwordResetTarget.userId, customerNewPassword);
      setPasswordResetTarget(null); setCustomerNewPassword("");
      setMessage(`Password reset for ${passwordResetTarget.first} ${passwordResetTarget.last}; active customer sessions were revoked.`);
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to reset customer password."); }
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
  const monthSeries = Array.from({ length: 6 }, (_, index) => { const date = new Date(); date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() - 5 + index); const key = date.toISOString().slice(0, 7); return overview?.monthly.find((item) => item.month.startsWith(key)) ?? { month: `${key}-01`, transactions: 0, volumeCents: 0 }; });
  const maxVolume = Math.max(1, ...monthSeries.map((item) => item.volumeCents));
  const openCaseCount = overview?.cases.filter((item) => item.status !== "dismissed").reduce((sum, item) => sum + item.count, 0);
  const activeCardCount = cards?.filter((card) => card.active).length;
  const sixMonthVolumeCents = monthSeries.reduce((sum, item) => sum + item.volumeCents, 0);
  const sixMonthTransactionCount = monthSeries.reduce((sum, item) => sum + item.transactions, 0);
  const currencyFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const chartCurrencyFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
  const activityCountFormatter = new Intl.NumberFormat("en-US");
  const openTab = (next: Tab) => { setMessage(""); setTab(next); };

  if (!staff) return <div className="ac-login-page"><div className="ac-login-brand"><img src="/images/mobile/logo-light.png" alt="Bravera Bank" /><span> / staff console</span><a className="ac-home-button" href="#/" aria-label="Go to Bravera homepage">Home</a></div><main className="ac-login-layout"><div className="ac-login-intro"><span className="ac-eyebrow">BRAVERA BANK · INTERNAL</span><h1>A clearer view of<br />your operations.</h1><p>A central workspace for your team to manage customers, monitor activity and keep your bank moving.</p><div className="ac-login-features"><div><ShieldCheck size={19} /> Secure staff access</div><div><Users size={19} /> Customer administration</div><div><Activity size={19} /> Operational oversight</div></div></div><form className="ac-login-card" onSubmit={signIn}><div className="ac-login-icon"><LockKeyhole size={22} /></div><span className="ac-eyebrow">STAFF ACCESS</span><h2>Welcome back</h2><p>Sign in with your staff credentials to access the console.</p><label>Staff email<input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required placeholder="you@braverabank.com" /></label><label>Password<div className="ac-password-field"><input type={showLoginPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required placeholder="Enter your password" /><button type="button" className="ac-password-toggle" onClick={() => setShowLoginPassword((shown) => !shown)} aria-label={showLoginPassword ? "Hide password" : "Show password"} aria-pressed={showLoginPassword}>{showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>{error && <p className="ac-error" role="alert">{error}</p>}<button className="ac-primary" disabled={busy || checking}>{checking ? "Checking session…" : busy ? "Signing in…" : "Sign in to console"} <ArrowRight size={17} /></button><div className="ac-secure"><ShieldCheck size={15} /> Authorized personnel only</div></form></main><footer>© Bravera Bank <span>Staff administration portal</span></footer></div>;

  return <div className="ac-app"><aside className="ac-sidebar"><div className="ac-side-brand"><div className="ac-side-logo"><img src="/images/mobile/menu-logo.png" alt="Bravera Bank" /></div><span>ADMINISTRATION</span></div><div className="ac-nav-label">WORKSPACE</div><nav aria-label="Admin navigation">{navigation.map(({ label, icon: Icon }) => <button key={label} className={tab === label ? "active" : ""} onClick={() => openTab(label)}><Icon size={18} />{label}</button>)}</nav><div className="ac-sidebar-bottom"><div className="ac-side-profile"><div className="ac-avatar">{staff.name.slice(0, 1).toUpperCase()}</div><div><strong>{staff.name}</strong><small>{roles[staff.role]}</small></div></div><button onClick={signOut}><LogOut size={17} /> Sign out</button></div></aside><main className="ac-main"><header className="ac-top"><div><span>WORKSPACE</span><strong> / {tab}</strong></div><div className="ac-top-right"><a className="ac-home-button" href="#/" aria-label="Go to Bravera homepage">Home</a><span className="ac-online"><i /> Staff session</span><button className="ac-mobile-signout" onClick={signOut}>Sign out</button><span className="ac-top-avatar">{staff.name.slice(0, 1).toUpperCase()}</span></div></header><div className="ac-content"><div className={tab === "Overview" ? "ac-heading ac-overview-heading" : "ac-heading"}><div><div className="ac-eyebrow">BRAVERA ADMINISTRATION</div><h1>{tab === "Overview" ? `Welcome back, ${staff.name.split(" ")[0]}` : tab}</h1><p>{tab === "Overview" ? staff.role === "super_admin" ? "A live view of customer operations across the Bravera portfolio." : staff.role === "limited_admin" ? "A live view of your assigned customer portfolio and operational activity." : "A role-aware view of your operational workspace." : tab === "Customers" ? "Find customers and manage their banking access." : tab === "Support inbox" ? "Secure one-to-one support conversations with your assigned customers." : tab === "Transactions" ? "Search and review customer account activity." : tab === "Disputes" ? "Review customer transaction disputes." : tab === "Settings" ? "Manage your account security and review available administration tools." : tab === "Cards" ? unavailable.Cards.description : tab === "Limits & fees" ? unavailable["Limits & fees"].description : tab === "Audit log" ? unavailable["Audit log"].description : unavailable.Monitoring.description}</p></div><span className="ac-role"><ShieldCheck size={15} /> {roles[staff.role]}</span></div>
  {tab === "Overview" && <>
    <section className="ac-banner ac-overview-banner" aria-label="Administration workspace summary">
      <div className="ac-banner-message">
        <div className="ac-banner-icon"><ShieldCheck size={22} /></div>
        <div className="ac-banner-copy">
          <span>SECURE OPERATIONS</span>
          <strong>{staff.role === "super_admin" ? "Organization-wide oversight" : staff.role === "limited_admin" ? "Your assigned customer portfolio" : "Your operational workspace"}</strong>
          <p>{staff.role === "super_admin" ? "Monitor activity and oversee customer operations across Bravera." : staff.role === "limited_admin" ? "Manage customer activity within the scope assigned to your Admin profile." : "Review operational activity available to your staff role."}</p>
        </div>
      </div>
      <div className="ac-banner-action">
        <div><span>ACCESS SCOPE</span><strong>{staff.role === "super_admin" ? "All customers" : staff.role === "limited_admin" ? "Assigned customers" : "Restricted scope"}</strong></div>
        <button onClick={() => openTab("Customers")}>Open directory <ArrowRight size={16} /></button>
      </div>
    </section>

    <section className="ac-stats" aria-label="Portfolio metrics">
      <article><span>CUSTOMERS IN SCOPE</span><strong>{users ? users.length : "—"}</strong><small>{usersError || (staff.role === "super_admin" ? "Across the Bravera portfolio" : staff.role === "limited_admin" ? "Assigned to your Admin profile" : "Customer operations access required")}</small><Users size={20} aria-hidden="true" /></article>
      <article><span>CUSTOMER ACCOUNTS</span><strong>{overview ? overview.summary.accounts : "—"}</strong><small>{staff.role === "super_admin" ? "Across all customer accounts" : staff.role === "limited_admin" ? "Across your assigned customers" : "Within your available scope"}</small><Wallet size={20} aria-hidden="true" /></article>
      <article><span>OPEN CASES</span><strong>{openCaseCount ?? "—"}</strong><small>{cases ? `${cases.length} total in manual queue` : "Case queue unavailable"}</small><Activity size={20} aria-hidden="true" /></article>
      <article><span>ACTIVE CARDS</span><strong>{activeCardCount ?? "—"}</strong><small>{cards ? `${cards.length} total cards in scope` : "Card data unavailable"}</small><CreditCard size={20} aria-hidden="true" /></article>
      <article><span>DEPOSIT BALANCES</span><strong>{overview ? currencyFormatter.format(Number(overview.summary.deposit_cents) / 100) : "—"}</strong><small>{staff.role === "super_admin" ? "Across the customer portfolio" : staff.role === "limited_admin" ? "Within your customer scope" : "Within your available scope"}</small><Wallet size={20} aria-hidden="true" /></article>
    </section>

    <div className="ac-overview-lower">
      {overview && <section className="ac-panel ac-overview-chart" aria-labelledby="ac-transaction-volume-title">
        <div className="ac-chart-head">
          <div className="ac-chart-heading">
            <div className="ac-chart-icon"><Activity size={18} /></div>
            <div><h2 id="ac-transaction-volume-title">Transaction activity</h2><p>Monthly activity within your authorized customer scope</p></div>
          </div>
          <div className="ac-chart-summary"><span>6-MONTH VOLUME</span><strong>{currencyFormatter.format(sixMonthVolumeCents / 100)}</strong><small>{activityCountFormatter.format(sixMonthTransactionCount)} transactions</small></div>
        </div>
        <div className="ac-chart-bars" role="group" aria-label="Transaction activity over the last six months">
          {monthSeries.map((item) => <div className="ac-chart-month" key={item.month} title={`${new Date(`${item.month}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric" })}: ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(item.volumeCents / 100)} across ${item.transactions} transactions`}>
            <div className="ac-chart-bar-wrap"><div className="ac-chart-bar" style={{ height: `${item.volumeCents ? Math.max(5, (item.volumeCents / maxVolume) * 100) : 0}%` }} /></div>
            <small>{new Date(`${item.month}T00:00:00Z`).toLocaleString("en-US", { month: "short" })}</small>
            <strong>{activityCountFormatter.format(item.transactions)}</strong>
            <span>{chartCurrencyFormatter.format(item.volumeCents / 100)}</span>
          </div>)}
        </div>
        <div className="ac-chart-legend"><i /> Transaction volume <span>•</span> Monthly transaction count</div>
      </section>}

      <aside className="ac-panel ac-overview-scope" aria-labelledby="ac-access-profile-title">
        <div className="ac-scope-heading">
          <div className="ac-scope-mark"><ShieldCheck size={19} /></div>
          <div><span>ACCESS PROFILE</span><h2 id="ac-access-profile-title">{staff.role === "super_admin" ? "Full portfolio access" : staff.role === "limited_admin" ? "Assigned-customer access" : "Restricted operational access"}</h2></div>
        </div>
        <p>{staff.role === "super_admin" ? "You have organization-wide visibility across the customer directory and account operations." : staff.role === "limited_admin" ? "Customer and account operations are available only for customers assigned to your Admin profile." : "Customer and account operations require Full Administrator or Admin access."}</p>
        <div className="ac-scope-detail"><span>CUSTOMERS IN SCOPE</span><strong>{users ? activityCountFormatter.format(users.length) : "—"}</strong><small>{staff.role === "super_admin" ? "Organization-wide customer records" : staff.role === "limited_admin" ? "Assigned customer records" : "Customer access not available"}</small></div>
        <div className="ac-scope-detail"><span>STAFF &amp; PLATFORM CONTROLS</span><strong>{staff.role === "super_admin" ? "Full Administrator" : staff.role === "limited_admin" ? "Restricted" : "Unavailable"}</strong><small>{staff.role === "super_admin" ? "Available in Settings" : staff.role === "limited_admin" ? "Reserved for Full Administrators" : "Requires Full Administrator access"}</small></div>
        <div className="ac-scope-note"><ShieldAlert size={16} /><span>{staff.role === "super_admin" ? "Staff, ownership, and global support controls are managed in Settings." : staff.role === "limited_admin" ? "Staff roles, ownership changes, and global support contacts remain Full Administrator-only." : "Contact a Full Administrator for customer access or staff controls."}</span></div>
      </aside>
    </div>

    <div className="ac-section-title">
      <div><span className="ac-section-kicker">NAVIGATE</span><h2>Workspace tools</h2><p>Quick access to your administration workflows.</p></div>
      <span className="ac-section-count">{navigation.length - 1} AREAS</span>
    </div>
    <div className="ac-tools" aria-label="Administration tools">
      {navigation.slice(1).map(({ label, icon: Icon }) => {
        const description = label === "Customers"
          ? staff.role === "super_admin" ? "Organization-wide directory and account controls" : staff.role === "limited_admin" ? "Assigned customer portfolio and account controls" : "Customer operations require an Admin role"
          : label === "Support inbox" ? "Secure one-to-one customer conversations"
          : label === "Transactions" ? "Search, review, and correct activity"
          : label === "Disputes" ? "Review customer claims and available resolutions"
          : label === "Monitoring" ? "Review alerts and investigate case activity"
          : label === "Cards" ? "Review card status and security controls"
          : label === "Limits & fees" ? "Manage product limits and fee schedules"
          : label === "Audit log" ? "Search, filter, and export staff activity"
          : staff.role === "super_admin" ? "Staff, permissions, and platform controls" : staff.role === "limited_admin" ? "Account security and available admin tools" : "Account security and staff profile";
        return <button key={label} onClick={() => openTab(label)}>
          <span className="ac-tool-icon"><Icon size={19} /></span>
          <span className="ac-tool-copy"><strong>{label}</strong><small>{description}</small></span>
          <span className="ac-tool-arrow"><ArrowRight size={16} /></span>
        </button>;
      })}
    </div>
    <div className="ac-info ac-overview-info">
      <ShieldAlert size={19} />
      <div><strong>Access boundaries &amp; service status</strong><p>{staff.role === "super_admin" ? "You have organization-wide customer scope. Staff and role administration, customer ownership changes, and global support-contact updates are available in Settings. Monitoring uses a manual case queue; automated monitoring and external SAR filing are unavailable." : staff.role === "limited_admin" ? "Customer operations are restricted to records assigned to your Admin profile. Staff and role administration, customer ownership changes, and global support-contact updates remain Full Administrator-only. Monitoring uses a manual case queue; automated monitoring and external SAR filing are unavailable." : "Customer and account operations require Full Administrator or Admin access. Monitoring uses a manual case queue; automated monitoring and external SAR filing are unavailable."}</p></div>
    </div>
  </>}
  {tab === "Support inbox" && <AdminSupportInbox />}
  {tab === "Customers" && <><div className="ac-panel"><div className="ac-panel-head"><div><h2>Customer directory</h2><p>Full Administrators see all customers; Admins see customers assigned to them.</p></div><div className="ac-search"><Search size={17} /><input aria-label="Search customers" placeholder="Search customers" value={query} onChange={(e) => setQuery(e.target.value)} /></div></div>{!canManageCustomers ? <div className="ac-empty">Customer operations access is required.</div> : usersError ? <div className="ac-empty ac-error">{usersError}</div> : !users ? <div className="ac-empty">Loading customers…</div> : filtered.length === 0 ? <div className="ac-empty">No customers found.</div> : <div className="ac-table-wrap"><div className="ac-bulk-toolbar"><span>{selectedCustomerIds.length} selected</span><button className="ac-link" disabled={!canManageCustomers || !selectedCustomerIds.length || busy} onClick={() => { if (window.confirm(`Restrict access for ${selectedCustomerIds.length} selected customer(s)?`)) void bulkCustomerAccess("restrict"); }}>Restrict selected</button><button className="ac-link" disabled={!canManageCustomers || !selectedCustomerIds.length || busy} onClick={() => { if (window.confirm(`Reinstate access for ${selectedCustomerIds.length} selected customer(s)?`)) void bulkCustomerAccess("reinstate"); }}>Reinstate selected</button><button className="ac-link ac-danger-link" disabled={!canManageCustomers || !selectedCustomerIds.length || busy} title={staff.role === "super_admin" ? "Permanently delete customers and all associated records" : "Permanently delete only customers assigned to you"} onClick={() => { if (window.confirm(`Permanently delete ${selectedCustomerIds.length} customer(s), accounts, transactions, messages, and sessions? This cannot be undone.`)) void bulkCustomerAccess("delete"); }}>Delete selected</button></div><table><thead><tr><th><input type="checkbox" aria-label="Select all filtered customers" checked={filtered.length > 0 && filtered.every((user) => selectedCustomerIds.includes(user.userId))} disabled={!canManageCustomers} onChange={(event) => setSelectedCustomerIds(event.target.checked ? filtered.map((user) => user.userId) : [])} /></th><th>CUSTOMER</th><th>USER ID</th><th>OWNER</th><th>MEMBER SINCE</th><th>PIN STATUS</th><th>ACTION</th></tr></thead><tbody>{filtered.map((u) => <tr key={u.userId}><td><input type="checkbox" aria-label={`Select ${u.first} ${u.last}`} checked={selectedCustomerIds.includes(u.userId)} disabled={!canManageCustomers} onChange={(event) => setSelectedCustomerIds((current) => event.target.checked ? [...new Set([...current, u.userId])] : current.filter((id) => id !== u.userId))} /></td><td><strong>{u.first} {u.last}</strong><small>{u.email}</small></td><td>{u.userId}</td><td><CustomerOwnerControl user={u} staff={staffMembers} canAssign={staff.role === "super_admin"} loading={staffMembersLoading} loadError={staffMembersError} onSaved={(userId, ownerStaffId) => setUsers((current) => current?.map((user) => user.userId === userId ? { ...user, createdByStaffId: ownerStaffId } : user) ?? null)} /></td><td>{u.memberSince}</td><td><span className={u.hasPin ? "ac-badge" : "ac-badge pending"}>{u.hasPin ? "Assigned" : "Not assigned"}</span></td><td><button className="ac-link" disabled={!canManageCustomers} title={staff.role === "super_admin" ? "Edit customer profile" : "Edit profile for an assigned customer"} onClick={() => { setProfileEditing(u); setProfileFirst(u.first); setProfileLast(u.last); setProfileEmail(u.email); setMessage(""); }}>Edit profile</button>{" · "}<button className="ac-link" disabled={!canManageCustomers} title={staff.role === "super_admin" ? "Reset customer password and revoke sessions" : "Reset password for an assigned customer"} onClick={() => { setPasswordResetTarget(u); setCustomerNewPassword(""); setMessage(""); }}>Reset password</button>{" · "}<button className="ac-link" onClick={() => { setSelected(u.userId); setPin(""); setMessage(""); }}>Set / reset PIN</button>{" · "}<button className="ac-link" onClick={() => void changeAccess(u.userId, !u.isRestricted)}>{u.isRestricted ? "Reinstate" : "Restrict"}</button>{" · "}<button className="ac-link ac-danger-link" disabled={!canManageCustomers || busy} title={staff.role === "super_admin" ? "Permanently delete customer and associated records" : "Permanently delete only customers assigned to you"} onClick={() => { if (window.confirm(`Permanently delete ${u.first} ${u.last} and all related accounts, transactions, messages, and sessions? This cannot be undone.`)) void bulkCustomerAccess("delete", [u.userId]); }}>Delete</button></td></tr>)}</tbody></table></div>}</div><div className="ac-two"><div className="ac-panel ac-pad"><h2>Customer access</h2><p>Assign or reset the four-digit PIN used at the customer's next PIN verification.</p><form onSubmit={savePin}><label>Customer<select value={selected} onChange={(e) => setSelected(e.target.value)} required><option value="">Select a customer</option>{(users ?? []).map((u) => <option key={u.userId} value={u.userId}>{u.first} {u.last} · {u.userId}</option>)}</select></label><label>New PIN<input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4 digits" required /></label><button className="ac-primary" disabled={!canManageCustomers || !users || busy}>Set customer PIN</button></form>{message && <p role="status">{message}</p>}</div><div className="ac-panel ac-pad"><h2>Customer access</h2><p>Restriction and reinstatement are available from each customer row and are recorded in the audit log.</p><div className="ac-disabled-actions"><button disabled title="Impersonation is not implemented">View as customer</button></div><small>Unavailable · Customer impersonation is not implemented.</small></div></div><AdminCustomerManager role={staff.role} mode="customers" />{profileEditing && <div className="ac-edit-overlay"><form className="ac-edit-dialog" onSubmit={saveCustomerProfile} aria-labelledby="ac-profile-title"><div className="ac-panel-head"><div><h2 id="ac-profile-title">Edit customer profile</h2><p>{profileEditing.userId}</p></div><button type="button" className="ac-link" onClick={() => setProfileEditing(null)}>Close</button></div><div className="ac-edit-fields"><label>First name<input value={profileFirst} maxLength={80} onChange={(event) => setProfileFirst(event.target.value)} required /></label><label>Last name<input value={profileLast} maxLength={80} onChange={(event) => setProfileLast(event.target.value)} required /></label><label style={{ gridColumn: "1 / -1" }}>Email<input type="email" value={profileEmail} maxLength={254} onChange={(event) => setProfileEmail(event.target.value)} required /></label></div>{message && <p className="ac-error ac-edit-error" role="alert">{message}</p>}<div className="ac-edit-actions"><button type="button" className="ac-explorer-page" onClick={() => setProfileEditing(null)} disabled={busy}>Cancel</button><button className="ac-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button></div></form></div>}{passwordResetTarget && <div className="ac-edit-overlay"><form className="ac-edit-dialog" onSubmit={resetCustomerPassword} aria-labelledby="ac-password-reset-title"><div className="ac-panel-head"><div><h2 id="ac-password-reset-title">Reset customer password</h2><p>{passwordResetTarget.first} {passwordResetTarget.last} · {passwordResetTarget.userId}</p></div><button type="button" className="ac-link" onClick={() => setPasswordResetTarget(null)}>Close</button></div><div className="ac-edit-fields"><label style={{ gridColumn: "1 / -1" }}>Temporary password (8–128 characters)<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={customerNewPassword} onChange={(event) => setCustomerNewPassword(event.target.value)} required /></label></div><p className="ac-info ac-password-notice">This resets the customer password and signs out all active customer sessions. The password is never displayed after saving.</p>{message && <p className="ac-error ac-edit-error" role="alert">{message}</p>}<div className="ac-edit-actions"><button type="button" className="ac-explorer-page" onClick={() => setPasswordResetTarget(null)} disabled={busy}>Cancel</button><button className="ac-primary" disabled={busy}>{busy ? "Resetting…" : "Reset password"}</button></div></form></div>}</>}
  {tab === "Customer funding & history" && <AdminCustomerManager role={staff.role} mode="activity" />}
  {tab === "Transactions" && <AdminTransactionExplorer role={staff.role} />}
  {tab === "Disputes" && <AdminDisputes role={staff.role} />}
  {tab === "Monitoring" && <AdminMonitoring role={staff.role} />}
  {tab === "Cards" && <AdminCards role={staff.role} />}
  {tab === "Limits & fees" && <AdminLimits />}
  {tab === "Audit log" && <div className="ac-panel"><div className="ac-panel-head"><div><h2>Staff activity</h2><p>Most recent 500 recorded staff and operational events.</p></div><button className="ac-primary" disabled={!audit || audit.length === 0} onClick={exportAudit}>Export CSV</button></div><form className="ac-audit-filters" onSubmit={(event) => { event.preventDefault(); setAuditApplied({ q: auditQuery.trim(), from: auditFrom, to: auditTo }); }}><label>Search activity<input value={auditQuery} onChange={(event) => setAuditQuery(event.target.value)} placeholder="Actor, action, target, details" /></label><label>From<input type="date" value={auditFrom} onChange={(event) => setAuditFrom(event.target.value)} /></label><label>To<input type="date" value={auditTo} onChange={(event) => setAuditTo(event.target.value)} /></label><button className="ac-primary">Apply filters</button></form>{auditError ? <div className="ac-empty ac-error">{auditError}</div> : !audit ? <div className="ac-empty">Loading audit log…</div> : !audit.length ? <div className="ac-empty">No audit entries yet.</div> : <div className="ac-table-wrap"><table><thead><tr><th>TIME</th><th>ACTOR</th><th>ROLE</th><th>ACTION</th><th>TARGET</th><th>DETAIL</th></tr></thead><tbody>{audit.map((entry) => <tr key={entry.id}><td>{new Date(entry.occurred_at).toLocaleString()}</td><td>{entry.actor}</td><td>{entry.role}</td><td>{entry.action}</td><td>{entry.target}</td><td>{entry.detail}</td></tr>)}</tbody></table></div>}</div>}
  {tab === "Settings" && <><div className="ac-two"><div className="ac-panel ac-pad"><h2>Change password</h2><p>Update the password used to access your staff account.</p><form onSubmit={changePassword}><label>Current password<div className="ac-password-field"><input type={showCurrentPassword ? "text" : "password"} autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /><button type="button" className="ac-password-toggle" onClick={() => setShowCurrentPassword((shown) => !shown)} aria-label={showCurrentPassword ? "Hide current password" : "Show current password"} aria-pressed={showCurrentPassword}>{showCurrentPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label><label>New password<div className="ac-password-field"><input type={showNewPassword ? "text" : "password"} autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /><button type="button" className="ac-password-toggle" onClick={() => setShowNewPassword((shown) => !shown)} aria-label={showNewPassword ? "Hide new password" : "Show new password"} aria-pressed={showNewPassword}>{showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label><button className="ac-primary" disabled={busy}>Update password</button></form>{message && <p role="status">{message}</p>}</div><AdminStaffManager canManage={staff.role === "super_admin"} currentEmail={staff.email} /></div><AdminPlatformSettings role={staff.role} /></>}
  <div className="ac-footer">BRAVERA BANK <span>Internal use only · {roles[staff.role]}</span></div></div></main></div>;
}
