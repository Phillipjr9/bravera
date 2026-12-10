import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowUpRight, Ban, CheckCircle2, ChevronDown, Download,
  FileClock, Eye, Landmark, LayoutDashboard, Lock, LockOpen, Search, ShieldAlert, TrendingUp,
  Users, Wallet, X, XCircle,
} from "lucide-react";
import {
  ACCOUNT_BY_ID, DAILY_MOBILE_DEPOSIT_LIMIT, STOP_PAYMENT_FEE, dateLabel, money,
  type Transaction,
} from "../data/mobileBanking";
import {
  AML_FLAGS, ALL_ADMIN_TXNS, CUSTOMERS, CUSTOMER_ACCOUNT_IDS, CUSTOMER_BY_ID,
  DEFAULT_LIMITS, FLAG_TYPE_LABELS, LIMIT_LABELS, ROLE_LABELS,
  SAR_FILING_DAYS, SEED_AUDIT, STAFF_MEMBERS, caseDaysRemaining, portfolioSummary,
  roleCan, sarDeadline,
  type AmlFlag, type AdminRole, type AuditEntry, type Customer, type LimitConfig,
  type LimitKey,
} from "../data/admin";
import { apiSetCustomerPin, apiStaffLogout, apiStaffSession, apiStaffUserLedger, apiStaffUsers, type StaffBankingUser, type StaffLedgerSnapshot } from "../utils/api";
import "../styles/admin.css";

type AdminTab = "overview" | "customers" | "accounts" | "monitoring" | "limits" | "audit";

const TABS: { id: AdminTab; label: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "customers", label: "Customers", icon: Users },
  { id: "accounts", label: "Accounts & ledger", icon: Landmark },
  { id: "monitoring", label: "Transaction monitoring", icon: ShieldAlert },
  { id: "limits", label: "Limits & fees", icon: SlidersIcon },
  { id: "audit", label: "Audit log", icon: FileClock },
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
const KYC_CLASS: Record<Customer["kyc"], string> = {
  verified: "adm-badge-ok", pending: "adm-badge-med", expired: "adm-badge-high",
};

export function AdminDashboard() {
  const [role, setRole] = useState<AdminRole>("super_admin");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [flags, setFlags] = useState<AmlFlag[]>(AML_FLAGS);
  const [noteDraft, setNoteDraft] = useState("");
  const [sarNarrative, setSarNarrative] = useState("");
  const [showSarForm, setShowSarForm] = useState(false);
  const [limits, setLimits] = useState<LimitConfig>(DEFAULT_LIMITS);
  const [audit, setAudit] = useState<AuditEntry[]>(SEED_AUDIT);
  const [customerStatus, setCustomerStatus] = useState<Record<string, Customer["status"]>>(
    Object.fromEntries(CUSTOMERS.map((c) => [c.id, c.status])),
  );
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<"all" | "high" | "medium" | "low">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "investigating" | "escalated" | "dismissed">("all");
  const [expandedFlag, setExpandedFlag] = useState<string | null>("f-1");
  const [expandedCustomer, setExpandedCustomer] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [bankingUsers, setBankingUsers] = useState<StaffBankingUser[]>([]);
  const [ledgerUserId, setLedgerUserId] = useState("");
  const [staffLedger, setStaffLedger] = useState<StaffLedgerSnapshot | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState("");
  const [staffSecret, setStaffSecret] = useState("");
  const [staffAuthSecret, setStaffAuthSecret] = useState("");
  const [staffAuthenticated, setStaffAuthenticated] = useState(false);

  const balance = (id: string) => ACCOUNT_BY_ID[id]?.balance ?? 0;
  const summary = useMemo(() => portfolioSummary(Object.values(ACCOUNT_BY_ID), balance), []);

  const log = (action: string, target: string, detail: string) => {
    setAudit((cur) => [
      { id: `a-${crypto.randomUUID()}`, actor: "You", role, action, target, detail, at: new Date().toISOString().slice(0, 16).replace("T", " ") },
      ...cur,
    ]);
    setToast(`${action} — ${target}`);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setStaffAuthenticated(false);
    if (!staffAuthSecret) return;
    let active = true;
    void apiStaffSession(role, staffAuthSecret)
      .then(() => {
        if (!active) return;
        setStaffAuthenticated(true);
        if (role === "super_admin") {
          void apiStaffUsers().then((data) => {
            if (active) {
              setBankingUsers(data.users);
              setLedgerUserId((current) =>
                data.users.some((user) => user.userId === current)
                  ? current
                  : data.users[0]?.userId || "",
              );
            }
          }).catch((error: unknown) => {
            if (active) setToast(error instanceof Error ? error.message : "Could not load staff users.");
          });
        } else {
          setBankingUsers([]);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setBankingUsers([]);
          setToast(error instanceof Error ? error.message : "Staff sign-in failed.");
        }
      });
    return () => { active = false; };
  }, [role, staffAuthSecret]);

  useEffect(() => {
    if (tab !== "accounts" || role !== "super_admin" || !staffAuthenticated || !ledgerUserId) {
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

  const can = (cap: string) => roleCan(role, cap);
  const deny = (cap: string) => {
    setToast(`Blocked: ${ROLE_LABELS[role]} lacks "${cap}".`);
  };

  const filteredFlags = flags.filter(
    (f) =>
      (severity === "all" || f.severity === severity) &&
      (statusFilter === "all" || f.status === statusFilter),
  );

  const customers = CUSTOMERS.filter((c) =>
    !query || `${c.name} ${c.city} ${c.email}`.toLowerCase().includes(query.toLowerCase()),
  );

  const txById = useMemo(
    () => Object.fromEntries(ALL_ADMIN_TXNS.map((t) => [t.id, t])) as Record<string, Transaction>,
    [],
  );

  const downloadAudit = () => {
    const rows = [
      ["Timestamp", "Actor", "Role", "Action", "Target", "Detail"],
      ...audit.map((a) => [a.at, a.actor, ROLE_LABELS[a.role], a.action, a.target, a.detail]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bravera-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
    log("Audit log exported", `${audit.length} entries`, "CSV download generated.");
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

  const toggleCustomerStatus = (id: string) => {
    if (!can("Restrict or reinstate customer access")) return deny("Restrict or reinstate customer access");
    const next = customerStatus[id] === "restricted" ? "active" : "restricted";
    setCustomerStatus((cur) => ({ ...cur, [id]: next }));
    const c = CUSTOMER_BY_ID[id];
    log(next === "restricted" ? "Access restricted" : "Access reinstated", c.name, `Customer status set to ${next}.`);
  };

  const saveLimit = (key: LimitKey, value: number) => {
    if (!can("Change product limits and fee schedule")) return deny("Change product limits and fee schedule");
    setLimits((cur) => ({ ...cur, [key]: value }));
    log("Limit updated", LIMIT_LABELS[key].label, `Set to ${money(value)}. Applies to new transactions.`);
  };

  const assignCustomerPin = async (userId: string, pin: string, name: string) => {
    if (!can("Set customer PIN")) return deny("Set customer PIN");
    try {
      await apiSetCustomerPin(userId, pin);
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
            <button type="button" onClick={() => setTab("audit")}>Security &amp; audit</button>
          </div>
        </div>
      </div>

      <header className="adm-header">
        <div className="adm-header-inner">
          <div className="adm-header-main">
            <button type="button" className="adm-brand-button" onClick={() => setTab("overview")} aria-label="Bravera Administration home">
              <span className="adm-brand-symbol">B</span>
              <span className="adm-brand-name">Bravera</span>
            </button>
            <span className="adm-header-divider" />
            <span className="adm-console-name">Super Admin Console</span>
            <nav className="adm-primary-nav" aria-label="Admin sections">
              {TABS.map((t) => (
                <button key={t.id} type="button" className={tab === t.id ? "is-active" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
                  {t.label}
                  {t.id === "monitoring" && summary.openFlags > 0 && <span className="adm-nav-count">{summary.openFlags}</span>}
                </button>
              ))}
            </nav>
          </div>
          <div className="adm-header-actions">
            <label className="adm-role-control" htmlFor="adm-role-select">
              <span>Acting as</span>
              <select id="adm-role-select" value={role} onChange={(e) => {
                const nextRole = e.target.value as AdminRole;
                void apiStaffLogout();
                setRole(nextRole);
                setStaffSecret("");
                setStaffAuthSecret("");
                setStaffAuthenticated(false);
                setBankingUsers([]);
                setLedgerUserId("");
                setStaffLedger(null);
                setToast(`Select the ${ROLE_LABELS[nextRole]} staff key to authenticate.`);
              }}>
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </label>
            <label className="adm-role-control" htmlFor="adm-staff-key">
              <span>Staff key {staffAuthenticated ? "✓" : ""}</span>
              <input id="adm-staff-key" type="password" value={staffSecret} onChange={(e) => setStaffSecret(e.target.value)} autoComplete="current-password" placeholder="Configured server key" />
            </label>
            <button type="button" className="adm-sign-out" disabled={!staffSecret} onClick={() => setStaffAuthSecret(staffSecret)}>Verify</button>
            <Link className="adm-customer-view" to="/dashboards/checking"><Eye size={14} /> Customer view</Link>
            <button type="button" className="adm-sign-out" onClick={() => {
              void apiStaffLogout();
              setStaffAuthSecret("");
              setStaffSecret("");
              setStaffAuthenticated(false);
              setBankingUsers([]);
              setLedgerUserId("");
              setStaffLedger(null);
              window.location.hash = "#/";
            }}>Sign out</button>
          </div>
        </div>
      </header>

      <div className="adm-main">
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
          </div>
        )}

        {/* ---------------- Customers ---------------- */}
        {tab === "customers" && (
          <div className="adm-body">
            <div className="adm-search-row">
              <Search size={16} />
              <input aria-label="Search customers" placeholder="Search name, city or email" value={query} onChange={(e) => setQuery(e.target.value)} />
              <span className="adm-count">{customers.length} of {CUSTOMERS.length}</span>
            </div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Customer</th><th>City</th><th>KYC</th><th>Risk</th>
                    <th>Accounts</th><th>Deposits</th><th>Status</th><th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => {
                    const status = customerStatus[c.id];
                    const open = expandedCustomer === c.id;
                    return (
                      <CustomerRow
                        key={c.id} c={c} status={status} open={open}
                        onToggle={() => setExpandedCustomer(open ? null : c.id)}
                        onToggleStatus={() => toggleCustomerStatus(c.id)}
                        canRestrict={can("Restrict or reinstate customer access")}
                        deny={() => deny("Restrict or reinstate customer access")}
                        canSetPin={can("Set customer PIN")}
                        denyPin={() => deny("Set customer PIN")}
                        bankingUser={bankingUsers.find((u) => u.email.toLowerCase() === c.email.toLowerCase())}
                        onSetPin={(userId, pin) => assignCustomerPin(userId, pin, c.name)}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!customers.length && <div className="adm-empty"><Users size={28} /><h2>No matches</h2><p>Try a different name, city or email.</p></div>}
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
                disabled={!staffAuthenticated || role !== "super_admin" || bankingUsers.length === 0}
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
            {role !== "super_admin" || !staffAuthenticated ? (
              <div className="adm-callout adm-callout-warn" role="status">
                <Lock size={16} />
                <div><strong>Super Admin access required</strong><p>Authenticate with the configured Super Admin key to inspect persisted demo ledgers.</p></div>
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
        {tab === "limits" && (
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

        {/* ---------------- Audit log ---------------- */}
        {tab === "audit" && (
          <div className="adm-body">
            <div className="adm-audit-head">
              <p className="adm-note">
                Every staff action taken in this session is recorded below. Export for board or
                examiner review.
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
                      <td>{ROLE_LABELS[a.role]}</td>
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

function bankingUserIdFor(c: Customer, bankingUser?: StaffBankingUser) {
  if (bankingUser?.userId) return bankingUser.userId;
  if (c.email.toLowerCase() === "michael.anderson@example.com") return "michael.anderson";
  return c.email.split("@")[0] || c.id;
}

function CustomerRow({
  c, status, open, onToggle, onToggleStatus, canRestrict, deny,
  canSetPin, denyPin, bankingUser, onSetPin,
}: {
  c: Customer; status: Customer["status"]; open: boolean;
  onToggle: () => void; onToggleStatus: () => void; canRestrict: boolean; deny: () => void;
  canSetPin: boolean; denyPin: () => void; bankingUser?: StaffBankingUser;
  onSetPin: (userId: string, pin: string) => Promise<void>;
}) {
  const acctIds = CUSTOMER_ACCOUNT_IDS[c.id] ?? [];
  /** "Deposits" column counts held funds only — wealth/managed assets are
   *  shown separately so a single private-banking customer cannot dwarf the
   *  portfolio KPI. Mirrors the Overview definition. */
  const deposits = acctIds
    .map((id) => ACCOUNT_BY_ID[id])
    .filter((a) => a && a.kind === "deposit")
    .reduce((s, a) => s + a.balance, 0);
  const [pinDraft, setPinDraft] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const pinUserId = bankingUserIdFor(c, bankingUser);

  const submitPin = async () => {
    if (!canSetPin) return denyPin();
    if (!/^\d{4}$/.test(pinDraft)) return;
    setPinBusy(true);
    try {
      await onSetPin(pinUserId, pinDraft);
      setPinDraft("");
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <>
      <tr className={open ? "is-open" : ""}>
        <td>
          <button type="button" className="adm-row-toggle" aria-expanded={open} onClick={onToggle}>
            <ChevronDown size={15} className={open ? "rotate" : ""} />
            <span>
              <strong>{c.name}</strong>
              <small>{c.email}</small>
            </span>
          </button>
        </td>
        <td>{c.city}, {c.state}</td>
        <td><span className={`adm-badge ${KYC_CLASS[c.kyc]}`}>{c.kyc}</span></td>
        <td><span className={`adm-badge ${SEVERITY_CLASS[c.riskTier]}`}>{c.riskTier}</span></td>
        <td>{c.accountsCount}</td>
        <td>{money(deposits)}</td>
        <td><span className={`adm-badge ${status === "active" ? "adm-badge-ok" : status === "restricted" ? "adm-badge-high" : "adm-badge-med"}`}>{status}</span></td>
        <td>
          <button
            type="button"
            className={`adm-btn-sm ${status === "restricted" ? "" : "adm-btn-sm-danger"}`}
            aria-label={`${status === "restricted" ? "Reinstate" : "Restrict"} access for ${c.name}`}
            onClick={() => (canRestrict ? onToggleStatus() : deny())}
            disabled={!canRestrict}
          >
            {status === "restricted" ? <LockOpen size={13} /> : <Ban size={13} />}
            {status === "restricted" ? "Reinstate" : "Restrict"}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="adm-subrow">
          <td colSpan={8}>
            <div className="adm-customer-detail">
              <div className="adm-customer-facts">
                <div><dt>Customer since</dt><dd>{dateLabel(c.openSince, "full")}</dd></div>
                <div><dt>Advisor</dt><dd>{c.advisor}</dd></div>
                <div><dt>Phone</dt><dd>{c.phone}</dd></div>
                <div><dt>Last activity</dt><dd>{dateLabel(c.lastActivity, "full")}</dd></div>
              </div>
              <h4>Holdings</h4>
              <ul className="adm-holdings">
                {acctIds.map((id) => {
                  const a = ACCOUNT_BY_ID[id];
                  if (!a) return null;
                  return (
                    <li key={id}>
                      <span>
                        {a.name} x{a.number}
                        {a.kind === "wealth" && <em className="adm-wealth-tag">managed</em>}
                      </span>
                      <span>{money(a.balance)}</span>
                    </li>
                  );
                })}
              </ul>
              <form
                className="adm-pin-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitPin();
                }}
              >
                <label htmlFor={`pin-${c.id}`}>Customer PIN</label>
                <input
                  id={`pin-${c.id}`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  placeholder="4 digits"
                  aria-label={`PIN for ${c.name}`}
                  value={pinDraft}
                  disabled={!canSetPin || pinBusy}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
                <button
                  type="submit"
                  className="adm-btn-sm"
                  disabled={!canSetPin || pinBusy || !/^\d{4}$/.test(pinDraft)}
                >
                  <Lock size={13} />
                  {bankingUser?.hasPin ? "Reset PIN" : "Set PIN"}
                </button>
                <small>
                  {bankingUser?.hasPin
                    ? `PIN assigned for ${pinUserId}.`
                    : canSetPin
                      ? `Assign a 4-digit PIN for ${pinUserId}.`
                      : "Only a Super Admin can assign a customer PIN."}
                </small>
              </form>
              <Link to="/dashboards/checking" className="adm-btn adm-btn-ghost">
                <Eye size={15} /> View as customer
              </Link>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
