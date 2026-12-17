import { type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  BarChart3,
  BellRing,
  CalendarClock,
  House,
  Info,
  Banknote,
  FileText,
  Landmark,
  Link2,
  LayoutDashboard,
  MapPin,
  ScanLine,
  ShieldAlert,
  Sparkles,
  LockKeyhole,
  MessageSquarePlus,
  MoreHorizontal,
  PiggyBank,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
} from "lucide-react";
import { FdicMark } from "../SmartLink";
import {
  ACCOUNTS,
  ACCOUNT_BY_ID,
  ACCOUNT_LABELS,
  BRAVERA_ROUTING,
  DASHBOARD_TYPES,
  MOBILE_ASSETS,
  dateLabel,
  formatAccountDetails,
  money,
  type DashboardType,
  type BankCard,
  type CardSettings,
  type Account,
  type Transaction,
  type ZelleEnrollment,
} from "../../data/mobileBanking";
import {
  AccountSummary,
  BankNotice,
  ReceiptDollar,
  SectionHeading,
  TransactionSkeleton,
} from "./NativeUi";
import { PasscodeGate } from "./PasscodeGate";

const ACCOUNT_ICONS = {
  business: BriefcaseBusiness,
  checking: Wallet,
  savings: PiggyBank,
  loans: Landmark,
  mortgages: House,
  "credit-cards": CreditCard,
  "private-banking": ShieldCheck,
};

type View = "home" | "accounts" | "transactions" | "details" | "passcode" | "transfers" | "documents" | "payees" | "conversation" | "profile" | "settings" | "manage-card";
type DesktopSheet =
  | "transfer"
  | "deposit"
  | "pay"
  | "message"
  | "zelle"
  | "options"
  | "account-info"
  | "cards"
  | "statements"
  | "profile"
  | "settings"
  | "notifications"
  | "scheduled"
  | "reports"
  | "locations"
  | "overdraft"
  | "give"
  | "switchkit"
  | "taxdocs"
  | "rewards"
  | "checkimages"
  | "stop-payments"
  | "linked"
  | "idtheft";

export function DesktopDashboard({
  type,
  view,
  accountIds,
  activeAccount,
  onSelectActiveAccount,
  account,
  firstName,
  lastName,
  hideBalances,
  onToggleHideBalances,
  balance,
  txLoading,
  onRefreshTx,
  overview,
  grouped,
  history,
  renderRow,
  query,
  onQueryChange,
  searchOpen,
  hasSearchParam,
  onToggleSearch,
  activityFilter,
  onActivityFilterChange,
  onClearFilters,
  selectedTransaction,
  renderDetailsInspector,
  showFullAcct,
  onToggleFullAcct,
  onCopyText,
  cards,
  cardPrefs,
  onToggleCardLock,
  zelleEnrollment,
  notificationCount,
  scheduledCount,
  givingCount,
  linkedCount,
  stopsCount,
  rewardsPoints,
  onGo,
  onOpenAccount,
  onOpenSheet,
  onUnlockPasscode,
  onVerifyPin,
  onLockSession,
  hasPin = true,
}: {
  type: DashboardType;
  view: View;
  accountIds: string[];
  activeAccount: string;
  onSelectActiveAccount: (id: string) => void;
  account: Account;
  firstName: string;
  lastName: string;
  hideBalances: boolean;
  onToggleHideBalances: () => void;
  balance: (id: string) => number;
  txLoading: boolean;
  onRefreshTx: (ms?: number) => void;
  overview: Transaction[];
  grouped: Record<string, Transaction[]>;
  history: Transaction[];
  renderRow: (
    item: Transaction,
    inOverview?: boolean,
    index?: number,
  ) => ReactNode;
  query: string;
  onQueryChange: (val: string) => void;
  searchOpen: boolean;
  hasSearchParam: boolean;
  onToggleSearch: () => void;
  activityFilter: string;
  onActivityFilterChange: (val: string) => void;
  onClearFilters: () => void;
  selectedTransaction?: Transaction;
  renderDetailsInspector: (tx: Transaction) => ReactNode;
  showFullAcct: boolean;
  onToggleFullAcct: () => void;
  onCopyText: (value: string, label: string) => void;
  cards: BankCard[];
  cardPrefs: Record<string, CardSettings>;
  onToggleCardLock: (cardId: string, active: boolean) => void;
  zelleEnrollment: ZelleEnrollment;
  notificationCount: number;
  scheduledCount: number;
  givingCount: number;
  linkedCount: number;
  stopsCount: number;
  rewardsPoints: number;
  onGo: (next: View, extra?: Record<string, string>) => void;
  onOpenAccount: (acct: Account) => void;
  onOpenSheet: (s: DesktopSheet) => void;
  
  onUnlockPasscode: () => void;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onLockSession: () => void;
  hasPin?: boolean;
}) {
  const navigate = useNavigate();
  const focusedAcct = ACCOUNT_BY_ID[activeAccount] || account;
  const linkedCardAccountId = view === "home" ? focusedAcct.id : account.id;
  const linkedCard =
    cards.find((card) => card.accountId === linkedCardAccountId && card.active !== false) ??
    cards.find((card) => card.accountId === linkedCardAccountId);
  const linkedCardFrozen = linkedCard
    ? linkedCard.active === undefined
      ? Boolean(cardPrefs[linkedCard.id]) && !cardPrefs[linkedCard.id].on
      : !linkedCard.active
    : false;

  const inspectorTx = selectedTransaction || history[0];

  // Progress / utilization metric for right-hand snapshot card
  const snapshotBal = balance(focusedAcct.id);
  const utilizationPct =
    focusedAcct.kind === "credit" && focusedAcct.creditLimit
      ? Math.min(100, Math.round((snapshotBal / focusedAcct.creditLimit) * 100))
      : null;
  const payoffPct =
    focusedAcct.kind === "loan" && focusedAcct.originalPrincipal
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((focusedAcct.originalPrincipal - snapshotBal) /
                focusedAcct.originalPrincipal) *
                100,
            ),
          ),
        )
      : null;

  return (
    <div className="bank-web-layout">
      {/* Persistent Banno Web Left Sidebar */}
      <aside className="bank-web-sidebar" aria-label="Online banking navigation">
        <div className="bank-web-fdic">
          <FdicMark className="bank-web-fdic-logo" />
          <span>FDIC-Insured - Backed by the full faith and credit of the U.S. Government</span>
        </div>

        <div className="bank-web-brand">
          <Link to="/" title="Back to Bravera Bank homepage">
            <img src={MOBILE_ASSETS.sidebarLogo} alt="Bravera Bank" />
          </Link>
        </div>

        <div className="bank-web-sidebar-scroll">
          <nav className="bank-web-primary-nav" aria-label="Primary banking menu">
            <button
              type="button"
              className={view === "home" ? "is-active" : ""}
              onClick={() => onGo("home")}
            >
              <LayoutDashboard size={18} />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              className={view === "accounts" ? "is-active" : ""}
              onClick={() => onGo("accounts")}
            >
              <Wallet size={18} />
              <span>Accounts</span>
            </button>
            <button
              type="button"
              className={
                view === "transactions" || view === "details" ? "is-active" : ""
              }
              onClick={() =>
                onGo("transactions", { account: focusedAcct.id })
              }
            >
              <FileSpreadsheet size={18} />
              <span>Transactions</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("transfer")}>
              <Repeat2 size={18} />
              <span>Transfers</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("deposit")}>
              <Download size={18} />
              <span>Deposit checks</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("pay")}>
              <ReceiptDollar size={18} strokeWidth={1.8} />
              <span>Bill pay &amp; loans</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("zelle")}>
              <Send size={18} />
              <span>Send money with Zelle&reg;</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("message")}>
              <MessageSquarePlus size={18} />
              <span>Messages</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("cards")}>
              <CreditCard size={18} />
              <span>Card management</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("settings")}>
              <Settings size={18} />
              <span>Settings</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("statements")}>
              <FileSpreadsheet size={18} />
              <span>Documents &amp; statements</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("notifications")}>
              <BellRing size={18} />
              <span>Alerts</span>
              {notificationCount > 0 && <span className="bank-menu-count">{notificationCount}</span>}
            </button>
            <button type="button" onClick={() => onOpenSheet("scheduled")}>
              <CalendarClock size={18} />
              <span>Scheduled &amp; recurring</span>
              {scheduledCount > 0 && <span className="bank-menu-count">{scheduledCount}</span>}
            </button>
            <button type="button" onClick={() => onOpenSheet("reports")}>
              <BarChart3 size={18} />
              <span>Reports &amp; export</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("locations")}>
              <MapPin size={18} />
              <span>Branch &amp; ATM locator</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("give")}>
              <Sparkles size={18} />
              <span>Giving &amp; Savings Center</span>
              {givingCount > 0 && <span className="bank-menu-count">{givingCount}</span>}
            </button>
            <button type="button" onClick={() => onOpenSheet("switchkit")}>
              <Link2 size={18} />
              <span>Switch Kit</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("linked")}>
              <Landmark size={18} />
              <span>Linked institutions</span>
              {linkedCount > 0 && <span className="bank-menu-count">{linkedCount}</span>}
            </button>
            <button type="button" onClick={() => onOpenSheet("taxdocs")}>
              <FileText size={18} />
              <span>Tax documents</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("idtheft")}>
              <ShieldAlert size={18} />
              <span>ID Theft Smart</span>
            </button>
            <button type="button" onClick={() => onOpenSheet("stop-payments")}>
              <ScanLine size={18} />
              <span>Stop payment</span>
              {stopsCount > 0 && <span className="bank-menu-count">{stopsCount}</span>}
            </button>
            <button type="button" onClick={() => onOpenSheet("overdraft")}>
              <Banknote size={18} />
              <span>Overdraft coverage</span>
            </button>
          </nav>

          <p className="bank-web-nav-heading">Account Dashboards</p>
          <nav className="bank-web-type-nav" aria-label="Account type dashboards">
            {DASHBOARD_TYPES.map((group) => {
              const Icon = ACCOUNT_ICONS[group];
              const active = group === type;
              return (
                <Link
                  key={group}
                  to={`/dashboards/${group}`}
                  className={active ? "is-active" : ""}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={17} />
                  <span>{ACCOUNT_LABELS[group]}</span>
                  {active && <Check size={15} />}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="bank-web-sidebar-footer">
          <button
            type="button"
            className="bank-web-user-btn"
            aria-label="Open profile"
            onClick={() => onOpenSheet("profile")}
          >
            <span className="bank-web-user-avatar" aria-hidden="true">{`${firstName.slice(0, 1)}${lastName.slice(0, 1)}`.toUpperCase() || "C"}</span>
            <div>
              <strong>{[firstName.trim(), lastName.trim()].filter(Boolean).join(" ") || "Customer"}</strong>
              <span>Online banking</span>
            </div>
          </button>
          <div className="bank-web-footer-links">
            <button
              type="button"
              onClick={onLockSession}
            >
              <LockKeyhole size={14} />
              {view === "passcode" ? "Locked" : "Lock session"}
            </button>
            <Link to="/"><ArrowLeft size={14} /> Back to Bravera</Link>
            <Link to="/admin"><ShieldAlert size={14} /> Staff console</Link>
          </div>
        </div>
      </aside>

      {/* Full-Window Windows Main Area */}
      <div className="bank-web-main">
        {view === "passcode" && (
          <div className="bank-web-passcode-wrap">
            <PasscodeGate
              hasPin={hasPin}
              onVerify={onVerifyPin}
              onUnlock={onUnlockPasscode}
            />
          </div>
        )}

        {view === "home" && (
          <>
            <section className="bank-web-hero">
              <div className="bank-web-hero-inner">
                <div className="bank-web-topbar">
                  <div className="bank-web-breadcrumb">
                    <span>Online Banking</span>
                    <span>/</span>
                    <strong>{ACCOUNT_LABELS[type]}</strong>
                    {linkedCardFrozen && (
                      <span className="bank-web-frozen-badge">
                        Card frozen
                      </span>
                    )}
                  </div>
                  <div className="bank-web-topbar-actions">
                    <span className="bank-web-routing-pill">
                      Routing #{BRAVERA_ROUTING}
                    </span>
                    <button
                      type="button"
                      className="bank-web-ghost-btn"
                      onClick={onToggleHideBalances}
                    >
                      {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
                      <span>
                        {hideBalances ? "Show balances" : "Hide balances"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="bank-icon-button bank-bell"
                      aria-label={`Alerts${notificationCount ? `, ${notificationCount} unread` : ""}`}
                      onClick={() => onOpenSheet("notifications")}
                    >
                      <BellRing size={19} strokeWidth={2} />
                      {notificationCount > 0 && (
                        <span className="bank-bell-badge">{notificationCount}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="bank-icon-button"
                      aria-label="Account options"
                      onClick={() => onOpenSheet("options")}
                    >
                      <MoreHorizontal size={22} />
                    </button>
                  </div>
                </div>

                <div className="bank-web-greeting-row">
                  <h1>Hi, {firstName}</h1>
                  <span className="bank-status-label">
                    {linkedCardFrozen ? "Card frozen • " : ""}Online banking
                  </span>
                </div>

                <div className="bank-web-accounts-header">
                  <h2>Accounts</h2>
                  <div className="bank-web-accounts-header-links">
                    <button
                      type="button"
                      className="bank-view-all"
                      onClick={() => onGo("accounts")}
                    >
                      View all
                    </button>
                  </div>
                </div>

                {/* Desktop Multi-Card Accounts Grid */}
                <div
                  className="bank-web-accounts-grid"
                  aria-label="Accounts in this dashboard"
                >
                  {accountIds.map((id) => {
                    const acct = ACCOUNT_BY_ID[id];
                    const isFocused = acct.id === focusedAcct.id;
                    return (
                      <div
                        key={acct.id}
                        className={`bank-web-account-tile ${isFocused ? "is-selected" : ""}`}
                      >
                        <button
                          type="button"
                          className="bank-web-account-select"
                          aria-label={`View ${acct.name} transactions`}
                          onClick={() => onSelectActiveAccount(acct.id)}
                          onDoubleClick={() => onOpenAccount(acct)}
                        >
                          <div className="bank-web-account-top">
                            <span className="bank-account-name">
                              {acct.name}
                            </span>
                            <span className="bank-account-balance">
                              {hideBalances
                                ? "****"
                                : money(balance(acct.id))}
                            </span>
                          </div>
                          <div className="bank-web-account-sub">
                            <span className="bank-account-number">
                              x{acct.number}
                            </span>
                            <span className="bank-account-available">
                              {acct.balanceLabel}
                            </span>
                          </div>
                        </button>
                        <div className="bank-web-account-foot">
                          <span>
                            {formatAccountDetails(acct, balance(acct.id))}
                          </span>
                          <button
                            type="button"
                            className="bank-web-open-history"
                            onClick={() => onOpenAccount(acct)}
                          >
                            Activity <ArrowUpRight size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Quick Actions Row */}
                <div className="bank-web-actions-row">
                  <button
                    type="button"
                    onClick={() => onOpenSheet("transfer")}
                  >
                    <Repeat2 size={22} strokeWidth={1.8} />
                    <span>Transfer</span>
                  </button>
                  <button type="button" onClick={() => onOpenSheet("deposit")}>
                    <Download size={22} strokeWidth={1.8} />
                    <span>Deposit</span>
                  </button>
                  <button type="button" onClick={() => onOpenSheet("pay")}>
                    <ReceiptDollar size={22} strokeWidth={1.8} />
                    <span>Pay</span>
                  </button>
                  <button type="button" onClick={() => onOpenSheet("zelle")}>
                    <Send size={20} strokeWidth={1.8} />
                    <span>Zelle&reg;</span>
                  </button>
                  <button type="button" onClick={() => onOpenSheet("message")}>
                    <MessageSquarePlus size={22} strokeWidth={1.8} />
                    <span>Message</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 2-Column Windows Content Grid */}
            <div className="bank-web-workspace">
              <div className="bank-web-grid">
                <section
                  className="bank-transactions-panel bank-web-panel"
                  aria-busy={txLoading}
                >
                  <SectionHeading
                    title="Transactions"
                    extra={
                      <div className="bank-section-actions">
                        {focusedAcct.kind === "credit" && (
                          <button
                            type="button"
                            className="bank-chip"
                            aria-label="Open rewards redemption"
                            onClick={() => onOpenSheet("rewards")}
                          >
                            <Sparkles size={14} /> {rewardsPoints.toLocaleString()} pts
                          </button>
                        )}
                        <button
                          type="button"
                          className={`bank-icon-button ${txLoading ? "is-spinning" : ""}`}
                          aria-label="Refresh transactions"
                          onClick={() => onRefreshTx(520)}
                        >
                          <RefreshCw size={18} strokeWidth={2} />
                        </button>
                      </div>
                    }
                    onMore={() =>
                      onGo("transactions", {
                        account: focusedAcct.id,
                        search: "true",
                      })
                    }
                    label="Transaction options"
                  />
                  {txLoading ? (
                    <TransactionSkeleton rows={6} overview />
                  ) : (
                    <div className="bank-transaction-list">
                      {overview.map((item, i) => renderRow(item, true, i))}
                    </div>
                  )}
                  <button
                    type="button"
                    className="bank-see-more"
                    onClick={() =>
                      onGo("transactions", { account: focusedAcct.id })
                    }
                  >
                    See more
                  </button>
                </section>

                <div className="bank-web-side-stack">
                  {/* Selected Account Details Snapshot */}
                  <section
                    className="bank-web-panel"
                    aria-label="Selected account details"
                  >
                    <div className="bank-web-panel-head">
                      <div>
                        <span className="bank-web-kicker">
                          Selected Account
                        </span>
                        <h3>{focusedAcct.name}</h3>
                      </div>
                      <button
                        type="button"
                        className="bank-icon-button"
                        aria-label="Account information"
                        onClick={() => onOpenSheet("account-info")}
                      >
                        <Info size={19} />
                      </button>
                    </div>

                    <div className="bank-web-acct-pills">
                      {accountIds.map((id) => {
                        const a = ACCOUNT_BY_ID[id];
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`bank-chip ${id === focusedAcct.id ? "is-selected" : ""}`}
                            onClick={() => onSelectActiveAccount(id)}
                          >
                            {a.name}
                          </button>
                        );
                      })}
                    </div>

                    {utilizationPct !== null && focusedAcct.creditLimit && (
                      <div className="bank-web-meter">
                        <div className="bank-web-meter-labels">
                          <span>Credit used ({utilizationPct}%)</span>
                          <span>
                            {hideBalances
                              ? "Hidden"
                              : `${money(Math.max(0, focusedAcct.creditLimit - snapshotBal))} available`}
                          </span>
                        </div>
                        <div className="bank-web-meter-track">
                          <div
                            style={{ width: `${utilizationPct}%` }}
                            className="bank-web-meter-fill"
                          />
                        </div>
                      </div>
                    )}

                    {payoffPct !== null && focusedAcct.originalPrincipal && (
                      <div className="bank-web-meter">
                        <div className="bank-web-meter-labels">
                          <span>Principal paid ({payoffPct}%)</span>
                          <span>
                            Orig. {money(focusedAcct.originalPrincipal)}
                          </span>
                        </div>
                        <div className="bank-web-meter-track">
                          <div
                            style={{ width: `${payoffPct}%` }}
                            className="bank-web-meter-fill is-positive"
                          />
                        </div>
                      </div>
                    )}

                    <dl className="bank-account-information bank-web-dl">
                      <div>
                        <dt>Account number</dt>
                        <dd className="bank-inline-actions">
                          <span>
                            {showFullAcct && focusedAcct.fullNumber
                              ? focusedAcct.fullNumber
                              : `••••••${focusedAcct.number}`}
                          </span>
                          {focusedAcct.fullNumber && <>
                            <button
                              type="button"
                              className="bank-mini-btn"
                              aria-label={
                                showFullAcct
                                  ? "Hide full account number"
                                  : "Show full account number"
                              }
                              onClick={onToggleFullAcct}
                            >
                              {showFullAcct ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                            <button
                              type="button"
                              className="bank-mini-btn"
                              aria-label="Copy account number"
                              onClick={() => onCopyText(focusedAcct.fullNumber!, "Account number")}
                            >
                              <Copy size={14} />
                            </button>
                          </>}
                        </dd>
                      </div>
                      {focusedAcct.routingNumber && (
                        <div>
                          <dt>Routing number</dt>
                          <dd className="bank-inline-actions">
                            <span>{BRAVERA_ROUTING}</span>
                            <button
                              type="button"
                              className="bank-mini-btn"
                              aria-label="Copy routing number"
                              onClick={() =>
                                onCopyText(BRAVERA_ROUTING, "Routing number")
                              }
                            >
                              <Copy size={14} />
                            </button>
                          </dd>
                        </div>
                      )}
                      {(focusedAcct.apy || focusedAcct.apr) && (
                        <div>
                          <dt>{focusedAcct.apy ? "APY" : "APR"}</dt>
                          <dd>{focusedAcct.apy || focusedAcct.apr}</dd>
                        </div>
                      )}
                      {(focusedAcct.nextPayment ||
                        focusedAcct.minimumPayment) && (
                        <div>
                          <dt>
                            {focusedAcct.kind === "credit"
                              ? "Minimum due"
                              : "Next payment"}
                          </dt>
                          <dd>
                            {money(
                              focusedAcct.nextPayment ??
                                focusedAcct.minimumPayment ??
                                0,
                            )}
                            {focusedAcct.dueDate
                              ? ` • ${focusedAcct.dueDate}`
                              : ""}
                          </dd>
                        </div>
                      )}
                    </dl>

                    <div className="bank-web-snapshot-actions">
                      {(focusedAcct.kind === "credit" ||
                        focusedAcct.kind === "loan") && (
                        <button
                          type="button"
                          className="bank-primary-button"
                          onClick={() => onOpenSheet("pay")}
                        >
                          Make a payment
                        </button>
                      )}
                      <button
                        type="button"
                        className="bank-secondary-button"
                        onClick={() => onOpenSheet("statements")}
                      >
                        Statements &amp; exports
                      </button>
                    </div>
                  </section>

                  {/* Card Management + Zelle Widget */}
                  <section className="bank-web-panel">
                    {linkedCard && (
                      <div className="bank-web-widget-block">
                        <div className="bank-card-control-head">
                          <div>
                            <strong>
                              {linkedCard.label} ••{linkedCard.last4}
                            </strong>
                            <span>
                              {linkedCard.network} • Exp {linkedCard.expires}
                            </span>
                          </div>
                          <span
                            className={`bank-card-status ${linkedCardFrozen ? "is-frozen" : ""}`}
                          >
                            {linkedCardFrozen ? "Locked" : "Active"}
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={linkedCardFrozen}
                          aria-label="Lock card immediately"
                          className="bank-switch-row"
                          onClick={() => onToggleCardLock(linkedCard.id, linkedCardFrozen)}
                        >
                          <span>Lock card immediately</span>
                          <span
                            className={`bank-switch-pill ${linkedCardFrozen ? "is-on" : ""}`}
                          >
                            <span />
                          </span>
                        </button>
                        <button
                          type="button"
                          className="bank-text-button bank-mt-sm"
                          onClick={() => onOpenSheet("cards")}
                        >
                          All card controls
                        </button>
                      </div>
                    )}

                    <div className="bank-web-zelle-box">
                      <div>
                        <strong>Send money with Zelle&reg;</strong>
                        <p>
                          {zelleEnrollment.enrolled
                            ? `Enrolled as ${zelleEnrollment.email}`
                            : "Enroll your email or U.S. mobile number"}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="bank-chip"
                        onClick={() => onOpenSheet("zelle")}
                      >
                        Open Zelle&reg;
                      </button>
                    </div>
                  </section>
                </div>
              </div>
              <BankNotice />
            </div>
          </>
        )}

        {(view === "transactions" || view === "details") && (
          <>
            <header className="bank-web-subbar">
              <div className="bank-web-subbar-left">
                <button
                  type="button"
                  className="bank-back"
                  onClick={() => onGo("home")}
                >
                  <ChevronLeft size={22} />
                  <span>Back</span>
                </button>
                <h1>{view === "details" ? "Details" : "Transactions"}</h1>
              </div>

              <div className="bank-web-subbar-right">
                <select
                  aria-label="Switch account"
                  className="bank-web-acct-select"
                  value={account.id}
                  onChange={(e) => {
                    const target = ACCOUNT_BY_ID[e.target.value];
                    if (target) {
                      navigate(
                        `/dashboards/${target.type}?view=transactions&account=${target.id}`,
                      );
                    }
                  }}
                >
                  {ACCOUNTS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} x{a.number}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`bank-icon-button ${txLoading ? "is-spinning" : ""}`}
                  aria-label="Refresh transactions"
                  onClick={() => onRefreshTx(520)}
                >
                  <RefreshCw size={18} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="bank-icon-button"
                  aria-label="Search transactions"
                  onClick={onToggleSearch}
                >
                  <Search size={20} strokeWidth={1.9} />
                </button>
              </div>
            </header>

            <div className="bank-web-workspace bank-web-workspace-flat">
              <div className="bank-web-split">
                <div className="bank-web-split-list" aria-busy={txLoading}>
                  <AccountSummary
                    account={account}
                    balance={balance(account.id)}
                    detailed
                    hideBalance={hideBalances}
                    onInfo={() => onOpenSheet("account-info")}
                  />

                  {(searchOpen || hasSearchParam) && (
                    <div className="bank-search-tools">
                      <div>
                        <Search size={17} />
                        <input
                          aria-label="Search transactions"
                          placeholder="Search transactions"
                          value={query}
                          onChange={(event) =>
                            onQueryChange(event.target.value)
                          }
                          autoFocus
                        />
                        <button
                          type="button"
                          className="bank-icon-button"
                          aria-label="Clear transaction search"
                          onClick={() => onQueryChange("")}
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <label>
                        <SlidersHorizontal size={16} />
                        <select
                          aria-label="Filter transactions"
                          value={activityFilter}
                          onChange={(event) =>
                            onActivityFilterChange(event.target.value)
                          }
                        >
                          <option value="all">All transactions</option>
                          <option value="debits">Money out</option>
                          <option value="credits">Money in</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {txLoading ? (
                    <TransactionSkeleton groups={2} />
                  ) : (
                    <>
                      {Object.entries(grouped).map(
                        ([date, items], groupIdx) => (
                          <section className="bank-date-group" key={date}>
                            <h2>{dateLabel(date, "group")}</h2>
                            <div className="bank-history-list">
                              {items.map((item, i) =>
                                renderRow(item, false, groupIdx * 3 + i),
                              )}
                            </div>
                          </section>
                        ),
                      )}
                      {!history.length && (
                        <div className="bank-empty-state">
                          <Search size={30} />
                          <h2>No transactions found</h2>
                          <p>Try a different search or transaction filter.</p>
                          <button
                            type="button"
                            className="bank-text-button"
                            onClick={onClearFilters}
                          >
                            Clear filters
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <aside
                  className="bank-web-inspector"
                  aria-label="Transaction details inspector"
                >
                  {inspectorTx ? (
                    renderDetailsInspector(inspectorTx)
                  ) : (
                    <div className="bank-web-panel bank-empty-state">
                      <FileSpreadsheet size={28} />
                      <h2>Select a transaction</h2>
                      <p>
                        Choose any transaction on the left to add notes, attach
                        receipts, or inspect payment metadata.
                      </p>
                    </div>
                  )}
                </aside>
              </div>
              <BankNotice />
            </div>
          </>
        )}

        {view === "accounts" && (
          <>
            <header className="bank-web-subbar">
              <div className="bank-web-subbar-left">
                <button
                  type="button"
                  className="bank-back"
                  onClick={() => onGo("home")}
                >
                  <ChevronLeft size={22} />
                  <span>Back</span>
                </button>
                <h1>Accounts</h1>
              </div>
              <div className="bank-web-subbar-right">
                <button
                  type="button"
                  className="bank-web-ghost-btn is-dark"
                  onClick={onToggleHideBalances}
                >
                  {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
                  <span>
                    {hideBalances ? "Show balances" : "Hide balances"}
                  </span>
                </button>
              </div>
            </header>

            <div className="bank-web-workspace bank-web-workspace-flat">
              <p className="bank-accounts-intro">
                All your sample accounts across Bravera Personal, Business,
                Loans, Mortgages, Cards, and Wealth.
              </p>
              <div className="bank-web-all-accounts">
                {DASHBOARD_TYPES.map((group) => (
                  <section key={group} className="bank-web-acct-group">
                    <h2>{ACCOUNT_LABELS[group]}</h2>
                    <div className="bank-web-accounts-grid">
                      {ACCOUNTS.filter((item) => item.type === group).map(
                        (item) => (
                          <AccountSummary
                            key={item.id}
                            account={item}
                            balance={balance(item.id)}
                            hideBalance={hideBalances}
                            onOpen={() =>
                              navigate(
                                `/dashboards/${group}?view=transactions&account=${item.id}`,
                              )
                            }
                          />
                        ),
                      )}
                    </div>
                  </section>
                ))}
              </div>
              <BankNotice />
            </div>
          </>
        )}

        <footer className="bank-web-footer">
          <span>
            &copy; Bravera Bank &bull; Member FDIC &bull; Equal Housing Lender
            &bull; 1-877-483-6811
          </span>
          <span>
            Online Banking
          </span>
        </footer>
      </div>
    </div>
  );
}
