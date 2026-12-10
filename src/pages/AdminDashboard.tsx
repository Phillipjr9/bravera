import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowUpRight, Ban, CheckCircle2, ChevronDown, Download,
  FileClock, Eye, Landmark, LayoutDashboard, Lock, Search, ShieldAlert, TrendingUp,
  Users, Wallet, X, XCircle,
} from "lucide-react";
import {
  ACCOUNT_BY_ID, CARDS, DAILY_MOBILE_DEPOSIT_LIMIT, MOBILE_ASSETS, STOP_PAYMENT_FEE, dateLabel, money,
  type Transaction,
} from "../data/mobileBanking";
import {
  AML_FLAGS, ALL_ADMIN_TXNS, CUSTOMERS,
  DEFAULT_LIMITS, FLAG_TYPE_LABELS, LIMIT_LABELS, ROLE_LABELS,
  SAR_FILING_DAYS, STAFF_MEMBERS, caseDaysRemaining, portfolioSummary,
  roleCan, sarDeadline,
  type AmlFlag, type AdminRole, type AuditEntry, type LimitConfig,
  type LimitKey,
} from "../data/admin";
import { apiAssignOwner, apiCreateStaff, apiDeleteStaff, apiSetCustomerPin, apiStaffAdmins, apiStaffAudit, apiStaffCreateCustomer, apiStaffLogout, apiStaffMe, apiStaffRevokeAllSessions, apiStaffSession, apiStaffUserCards, apiStaffUpdateCardProfile, apiStaffUserLedger, apiStaffUsers, apiUpdateStaff, type EditableCardProfile, type StaffAdminRecord, type StaffBankingUser, type StaffIdentity, type StaffLedgerSnapshot } from "../utils/api";
import "../styles/admin.css";

type AdminTab = "overview" | "customers" | "accounts" | "monitoring" | "limits" | "audit" | "staff";

const STAFF_PERMISSION_OPTIONS = [["createCustomers", "Create customers"]] as const;
const STAFF_CAPABILITY_OPTIONS = [
  ["manageAccounts", "View accounts / ledger"], ["managePayments", "Manage payments"],
  ["editLedger", "Edit ledger"], ["customerAccess", "Customer access"],
  ["manageDisputes", "Manage disputes / cases"], ["manageNotices", "Manage notices"],
  ["impersonate", "Customer preview"], ["setCustomerPin", "Assign customer PIN"],
] as const;
const SUPER_ADMIN_POWERS = [
  ["allCustomers", "All customer records"], ["manageStaff", "Staff accounts"],
  ["promoteCustomers", "Customer promotion"], ["assignOwners", "Customer ownership"],
  ["overdraft", "Overdraft operations"], ["manageSettings", "Global settings"],
  ["backupRestore", "Backup / restore"], ["batchEngines", "Batch processing"], ["fullAudit", "Full audit trail"],
] as const;

const TABS: { id: AdminTab; label: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "customers", label: "Customers", icon: Users },
  { id: "accounts", label: "Accounts & ledger", icon: Landmark },
  { id: "monitoring", label: "Transaction monitoring", icon: ShieldAlert },
  { id: "limits", label: "Limits & fees", icon: SlidersIcon },
  { id: "audit", label: "Audit log", icon: FileClock },
  { id: "staff", label: "Staff & ownership", icon: Users },
];

function SlidersIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16M4 12h10M4 18h6" />
      <circle cx="18" cy="12" r="2" />
      <circle cx="12" cy="18" r="2" />
    </svg>
  );
}

const SEVERITY_CLASS: Record<string, string> = {
  high: "adm-badge-high", medium: "adm-badge-med", low: "adm-badge-low",
};
const AUDIT_ROLE_LABELS: Record<string, string> = { ...ROLE_LABELS, unknown: "Unauthenticated", system: "System" };
const auditRoleLabel = (role: string) => AUDIT_ROLE_LABELS[role] || role;
const uiRoleForStaff = (staff: StaffIdentity): AdminRole => staff.role === "super_admin" || staff.superAdmin ? "super_admin" : staff.role === "auditor" ? "auditor" : "limited_admin";

export function AdminDashboard() {
  const [role, setRole] = useState<AdminRole>("super_admin");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [flags, setFlags] = useState<AmlFlag[]>(AML_FLAGS);
  const [noteDraft, setNoteDraft] = useState("");
  const [sarNarrative, setSarNarrative] = useState("");
  const [showSarForm, setShowSarForm] = useState(false);
  const [limits, setLimits] = useState<LimitConfig>(DEFAULT_LIMITS);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<"all" | "high" | "medium" | "low">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "investigating" | "escalated" | "dismissed">("all");
  const [expandedFlag, setExpandedFlag] = useState<string | null>("f-1");
  const [customerPinDraft, setCustomerPinDraft] = useState<Record<string, string>>({});
  const [newCustomer, setNewCustomer] = useState({ userId: "", first: "", last: "", email: "", password: "" });
  const [initialPinNotice, setInitialPinNotice] = useState("");
  const [toast, setToast] = useState("");
  const [bankingUsers, setBankingUsers] = useState<StaffBankingUser[]>([]);
  const [ledgerUserId, setLedgerUserId] = useState("");
  const [staffLedger, setStaffLedger] = useState<StaffLedgerSnapshot | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState("");
  const [cardDrafts, setCardDrafts] = useState<Record<string, EditableCardProfile>>({});
  const [cardProfilesUserId, setCardProfilesUserId] = useState("");
  const [staffUsername, setStaffUsername] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffAuth, setStaffAuth] = useState<{ username: string; password: string } | null>(null);
  const [staffIdentity, setStaffIdentity] = useState<StaffIdentity | null>(null);
  const [staffDirectory, setStaffDirectory] = useState<StaffAdminRecord[]>([]);
  const [newStaff, setNewStaff] = useState({ username: "", fullName: "", password: "", role: "admin" as "admin" | "auditor" });
  const [grantFullSuperAdmin, setGrantFullSuperAdmin] = useState(false);
  const [grantSuperPrivileges, setGrantSuperPrivileges] = useState<Record<string, boolean>>({});
  const [staffAuthenticated, setStaffAuthenticated] = useState(false);

  const balance = (id: string) => ACCOUNT_BY_ID[id]?.balance ?? 0;
  const summary = useMemo(() => portfolioSummary(Object.values(ACCOUNT_BY_ID), balance), []);

  const log = (action: string, target: string, _detail: string) => {
    setToast(`${action} — ${target}`);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    void apiStaffMe().then(({ staff }) => {
      if (!active) return;
      setStaffIdentity(staff);
      setRole(uiRoleForStaff(staff));
      setStaffAuthenticated(true);
      return apiStaffUsers();
    }).then((data) => {
      if (!active || !data) return;
      setBankingUsers(data.users);
      setLedgerUserId((current) => data.users.some((user) => user.userId === current) ? current : data.users[0]?.userId || "");
    }).catch(() => { if (active) { setStaffAuthenticated(false); setStaffIdentity(null); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!staffAuth) return;
    let active = true;
    setStaffAuthenticated(false);
    void apiStaffSession(staffAuth.username, staffAuth.password)
      .then(({ staff }) => {
        if (!active) return;
        setStaffIdentity(staff);
        setRole(uiRoleForStaff(staff));
        setStaffAuthenticated(true);
        setStaffAuth(null);
        setStaffPassword("");
        return apiStaffUsers();
      })
      .then((data) => {
        if (!active || !data) return;
        setBankingUsers(data.users);
        setLedgerUserId((current) => data.users.some((user) => user.userId === current) ? current : data.users[0]?.userId || "");
        setToast("Staff sign-in successful.");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setBankingUsers([]);
        setStaffIdentity(null);
        setStaffAuthenticated(false);
        setStaffAuth(null);
        setStaffPassword("");
        setToast(error instanceof Error ? error.message : "Staff sign-in failed.");
      });
    return () => { active = false; };
  }, [staffAuth]);

  useEffect(() => {
    if (!staffAuthenticated || !(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.manageStaff || staffIdentity?.superPrivileges?.assignOwners)) {
      setStaffDirectory([]);
      return;
    }
    let active = true;
    void apiStaffAdmins().then(({ admins }) => { if (active) setStaffDirectory(admins); }).catch((error: unknown) => {
      if (active) setToast(error instanceof Error ? error.message : "Could not load staff records.");
    });
    return () => { active = false; };
  }, [staffAuthenticated, staffIdentity]);

  useEffect(() => {
    const hasAudit = Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.fullAudit);
    if (tab !== "audit" || !staffAuthenticated || !hasAudit) return;
    let active = true;
    void apiStaffAudit().then(({ audit: entries }) => {
      if (!active) return;
      setAudit(entries.map((entry) => ({
        id: entry.id, actor: entry.actor,
        role: entry.role === "admin" ? "limited_admin" : entry.role,
        action: entry.action, target: entry.target,
        detail: JSON.stringify(entry.details),
        at: entry.at,
      })));
    }).catch((error: unknown) => { if (active) setToast(error instanceof Error ? error.message : "Could not load the server audit trail."); });
    return () => { active = false; };
  }, [tab, staffAuthenticated, staffIdentity]);

  useEffect(() => {
    if (tab !== "accounts" || !staffAuthenticated || !ledgerUserId) {
      setStaffLedger(null);
      setLedgerError("");
      return;
    }
    let active = true;
    setLedgerLoading(true);
    setLedgerError("");
    void apiStaffUserLedger(ledgerUserId)
      .then((snapshot) => {
        if (active) setStaffLedger(snapshot);
      })
      .catch((error: unknown) => {
        if (active) {
          setStaffLedger(null);
          setLedgerError(error instanceof Error ? error.message : "Could not load this sandbox ledger.");
        }
      })
      .finally(() => {
        if (active) setLedgerLoading(false);
      });
    return () => { active = false; };
  }, [tab, role, staffAuthenticated, ledgerUserId]);

  useEffect(() => {
    if (tab !== "accounts" || !staffAuthenticated || !ledgerUserId) {
      setCardProfilesUserId("");
      setCardDrafts({});
      return;
    }
    let active = true;
    setCardProfilesUserId("");
    void apiStaffUserCards(ledgerUserId).then(({ cardProfiles }) => {
      if (!active) return;
      setCardProfilesUserId(ledgerUserId);
      setCardDrafts(Object.fromEntries(CARDS.map((card) => [card.id, {
        label: cardProfiles[card.id]?.label ?? card.label,
        product: cardProfiles[card.id]?.product ?? card.product,
        holder: cardProfiles[card.id]?.holder ?? card.holder,
        last4: cardProfiles[card.id]?.last4 ?? card.last4,
        expires: cardProfiles[card.id]?.expires ?? card.expires,
      }])));
    }).catch((error: unknown) => {
      if (active) setToast(error instanceof Error ? error.message : "Could not load customer cards.");
    });
    return () => { active = false; };
  }, [tab, staffAuthenticated, ledgerUserId]);

  const can = (cap: string) => {
    if (!staffAuthenticated || !staffIdentity) return false;
    if (staffIdentity.isRoot || staffIdentity.superAdmin) return true;
    const delegated = staffIdentity.superPrivileges || {};
    if (cap === "View customer directory" || cap === "View flagged transactions" || cap === "Add internal notes") return role !== "auditor" || cap !== "Add internal notes";
    if (cap === "View all customers and accounts") return delegated.allCustomers === true;
    if (cap === "Investigate and escalate AML flags" || cap === "File and dismiss review cases") return staffIdentity.capabilities?.manageDisputes === true;
    if (cap === "Freeze or reissue cards" || cap === "Restrict or reinstate customer access") return staffIdentity.capabilities?.customerAccess === true;
    if (cap === "Change product limits and fee schedule") return delegated.manageSettings === true;
    if (cap === "Set customer PIN") return staffIdentity.capabilities?.setCustomerPin === true;
    if (cap === "View and export the audit log") return delegated.fullAudit === true;
    return roleCan(role, cap);
  };
  const deny = (cap: string) => {
    setToast(`Blocked: ${ROLE_LABELS[role]} lacks "${cap}".`);
  };
  const canEditCards = Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || (staffIdentity?.role === "admin" && staffIdentity?.capabilities?.manageAccounts));
  const canManageStaff = Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.manageStaff);
  const canAssignOwners = Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.assignOwners);
  const canCreateCustomers = Boolean(staffIdentity?.isRoot || staffIdentity?.permissions?.createCustomers);
  const visibleTabs = TABS.filter((item) => {
    if (item.id === "accounts") return Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.capabilities?.manageAccounts);
    if (item.id === "limits") return Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.manageSettings);
    if (item.id === "audit") return Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.superPrivileges?.fullAudit);
    if (item.id === "staff") return canManageStaff;
    return true;
  });

  useEffect(() => {
    if (!visibleTabs.some((item) => item.id === tab)) setTab("overview");
  }, [tab, staffIdentity]);

  const canSeeGlobalOperations = Boolean(staffIdentity?.isRoot || staffIdentity?.superAdmin);
  const filteredFlags = flags.filter(
    (f) => canSeeGlobalOperations && (severity === "all" || f.severity === severity) &&
      (statusFilter === "all" || f.status === statusFilter),
  );

  const customers = bankingUsers.filter((user) =>
    !query || `${user.first} ${user.last} ${user.userId} ${user.email}`.toLowerCase().includes(query.toLowerCase()),
  );

  const txById = useMemo(
    () => Object.fromEntries(ALL_ADMIN_TXNS.map((t) => [t.id, t])) as Record<string, Transaction>,
    [],
  );

  const downloadAudit = () => {
    const rows = [
      ["Timestamp", "Actor", "Role", "Action", "Target", "Detail"],
      ...audit.map((a) => [a.at, a.actor, auditRoleLabel(a.role), a.action, a.target, a.detail]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bravera-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const addNote = (id: string) => {
    const text = noteDraft.trim();
    if (!text) return;
    if (!can("Investigate and escalate AML flags") && !can("File and dismiss review cases"))
      return deny("Add case notes");
    const author = ROLE_LABELS[role];
    setFlags((cur) =>
      cur.map((f) =>
        f.id === id
          ? { ...f, notes: [...f.notes, { id: `n-${crypto.randomUUID()}`, author, at: new Date().toISOString().slice(0, 16).replace("T", " "), text }] }
          : f,
      ),
    );
    setNoteDraft("");
    const f = flags.find((x) => x.id === id)!;
    log("Case note added", f.customerName, text.slice(0, 120));
  };

  const reassign = (id: string, assignee: string) => {
    if (!can("Investigate and escalate AML flags")) return deny("Reassign cases");
    setFlags((cur) => cur.map((f) => (f.id === id ? { ...f, assignee } : f)));
    const f = flags.find((x) => x.id === id)!;
    log("Case reassigned", f.customerName, `Assigned to ${assignee}.`);
  };

  const fileSar = (id: string) => {
    if (!can("Investigate and escalate AML flags")) return deny("File a SAR");
    const narrative = sarNarrative.trim();
    if (narrative.length < 40)
      return setToast("SAR narrative must be at least 40 characters. Describe who, what, when and why.");
    const f = flags.find((x) => x.id === id)!;
    setFlags((cur) =>
      cur.map((x) =>
        x.id === id
          ? {
              ...x,
              status: "escalated",
              sar: {
                filedAt: new Date().toISOString().slice(0, 10),
                dueDate: sarDeadline(x.detectedAt),
                narrative,
                filedBy: ROLE_LABELS[role],
              },
              notes: [
                ...x.notes,
                {
                  id: `n-${crypto.randomUUID()}`,
                  author: ROLE_LABELS[role],
                  at: new Date().toISOString().slice(0, 16).replace("T", " "),
                  text: `SAR filed. Narrative: ${narrative.slice(0, 180)}`,
                  action: "escalated",
                },
              ],
            }
          : x,
      ),
    );
    setSarNarrative("");
    setShowSarForm(false);
    log("SAR filed", f.customerName, `Filing due ${sarDeadline(f.detectedAt)} (${SAR_FILING_DAYS} days from detection).`);
  };

  const setFlagStatus = (id: string, status: AmlFlag["status"], cap: string) => {
    if (!can(cap)) return deny(cap);
    setFlags((cur) => cur.map((f) => (f.id === id ? { ...f, status } : f)));
    const f = flags.find((x) => x.id === id)!;
    log(`Flag ${status}`, f.customerName, `${FLAG_TYPE_LABELS[f.type]} • ${money(f.amount)} • ${f.txIds.length} transaction(s).`);
  };

  const saveLimit = (key: LimitKey, value: number) => {
    if (!can("Change product limits and fee schedule")) return deny("Change product limits and fee schedule");
    setLimits((cur) => ({ ...cur, [key]: value }));
    log("Limit updated", LIMIT_LABELS[key].label, `Set to ${money(value)}. Applies to new transactions.`);
  };

  const revokeRootSessions = async () => {
    if (!window.confirm("Revoke every active Super Administrator session, including other devices? This browser will receive a fresh session.")) return;
    try {
      const result = await apiStaffRevokeAllSessions();
      setToast(`Other Super Administrator sessions revoked (${result.revoked}).`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not revoke Super Administrator sessions.");
    }
  };

  const createCustomerProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const created = await apiStaffCreateCustomer(newCustomer);
      setNewCustomer({ userId: "", first: "", last: "", email: "", password: "" });
      setInitialPinNotice(`Customer profile created. Give them their temporary PIN once: ${created.initialPin}. The PIN is not shown again.`);
      setBankingUsers((await apiStaffUsers()).users);
      log("Sandbox customer created", created.user.userId || created.user.email, "A temporary random PIN was generated.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not create the sandbox customer.");
    }
  };

  const createStaffAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const superPrivileges = Object.fromEntries(SUPER_ADMIN_POWERS.map(([key]) => [key, grantSuperPrivileges[key] === true]));
      await apiCreateStaff({ ...newStaff, superAdmin: grantFullSuperAdmin, superPrivileges });
      setNewStaff({ username: "", fullName: "", password: "", role: "admin" });
      setGrantFullSuperAdmin(false);
      setGrantSuperPrivileges({});
      setStaffDirectory((await apiStaffAdmins()).admins);
      log("Staff account created", newStaff.username, `${newStaff.role} account added.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not create the staff account.");
    }
  };

  const updateStaffRecord = async (id: string, patch: Record<string, unknown>) => {
    try {
      await apiUpdateStaff(id, patch);
      setStaffDirectory((await apiStaffAdmins()).admins);
      setToast("Staff account updated. Its active sessions were revoked.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not update the staff account.");
    }
  };

  const deleteStaffRecord = async (id: string, username: string) => {
    if (!window.confirm(`Remove staff account @${username}? Assigned customers must be reassigned first.`)) return;
    try {
      await apiDeleteStaff(id);
      setStaffDirectory((await apiStaffAdmins()).admins);
      setToast(`Staff account @${username} removed.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not remove the staff account.");
    }
  };

  const assignCustomerOwner = async (userId: string, ownerAdminId: string) => {
    try {
      await apiAssignOwner(userId, ownerAdminId || null);
      const { users } = await apiStaffUsers();
      setBankingUsers(users);
      const owner = staffDirectory.find((item) => item.id === ownerAdminId);
      log("Customer owner changed", userId, owner ? `Assigned to ${owner.fullName}.` : "Returned to the unassigned root queue.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not change customer ownership.");
    }
  };

  const assignCustomerPin = async (userId: string, pin: string, name: string) => {
    if (!can("Set customer PIN")) return deny("Set customer PIN");
    try {
      await apiSetCustomerPin(userId, pin);
      setCustomerPinDraft((current) => ({ ...current, [userId]: "" }));
      log("Customer PIN set", name, "A new 4-digit PIN was assigned.");
      const data = await apiStaffUsers();
      setBankingUsers(data.users);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Unable to set PIN.");
    }
  };

  return (
    <div className="adm" data-admin-console>
      <div className="adm-utility-strip">
        <div className="adm-utility-inner">
          <span className="adm-utility-env">Bravera Administration · Secure staff environment</span>
          <div className="adm-utility-links">
            <Link to="/">Bravera.com</Link>
            <span aria-hidden="true">|</span>
            {visibleTabs.some((item) => item.id === "audit") && <button type="button" onClick={() => setTab("audit")}>Security &amp; audit</button>}
          </div>
        </div>
      </div>

      <header className="adm-header">
        <div className="adm-header-inner">
          <div className="adm-header-main">
            <button type="button" className="adm-brand-button" onClick={() => setTab("overview")} aria-label="Bravera Administration home">
              <img className="adm-brand-logo" src={MOBILE_ASSETS.menuLogo} alt="" />
            </button>
            <span className="adm-header-divider" />
            <span className="adm-console-name">Staff Console</span>
            <nav className="adm-primary-nav" aria-label="Admin sections">
              {visibleTabs.map((t) => (
                <button key={t.id} type="button" className={tab === t.id ? "is-active" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
                  {t.label}
                  {canSeeGlobalOperations && t.id === "monitoring" && summary.openFlags > 0 && <span className="adm-nav-count">{summary.openFlags}</span>}
                </button>
              ))}
            </nav>
          </div>
          <div className="adm-header-actions">
            {staffAuthenticated ? (
              <span className="adm-role-control" aria-live="polite"><span>Signed in</span><strong>{staffIdentity?.fullName} · {staffIdentity?.isRoot ? "Environment root" : staffIdentity?.superAdmin ? "Super Administrator (delegated)" : ROLE_LABELS[role]}</strong></span>
            ) : (
              <>
                <label className="adm-role-control" htmlFor="adm-staff-username">
                  <span>Staff username</span>
                  <input id="adm-staff-username" aria-label="Staff username" type="text" value={staffUsername} onChange={(e) => setStaffUsername(e.target.value)} autoComplete="username" placeholder="Configured staff username" />
                </label>
                <label className="adm-role-control" htmlFor="adm-staff-password">
                  <span>Password</span>
                  <input id="adm-staff-password" aria-label="Staff password" type="password" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} autoComplete="current-password" placeholder="Staff password" onKeyDown={(e) => { if (e.key === "Enter" && staffUsername && staffPassword) setStaffAuth({ username: staffUsername, password: staffPassword }); }} />
                </label>
                <button type="button" className="adm-sign-out" disabled={!staffUsername || !staffPassword} onClick={() => setStaffAuth({ username: staffUsername, password: staffPassword })}>Log in</button>
              </>
            )}
            {staffAuthenticated && <Link className="adm-customer-view" to="/dashboards/checking"><Eye size={14} /> Customer view</Link>}
            {staffAuthenticated && <button type="button" className="adm-sign-out" onClick={() => {
              void apiStaffLogout();
              setStaffAuth(null);
              setStaffUsername("");
              setStaffPassword("");
              setStaffIdentity(null);
              setStaffAuthenticated(false);
              setBankingUsers([]);
              setLedgerUserId("");
              setStaffLedger(null);
            }}>Sign out</button>}
          </div>
        </div>
      </header>

      <div className="adm-main">
        {staffAuthenticated ? <>
        <header className="adm-topbar">
          <div>
            <h1>{TABS.find((t) => t.id === tab)!.label}</h1>
            <p>Internal operations • {ROLE_LABELS[role]}</p>
          </div>
          <span className="adm-status-pill">Staff console</span>
        </header>

        {/* ---------------- Overview ---------------- */}
        {tab === "overview" && (
          <div className="adm-body">
            {canSeeGlobalOperations ? <>
            <div className="adm-kpis">
              {[
                { label: "Total deposits", value: money(summary.deposits), sub: `${CUSTOMERS.length} customers`, icon: Wallet },
                { label: "Wealth under management", value: money(summary.wealth), sub: "Portfolio + trust", icon: TrendingUp },
                { label: "Loans outstanding", value: money(summary.loans), sub: `+ ${money(summary.credit)} revolving`, icon: Landmark },
                { label: "Volume today", value: money(summary.volumeToday), sub: "All rails", icon: Activity },
              ].map((k) => (
                <div className="adm-kpi" key={k.label}>
                  <k.icon size={17} />
                  <span className="adm-kpi-label">{k.label}</span>
                  <span className="adm-kpi-value">{k.value}</span>
                  <span className="adm-kpi-sub">{k.sub}</span>
                </div>
              ))}
            </div>

            <div className="adm-grid-2">
              <section className="adm-panel">
                <header className="adm-panel-head">
                  <h2>Open review items</h2>
                  <span className="adm-badge adm-badge-high">{summary.openFlags} open</span>
                </header>
                {flags.filter((f) => f.status !== "dismissed").slice(0, 5).map((f) => (
                  <button type="button" key={f.id} className="adm-flag-row" onClick={() => { setTab("monitoring"); setExpandedFlag(f.id); }}>
                    <span className={`adm-badge ${SEVERITY_CLASS[f.severity]}`}>{f.severity}</span>
                    <span className="adm-flag-row-body">
                      <strong>{f.customerName}</strong>
                      <small>{FLAG_TYPE_LABELS[f.type]} • {money(f.amount)}</small>
                    </span>
                    <span className="adm-flag-status">{f.status}</span>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </section>

              <section className="adm-panel">
                <header className="adm-panel-head">
                  <h2>Compliance posture</h2>
                </header>
                <dl className="adm-dl">
                  <div><dt>High-severity flags</dt><dd className="adm-neg">{summary.highFlags}</dd></div>
                  <div><dt>KYC not verified</dt><dd className="adm-neg">{summary.kycPending}</dd></div>
                  <div><dt>Restricted customers</dt><dd>{summary.restricted}</dd></div>
                  <div><dt>Escrow held</dt><dd>{money(summary.escrow)}</dd></div>
                  <div><dt>Net position</dt><dd className={summary.totalAssets - summary.totalLiabilities >= 0 ? "adm-pos" : "adm-neg"}>
                    {money(summary.totalAssets - summary.totalLiabilities)}
                  </dd></div>
                </dl>
                <p className="adm-note">
                  Regulatory context: cash transactions over $10,000 trigger a Currency Transaction
                  Report; structuring below that threshold is itself reportable. Sample data only.
                </p>
              </section>
            </div>
            </> : <div className="adm-callout adm-callout-info"><Users size={16} /><div><strong>Your scoped desk</strong><p>Customers and account records are loaded from the server using your staff ownership assignment. No synthetic global dashboard, AML case, or portfolio totals are exposed to limited staff. The overview data elsewhere in this console is demonstration-only.</p></div></div>}
          </div>
        )}

        {/* ---------------- Customers ---------------- */}
        {tab === "customers" && (
          <div className="adm-body">
            <div className="adm-callout adm-callout-info"><Users size={16} /><div><strong>Server-scoped sandbox directory</strong><p>Only customers assigned to your staff account are listed. Unassigned customers are visible to the environment Super Administrator only. These are simulated profiles, not real bank customers.</p></div></div>
            {initialPinNotice && <div className="adm-callout adm-callout-ok" role="status"><Lock size={16} /><div><strong>One-time temporary PIN</strong><p>{initialPinNotice}</p></div><button type="button" className="adm-btn-sm" onClick={() => setInitialPinNotice("")}>Dismiss</button></div>}
            {canCreateCustomers && <section className="adm-panel"><header className="adm-panel-head"><h2>Create sandbox customer</h2><span className="adm-badge adm-badge-low">Simulated profile</span></header><form className="adm-staff-create" onSubmit={(event) => void createCustomerProfile(event)}>
              <label>First name<input required value={newCustomer.first} onChange={(event) => setNewCustomer((current) => ({ ...current, first: event.target.value }))} /></label>
              <label>Last name<input required value={newCustomer.last} onChange={(event) => setNewCustomer((current) => ({ ...current, last: event.target.value }))} /></label>
              <label>Email<input type="email" required value={newCustomer.email} onChange={(event) => setNewCustomer((current) => ({ ...current, email: event.target.value }))} /></label>
              <label>Customer username (optional)<input minLength={4} maxLength={32} pattern="[A-Za-z0-9._-]{4,32}" value={newCustomer.userId} onChange={(event) => setNewCustomer((current) => ({ ...current, userId: event.target.value }))} /></label>
              <label>Initial customer password<input type="password" minLength={8} required autoComplete="new-password" value={newCustomer.password} onChange={(event) => setNewCustomer((current) => ({ ...current, password: event.target.value }))} /></label>
              <button type="submit" className="adm-btn">Create customer profile</button>
            </form></section>}
            <div className="adm-search-row">
              <Search size={16} />
              <input aria-label="Search customers" placeholder="Search name, user ID or email" value={query} onChange={(e) => setQuery(e.target.value)} />
              <span className="adm-count">{customers.length} accessible</span>
            </div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>Customer</th><th>User ID</th><th>PIN</th><th>Assigned owner</th><th>Actions</th></tr></thead>
                <tbody>
                  {customers.map((user) => (
                    <tr key={user.id}>
                      <td><strong>{user.first} {user.last}</strong><small>{user.email}</small><small className="adm-mono">Profile {user.id}</small></td>
                      <td className="adm-mono">{user.userId}</td>
                      <td>{user.hasPin ? "Set · value hidden" : "Not set"}</td>
                      <td>{canAssignOwners ? (
                        <select aria-label={`Assigned staff owner for ${user.userId}`} value={user.ownerAdminId || ""} onChange={(event) => void assignCustomerOwner(user.userId, event.target.value)}>
                          <option value="">Environment Super Administrator</option>
                          {staffDirectory.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.role === "auditor" ? "Auditor" : "Administrator"}</option>)}
                        </select>
                      ) : user.ownerName || "Assigned staff"}</td>
                      <td>
                        {(staffIdentity?.isRoot || staffIdentity?.superAdmin || staffIdentity?.capabilities?.manageAccounts) && <button type="button" className="adm-btn-sm" onClick={() => { setLedgerUserId(user.userId); setTab("accounts"); }} aria-label={`Inspect sandbox ledger for ${user.first} ${user.last}`}><Eye size={13} /> Ledger</button>}
                        {can("Set customer PIN") && <span className="adm-pin-inline"><input aria-label={`New customer PIN for ${user.userId}`} inputMode="numeric" maxLength={4} placeholder="4-digit PIN" value={customerPinDraft[user.userId] || ""} onChange={(event) => setCustomerPinDraft((current) => ({ ...current, [user.userId]: event.target.value.replace(/\D/g, "").slice(0, 4) }))} /><button type="button" className="adm-btn-sm" disabled={(customerPinDraft[user.userId] || "").length !== 4} onClick={() => void assignCustomerPin(user.userId, customerPinDraft[user.userId], `${user.first} ${user.last}`)}>Set PIN</button></span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!customers.length && <div className="adm-empty"><Users size={28} /><h2>No accessible sandbox customers</h2><p>This account has no assigned customers, or the current search returned no matches.</p></div>}
          </div>
        )}

        {/* ---------------- Accounts & Ledger (read-only sandbox inspector) ---------------- */}
        {tab === "accounts" && (
          <div className="adm-body">
            <div className="adm-ledger-toolbar">
              <label htmlFor="adm-ledger-customer">Sandbox customer</label>
              <select
                id="adm-ledger-customer"
                value={ledgerUserId}
                disabled={!staffAuthenticated || bankingUsers.length === 0}
                onChange={(event) => setLedgerUserId(event.target.value)}
              >
                {bankingUsers.map((user) => (
                  <option key={user.userId} value={user.userId}>
                    {user.first} {user.last} · {user.userId}
                  </option>
                ))}
              </select>
              <span className="adm-sandbox-stamp">Read only · Simulated data · No live rails</span>
            </div>
            {!staffAuthenticated ? (
              <div className="adm-callout adm-callout-warn" role="status">
                <Lock size={16} />
                <div><strong>Staff sign-in required</strong><p>Sign in with your staff username and password to inspect permitted sandbox ledgers.</p></div>
              </div>
            ) : ledgerLoading ? (
              <div className="adm-empty" role="status"><Activity size={24} /><h2>Loading sandbox ledger</h2><p>Reading the selected demo customer’s saved records.</p></div>
            ) : ledgerError ? (
              <div className="adm-callout adm-callout-warn" role="alert"><AlertTriangle size={16} /><div><strong>Ledger unavailable</strong><p>{ledgerError}</p></div></div>
            ) : staffLedger ? (
              <>
                <div className="adm-kpis">
                  <div className="adm-kpi"><Landmark size={17} /><span className="adm-kpi-label">Demo accounts</span><span className="adm-kpi-value">{staffLedger.accounts.length}</span><span className="adm-kpi-sub">{staffLedger.user.first} {staffLedger.user.last}</span></div>
                  <div className="adm-kpi"><Activity size={17} /><span className="adm-kpi-label">Ledger entries</span><span className="adm-kpi-value">{staffLedger.transactionCount}</span><span className="adm-kpi-sub">Persisted simulator transactions</span></div>
                  <div className="adm-kpi"><ShieldAlert size={17} /><span className="adm-kpi-label">PIN status</span><span className="adm-kpi-value">{staffLedger.user.hasPin ? "Set" : "Not set"}</span><span className="adm-kpi-sub">PIN value is never shown</span></div>
                </div>
                <div className="adm-grid-2">
                  <section className="adm-panel">
                    <header className="adm-panel-head"><h2>Accounts</h2><span className="adm-badge adm-badge-low">Read only</span></header>
                    <div className="adm-table-wrap adm-ledger-table-wrap">
                      <table className="adm-table">
                        <thead><tr><th>Account</th><th>Type</th><th>Number</th><th>Balance</th></tr></thead>
                        <tbody>
                          {staffLedger.accounts.map((account) => (
                            <tr key={account.id}>
                              <td><strong>{account.name}</strong></td>
                              <td>{account.kind}</td>
                              <td className="adm-mono">••{account.last4}</td>
                              <td className="adm-mono">{money(account.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="adm-panel">
                    <header className="adm-panel-head"><h2>Recent ledger entries</h2><span className="adm-count">{staffLedger.transactionCount} total</span></header>
                    {staffLedger.transactions.length ? (
                      <div className="adm-table-wrap adm-ledger-table-wrap">
                        <table className="adm-table">
                          <thead><tr><th>Date</th><th>Transaction</th><th>Account</th><th>Amount</th></tr></thead>
                          <tbody>
                            {staffLedger.transactions.map((transaction) => (
                              <tr key={transaction.id}>
                                <td className="adm-mono">{transaction.date}</td>
                                <td><strong>{transaction.name}</strong><small className="adm-ledger-description">{transaction.description}</small></td>
                                <td>{staffLedger.accounts.find((account) => account.id === transaction.accountId)?.name || transaction.accountId}</td>
                                <td className={`adm-mono ${transaction.amount < 0 ? "adm-neg" : "adm-pos"}`}>{money(transaction.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="adm-empty"><Activity size={24} /><h2>No ledger activity yet</h2><p>This sandbox customer has no persisted transaction entries.</p></div>
                    )}
                    {staffLedger.transactionCount > staffLedger.transactions.length && <p className="adm-note">Showing the {staffLedger.transactions.length} most recent of {staffLedger.transactionCount} entries. More ledger search and export controls are planned for a later phase.</p>}
                  </section>
                </div>
                <section className="adm-panel adm-card-editor">
                  <header className="adm-panel-head"><h2>Card details</h2><span className="adm-sandbox-stamp">Simulated display data</span></header>
                  <p className="adm-note">Edit the customer-facing label, product name, cardholder, display digits, and expiry. Full card numbers and security codes are never stored or editable here.</p>
                  <div className="adm-card-editor-grid">
                    {cardProfilesUserId !== ledgerUserId ? <p role="status">Loading this customer’s card details…</p> : CARDS.map((card) => {
                      const draft = cardDrafts[card.id] || {};
                      return <form className="adm-card-editor-item" key={card.id} onSubmit={async (event) => {
                        event.preventDefault();
                        if (!canEditCards) { setToast("Blocked: card details require account-management permission."); return; }
                        try {
                          const saved = await apiStaffUpdateCardProfile(ledgerUserId, card.id, draft);
                          setCardDrafts((current) => ({ ...current, [card.id]: saved.profile }));
                          setToast(`${saved.profile.label || card.label} details saved for ${staffLedger.user.first} ${staffLedger.user.last}.`);
                        } catch (error) { setToast(error instanceof Error ? error.message : "Card details could not be saved."); }
                      }}>
                        <strong>{card.label}</strong>
                        {([ ["label", "Card label"], ["product", "Product name"], ["holder", "Cardholder"], ["last4", "Display digits"], ["expires", "Expiry (MM/YY)"] ] as const).map(([field, label]) => (
                          <label key={field}>{label}<input value={draft[field] || ""} maxLength={field === "holder" ? 80 : field === "product" ? 60 : 40} inputMode={field === "last4" ? "numeric" : undefined} pattern={field === "last4" ? "[0-9]{4}" : undefined} disabled={!canEditCards} onChange={(event) => setCardDrafts((current) => ({ ...current, [card.id]: { ...current[card.id], [field]: event.target.value } }))} /></label>
                        ))}
                        <button className="adm-btn adm-btn-primary" type="submit" disabled={!canEditCards}>{canEditCards ? "Save card details" : "Account-management permission required"}</button>
                      </form>;
                    })}
                  </div>
                  <p className="adm-note">Edits are recorded in the staff audit trail. Card details apply only to this customer and remain demo data.</p>
                </section>
                <p className="adm-note">These account balances and transaction entries are simulated sample data. This screen cannot post, edit, or settle transactions.</p>
              </>
            ) : (
              <div className="adm-empty"><Users size={24} /><h2>No sandbox customers available</h2><p>Create a demo customer account before inspecting a ledger.</p></div>
            )}
          </div>
        )}

        {/* ---------------- Monitoring ---------------- */}
        {tab === "monitoring" && (
          <div className="adm-body">
            <div className="adm-callout adm-callout-warn"><ShieldAlert size={16} /><div><strong>Illustrative, non-persistent demo cases</strong><p>These seeded AML examples are not linked to persisted sandbox customers. A limited staff member sees none of them; they do not represent live monitoring, regulatory filing, or real customer activity.</p></div></div>
            <div className="adm-filter-row">
              <div className="adm-segment" role="radiogroup" aria-label="Severity">
                {([["all", "All"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={severity === v} className={severity === v ? "is-active" : ""} onClick={() => setSeverity(v)}>{l}</button>
                ))}
              </div>
              <div className="adm-segment" role="radiogroup" aria-label="Case status">
                {([["all", "Any status"], ["open", "Open"], ["investigating", "Investigating"], ["escalated", "Escalated"], ["dismissed", "Dismissed"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={statusFilter === v} className={statusFilter === v ? "is-active" : ""} onClick={() => setStatusFilter(v)}>{l}</button>
                ))}
              </div>
              <span className="adm-count">{filteredFlags.length} case{filteredFlags.length === 1 ? "" : "s"}</span>
            </div>

            {filteredFlags.map((f) => {
              const open = expandedFlag === f.id;
              return (
                <section className={`adm-panel adm-flag ${f.severity === "high" ? "is-high" : ""}`} key={f.id}>
                  <header className="adm-panel-head adm-flag-head">
                    <button type="button" className="adm-flag-toggle" aria-expanded={open} onClick={() => setExpandedFlag(open ? null : f.id)}>
                      <span className={`adm-badge ${SEVERITY_CLASS[f.severity]}`}>{f.severity}</span>
                      <span className="adm-flag-title">
                        <strong>{FLAG_TYPE_LABELS[f.type]} — {f.customerName}</strong>
                        <small>
                          {money(f.amount)} • detected {dateLabel(f.detectedAt, "full")} • {f.txIds.length} txn • {f.status} • {f.assignee}
                        </small>
                      </span>
                      <ChevronDown size={17} className={open ? "rotate" : ""} />
                    </button>
                  </header>

                  {open && (
                    <div className="adm-flag-body">
                      <p className="adm-flag-desc">{f.description}</p>
                      <div className="adm-callout adm-callout-info">
                        <ShieldAlert size={16} />
                        <div><strong>Typology</strong><p>{f.typologyNote}</p></div>
                      </div>

                      <h3>Linked transactions</h3>
                      <div className="adm-table-wrap adm-txn-table">
                        <table className="adm-table">
                          <thead><tr><th>Date</th><th>Description</th><th>Account</th><th>Rail</th><th>Amount</th></tr></thead>
                          <tbody>
                            {f.txIds.map((id) => {
                              const t = txById[id];
                              if (!t) return null;
                              return (
                                <tr key={id}>
                                  <td>{dateLabel(t.date)}</td>
                                  <td>{t.name}<small>{t.description}</small></td>
                                  <td>{ACCOUNT_BY_ID[t.accountId]?.name ?? t.accountId}</td>
                                  <td>{t.method}</td>
                                  <td className={t.amount > 0 ? "adm-pos" : "adm-neg"}>
                                    {t.amount > 0 ? "+" : "\u2212"}{money(Math.abs(t.amount))}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="adm-assignee">
                        <label htmlFor={`assignee-${f.id}`}>Assigned to</label>
                        <select
                          id={`assignee-${f.id}`}
                          value={f.assignee}
                          onChange={(e) => reassign(f.id, e.target.value)}
                        >
                          {STAFF_MEMBERS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                        {f.status === "escalated" && !f.sar && (
                          <span className="adm-sar-due adm-sar-due-warn">
                            SAR due {dateLabel(sarDeadline(f.detectedAt), "full")} ({caseDaysRemaining(f.detectedAt)} days left)
                          </span>
                        )}
                        {f.sar && (
                          <span className="adm-sar-due adm-sar-due-ok">
                            SAR filed {dateLabel(f.sar.filedAt, "full")} • {f.sar.filedBy}
                          </span>
                        )}
                      </div>

                      <h3>Case timeline</h3>
                      <ul className="adm-timeline">
                        {f.notes.map((n) => (
                          <li key={n.id}>
                            <span className="adm-timeline-dot" />
                            <span className="adm-timeline-body">
                              <strong>{n.author}</strong>
                              <small>{n.at}{n.action ? ` • ${n.action}` : ""}</small>
                              <p>{n.text}</p>
                            </span>
                          </li>
                        ))}
                      </ul>

                      <form
                        className="adm-note-form"
                        onSubmit={(e) => { e.preventDefault(); addNote(f.id); }}
                      >
                        <label htmlFor={`note-${f.id}`}>Add a case note</label>
                        <textarea
                          id={`note-${f.id}`}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          rows={3}
                          maxLength={1000}
                          placeholder="Document the facts supporting your decision — these become part of the exam record."
                        />
                        <button type="submit" className="adm-btn" disabled={!noteDraft.trim()}>
                          <FileClock size={15} /> Add note
                        </button>
                      </form>

                      {f.status === "escalated" && !f.sar && !showSarForm && (
                        <button type="button" className="adm-btn adm-btn-danger" onClick={() => setShowSarForm(true)}>
                          <AlertTriangle size={15} /> File a SAR
                        </button>
                      )}

                      {f.status === "escalated" && showSarForm && !f.sar && (
                        <form className="adm-sar-form" onSubmit={(e) => { e.preventDefault(); fileSar(f.id); }}>
                          <h4>Suspicious Activity Report</h4>
                          <p className="adm-note">
                            Filing deadline is {SAR_FILING_DAYS} days from initial detection of facts
                            constituting a basis for filing — {dateLabel(sarDeadline(f.detectedAt), "full")}.
                          </p>
                          <label htmlFor={`sar-${f.id}`}>Narrative</label>
                          <textarea
                            id={`sar-${f.id}`}
                            value={sarNarrative}
                            onChange={(e) => setSarNarrative(e.target.value)}
                            rows={5}
                            maxLength={2000}
                            placeholder="Describe who, what, when, where, why and how. Identify the subjects and the basis for suspicion."
                          />
                          <div className="bank-chip-row">
                            <button type="submit" className="adm-btn adm-btn-danger">File SAR</button>
                            <button type="button" className="adm-btn adm-btn-ghost" onClick={() => setShowSarForm(false)}>Cancel</button>
                          </div>
                        </form>
                      )}

                      {f.sar && (
                        <div className="adm-callout adm-callout-warn adm-sar-filed">
                          <AlertTriangle size={16} />
                          <div>
                            <strong>SAR filed {dateLabel(f.sar.filedAt, "full")}</strong>
                            <p>Filed by {f.sar.filedBy} • due {dateLabel(f.sar.dueDate, "full")}</p>
                            <p className="adm-sar-narrative">{f.sar.narrative}</p>
                          </div>
                        </div>
                      )}

                      <div className="adm-actions">
                        <button type="button" className="adm-btn" onClick={() => setFlagStatus(f.id, "investigating", "Investigate and escalate AML flags")}>
                          <Eye size={15} /> Investigating
                        </button>
                        <button type="button" className="adm-btn adm-btn-ghost" onClick={() => setFlagStatus(f.id, "dismissed", "File and dismiss review cases")}>
                          <XCircle size={15} /> Dismiss
                        </button>
                        <span className="adm-actions-note">
                          Escalation is a Suspicious Activity Report decision — document supporting facts in a case note before filing.
                        </span>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
            {!filteredFlags.length && (
              <div className="adm-empty"><ShieldAlert size={28} /><h2>No cases match</h2><p>Adjust the severity or status filters.</p></div>
            )}
          </div>
        )}

        {/* ---------------- Limits & fees ---------------- */}
        {tab === "limits" && can("Change product limits and fee schedule") && (
          <div className="adm-body">
            {!can("Change product limits and fee schedule") && (
              <div className="adm-callout adm-callout-warn">
                <Lock size={16} />
                <div><strong>Read-only</strong><p>{ROLE_LABELS[role]} cannot change limits. Switch to Super Admin to edit.</p></div>
              </div>
            )}
            <div className="adm-grid-2">
              <section className="adm-panel">
                <header className="adm-panel-head"><h2>Product limits</h2></header>
                {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => (
                  <div className="adm-limit" key={k}>
                    <div className="adm-limit-info">
                      <strong>{LIMIT_LABELS[k].label}</strong>
                      <small>{LIMIT_LABELS[k].hint}</small>
                    </div>
                    <div className="adm-limit-field">
                      <span>$</span>
                      <input
                        type="number" inputMode="decimal" step="1" min="0" aria-label={LIMIT_LABELS[k].label}
                        value={limits[k]}
                        onChange={(e) => saveLimit(k, Math.round(Number(e.target.value) * 100) / 100)}
                      />
                    </div>
                  </div>
                ))}
              </section>

              <section className="adm-panel">
                <header className="adm-panel-head"><h2>Impact preview</h2></header>
                <dl className="adm-dl">
                  <div><dt>Zelle® vs current default</dt><dd>{limits.zelleDaily === DEFAULT_LIMITS.zelleDaily ? "unchanged" : `${money(DEFAULT_LIMITS.zelleDaily)} → ${money(limits.zelleDaily)}`}</dd></div>
                  <div><dt>Mobile deposit limit</dt><dd>{money(limits.mobileDepositDaily)}</dd></div>
                  <div><dt>ATM withdrawal limit</dt><dd>{money(limits.dailyAtmWithdrawal)}</dd></div>
                  <div><dt>Overdraft fee</dt><dd>{money(limits.overdraftFee)}</dd></div>
                  <div><dt>Stop payment fee</dt><dd>{money(limits.stopPaymentFee)}</dd></div>
                </dl>
                <p className="adm-note">
                  These values match the customer-facing limits in online banking
                  (${DAILY_MOBILE_DEPOSIT_LIMIT} mobile deposit, ${STOP_PAYMENT_FEE} stop payment).
                  Changes here update the configuration on this device.
                </p>
              </section>
            </div>
          </div>
        )}

        {/* ---------------- Staff lifecycle & delegation ---------------- */}
        {tab === "staff" && canManageStaff && (
          <div className="adm-body">
            <div className="adm-callout adm-callout-info"><Users size={16} /><div><strong>Server-managed staff accounts</strong><p>Passwords are stored as salted hashes. Role changes, deactivation, password resets, and privilege changes revoke existing staff sessions. Auditors are read-only; only the environment root may grant Super Administrator powers.</p></div></div>
            <section className="adm-panel">
              <header className="adm-panel-head"><h2>Create staff account</h2><span className="adm-badge adm-badge-low">No default credentials</span></header>
              <form className="adm-staff-create" onSubmit={(event) => void createStaffAccount(event)}>
                <label>Username<input autoComplete="off" minLength={4} maxLength={32} pattern="[A-Za-z0-9._-]{4,32}" required value={newStaff.username} onChange={(event) => setNewStaff((current) => ({ ...current, username: event.target.value }))} /></label>
                <label>Full name<input required value={newStaff.fullName} onChange={(event) => setNewStaff((current) => ({ ...current, fullName: event.target.value }))} /></label>
                <label>Temporary password<input type="password" minLength={10} required autoComplete="new-password" value={newStaff.password} onChange={(event) => setNewStaff((current) => ({ ...current, password: event.target.value }))} /></label>
                <label>Role<select value={newStaff.role} onChange={(event) => { setNewStaff((current) => ({ ...current, role: event.target.value as "admin" | "auditor" })); setGrantFullSuperAdmin(false); setGrantSuperPrivileges({}); }}><option value="admin">Limited Administrator</option><option value="auditor">Read-only Auditor</option></select></label>
                {staffIdentity?.isRoot && newStaff.role === "admin" && <div className="adm-delegation-controls">
                  <label className="adm-checkbox"><input type="checkbox" checked={grantFullSuperAdmin} onChange={(event) => setGrantFullSuperAdmin(event.target.checked)} /> Grant full delegated Super Administrator access</label>
                  <div className="adm-delegation-grid">{SUPER_ADMIN_POWERS.map(([key, label]) => <label className="adm-checkbox" key={key}><input type="checkbox" checked={grantSuperPrivileges[key] === true} onChange={(event) => setGrantSuperPrivileges((current) => ({ ...current, [key]: event.target.checked }))} /> {label}</label>)}</div>
                </div>}
                <button type="submit" className="adm-btn" disabled={!canManageStaff}>Create staff account</button>
              </form>
            </section>
            {staffIdentity?.isRoot && <section className="adm-panel"><header className="adm-panel-head"><h2>Session controls</h2></header><p className="adm-note">Revoke every active root Super Administrator console session, including sessions on other devices. This tab receives a fresh session cookie.</p><button type="button" className="adm-btn adm-btn-danger" onClick={() => void revokeRootSessions()}><Lock size={14} /> Revoke all Super Administrator sessions</button></section>}
            <section className="adm-panel">
              <header className="adm-panel-head"><h2>Staff directory</h2><span className="adm-count">{staffDirectory.length} account{staffDirectory.length === 1 ? "" : "s"}</span></header>
              {!staffDirectory.length ? <div className="adm-empty"><Users size={24} /><h2>No staff records yet</h2><p>Create a limited administrator or auditor account above.</p></div> : <div className="adm-table-wrap"><table className="adm-table"><thead><tr><th>Staff</th><th>Role</th><th>Status</th><th>Account permissions / capabilities</th><th>Super Admin access</th><th>Actions</th></tr></thead><tbody>{staffDirectory.map((member) => {
                const elevated = member.superAdmin || Object.values(member.superPrivileges).some(Boolean);
                const canManageThis = Boolean(staffIdentity?.isRoot || (!elevated && member.id !== staffIdentity?.id));
                return <tr key={member.id}>
                  <td><strong>{member.fullName}</strong><small>@{member.username}</small></td>
                  <td><select aria-label={`Role for ${member.username}`} disabled={!canManageThis} value={member.role} onChange={(event) => void updateStaffRecord(member.id, { role: event.target.value })}><option value="admin">Limited Administrator</option><option value="auditor">Read-only Auditor</option></select></td>
                  <td><span className={`adm-badge ${member.active ? "adm-badge-ok" : "adm-badge-high"}`}>{member.active ? "Active" : "Disabled"}</span></td>
                  <td>{member.role === "admin" ? <div className="adm-delegation-grid">{STAFF_PERMISSION_OPTIONS.map(([key, label]) => <label className="adm-checkbox" key={key}><input type="checkbox" checked={member.permissions[key] === true} disabled={!canManageThis} onChange={(event) => void updateStaffRecord(member.id, { permissions: { ...member.permissions, [key]: event.target.checked } })} /> {label}</label>)}{STAFF_CAPABILITY_OPTIONS.map(([key, label]) => <label className="adm-checkbox" key={key}><input type="checkbox" checked={member.capabilities[key] === true} disabled={!canManageThis} onChange={(event) => void updateStaffRecord(member.id, { capabilities: { ...member.capabilities, [key]: event.target.checked } })} /> {label}</label>)}<small>Activity generation and staff messaging are not available yet.</small></div> : "No write permissions"}</td>
                  <td>{staffIdentity?.isRoot && member.role === "admin" ? <div className="adm-delegation-grid"><label className="adm-checkbox"><input type="checkbox" checked={member.superAdmin} onChange={(event) => void updateStaffRecord(member.id, { superAdmin: event.target.checked })} /> Full delegated access</label>{SUPER_ADMIN_POWERS.map(([key, label]) => <label className="adm-checkbox" key={key}><input type="checkbox" checked={member.superPrivileges[key] === true} disabled={member.superAdmin} onChange={(event) => void updateStaffRecord(member.id, { superPrivileges: { ...member.superPrivileges, [key]: event.target.checked } })} /> {label}</label>)}</div> : elevated ? "Elevated (root-managed)" : "None"}</td>
                  <td><div className="adm-action-stack"><button type="button" className="adm-btn-sm" disabled={!canManageThis} onClick={() => { const fullName = window.prompt("Update staff full name:", member.fullName); if (fullName === null) return; const username = window.prompt("Update staff username:", member.username); if (username === null) return; void updateStaffRecord(member.id, { fullName, username }); }}>Edit profile</button><button type="button" className="adm-btn-sm" disabled={!canManageThis} onClick={() => { const password = window.prompt(`Set a new password for @${member.username} (minimum 10 characters):`); if (password) void updateStaffRecord(member.id, { password }); }}>Reset password</button><button type="button" className="adm-btn-sm" disabled={!canManageThis} onClick={() => void updateStaffRecord(member.id, { active: !member.active })}>{member.active ? "Disable" : "Enable"}</button><button type="button" className="adm-btn-sm adm-btn-sm-danger" disabled={!canManageThis} onClick={() => void deleteStaffRecord(member.id, member.username)}>Remove</button></div></td>
                </tr>;
              })}</tbody></table></div>}
            </section>
            <p className="adm-note">This is a single-process, file-backed simulator store. For multi-instance or production deployments, move staff records, ownership metadata, sessions, and audit records to a shared transactional database before enabling these controls.</p>
          </div>
        )}

        {/* ---------------- Audit log ---------------- */}
        {tab === "audit" && can("View and export the audit log") && (
          <div className="adm-body">
            <div className="adm-audit-head">
              <p className="adm-note">
                Server-recorded staff sign-ins, directory reads, ownership changes, access denials, and staff lifecycle actions. Local-only fixture interactions are not shown as durable records.
              </p>
              <button type="button" className="adm-btn" onClick={downloadAudit}>
                <Download size={15} /> Export CSV
              </button>
            </div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>When</th><th>Actor</th><th>Role</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id}>
                      <td className="adm-mono">{a.at}</td>
                      <td>{a.actor}</td>
                      <td>{auditRoleLabel(a.role)}</td>
                      <td><strong>{a.action}</strong></td>
                      <td>{a.target}</td>
                      <td className="adm-detail-cell">{a.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <footer className="adm-footer">
          <span>Bravera staff console. Customer accounts and transactions.</span>
        </footer>
        </> : (
          <section className="adm-body adm-panel" aria-live="polite">
            <h1>Staff sign-in required</h1>
            <p>Sign in with your staff username and password. Customer PINs are not used for staff access. No built-in staff credentials are provided.</p>
            <p>Staff access is configured by the environment Super Administrator. This simulator is not connected to live banking or payment rails.</p>
          </section>
        )}

        {toast && (
          <div className="adm-toast" role="status">
            {toast.startsWith("Blocked") ? <Ban size={16} /> : <CheckCircle2 size={16} />}
            <span>{toast}</span>
            <button aria-label="Dismiss notification" onClick={() => setToast("")}><X size={15} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
