import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, BellRing, CalendarClock, CheckCircle2,
  Download, ExternalLink, FileDown, FileText, Landmark, Link2, MapPin, Pencil, Phone,
  PiggyBank, Plus, Repeat2, Repeat2 as RepeatIcon, Search, ShieldAlert, Sparkles,
  Trash2, TrendingUp, Wallet, XCircle,
} from "lucide-react";
import {
  PAYEE_CATEGORIES, POINT_CENT_VALUE, REWARD_CATALOG,
  dateLabel, money,
  nextDueDate, nextOccurrence, paymentWindowEnd, pointsToValue, rewardsPointsForSpend,
  validateIban, validatePayeeAccount, validatePayeeName,
  validateRoutingNumber, validateSwift,
  type BankNotification, type Account, type Transaction, type DepositSwitch,
  type RewardRedemption, type RewardItem,
  type Payee, type ScheduledPayment, type EstatementEnrollment,
  type WireBeneficiary, type WireTransfer,
  type SavingsGoal, type ScheduledItem, type StopPayment, type SwitchStep, type TaxDoc,
} from "../../data/mobileBanking";
import { CITIES } from "../../data/site";
import { Link } from "react-router-dom";
import { BankNotice } from "./NativeUi";

/* ================================================================== */
/*  1. Overdraft & NSF + Reg E opt-in                                  */
/* ================================================================== */

export function OverdraftPanel({ accounts, balance }: {
  consent: { optedIn: boolean; acknowledgedAt?: string };
  onChange: (c: { optedIn: boolean; acknowledgedAt?: string }) => void;
  accounts: Account[];
  balance: (id: string) => number;
  onNotify: (m: string) => void;
}) {
  const overdrawn = accounts.filter((account) => account.kind === "deposit" && balance(account.id) < 0);
  return (
    <div className="bank-odp">
      <div className="bank-callout bank-callout-warn">
        <ShieldAlert size={17} />
        <div><strong>Overdraft options are unavailable</strong><p>Current overdraft terms and elections are not connected to the banking provider. This screen cannot change your overdraft coverage; contact the bank for current terms.</p></div>
      </div>
      {overdrawn.length > 0 && <div className="bank-callout bank-callout-danger"><Banknote size={17} /><div><strong>Account balance below zero</strong>{overdrawn.map((account) => <p key={account.id}>{account.name} x{account.number}: {money(balance(account.id))}</p>)}</div></div>}
    </div>
  );
}

/* ================================================================== */
/*  2. Round-ups + Giving Center (Savings Center)                      */
/* ================================================================== */

export function GivingSavingsSheet({
  goals,
  sourceAccounts,
  onCreateGoal,
  onDeleteGoal,
  onNotify,
}: {
  goals: SavingsGoal[];
  sourceAccounts: Account[];
  onCreateGoal: (g: Omit<SavingsGoal, "id" | "balance">) => void;
  onDeleteGoal: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const [tab, setTab] = useState<"savings" | "giving" | "roundups">("savings");
  const [newGoal, setNewGoal] = useState({ name: "", target: "", accountId: sourceAccounts[0]?.id ?? "", roundUp: false, split: 0 });
  const [error, setError] = useState("");



  const createGoal = (e: FormEvent) => {
    e.preventDefault();
    const target = Number(newGoal.target);
    if (!newGoal.name.trim()) return setError("Give your goal a name.");
    if (!(target > 0)) return setError("Target must be greater than $0.00.");
    setError("");
    onCreateGoal({
      name: newGoal.name.trim().slice(0, 30),
      accountId: newGoal.accountId,
      target,
      roundUpEnabled: newGoal.roundUp,
      roundUpSplitPct: newGoal.split,
    });
    onNotify(`Goal "${newGoal.name.trim()}" created.`);
    setNewGoal({ ...newGoal, name: "", target: "" });
  };

  return (
    <div className="bank-give">
      <div className="bank-zelle-tabs" role="tablist" aria-label="Giving and Savings Center">
        {([["savings", "Savings Center"], ["giving", "Giving Center"], ["roundups", "Round-ups"]] as const).map(
          ([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} className={`bank-zelle-tab ${tab === v ? "is-active" : ""}`} onClick={() => setTab(v)}>
              {label}
            </button>
          ),
        )}
      </div>

      {tab === "savings" && (
        <>
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((g.balance / g.target) * 100));
            return (
              <div className="bank-goal" key={g.id}>
                <div className="bank-goal-head">
                  <div>
                    <strong>{g.name}</strong>
                    <small>{sourceAccounts.find((account) => account.id === g.accountId)?.name || "Account unavailable"}</small>
                  </div>

                </div>
                <div className="bank-report-row">
                  <div className="bank-report-row-top">
                    <span>
                      {money(g.balance)} of {money(g.target)}
                      <small>{pct}%</small>
                    </span>
                    <span>
                      {g.roundUpEnabled ? `Round-up ${g.roundUpSplitPct}%` : "Round-up off"}
                    </span>
                  </div>
                  <div className="bank-web-meter-track">
                    <div className="bank-web-meter-fill" style={{ width: `${Math.max(3, pct)}%` }} />
                  </div>
                </div>
                <p className="bank-field-help">Tracker only; no money has been moved or saved by the app.</p>
                <button type="button" className="bank-zelle-cancel-btn" onClick={() => onDeleteGoal(g.id)}>Delete tracker</button>
              </div>
            );
          })}
          <form className="bank-control-group" onSubmit={createGoal}>
            <h3><PiggyBank size={16} /> New savings goal</h3>
            <label htmlFor="goal-name">Goal name</label>
            <input id="goal-name" value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} placeholder="Emergency fund" maxLength={30} />
            <label htmlFor="goal-target">Target amount</label>
            <div className="bank-amount-field"><span>$</span><input id="goal-target" type="number" inputMode="decimal" step="0.01" value={newGoal.target} onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })} /></div>
            <label htmlFor="goal-acct">Savings account</label>
            <select id="goal-acct" value={newGoal.accountId} onChange={(e) => setNewGoal({ ...newGoal, accountId: e.target.value })}>
              {sourceAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} x{a.number}</option>
              ))}
            </select>
            <p className="bank-field-help">This is a savings goal tracker only. Automatic transfers and round-ups are not connected.</p>
            {error && <p className="bank-form-error" role="alert">{error}</p>}
            <button type="submit" className="bank-primary-button"><Plus size={16} /> Create goal</button>
          </form>
        </>
      )}

      {tab === "giving" && (
        <div className="bank-empty-state">
          <Landmark size={28} />
          <h2>Giving partner not connected</h2>
          <p>Giving is unavailable until a verified giving provider is connected. No donation or tax receipt will be generated here.</p>
        </div>
      )}

      {tab === "roundups" && (
        <div className="bank-callout bank-callout-info">
          <Sparkles size={17} />
          <div><strong>Round-ups are not connected</strong><p>This prototype does not transfer savings or make donations. A verified provider integration is needed to enable these features.</p></div>
        </div>
      )}
      <BankNotice>Savings goals are trackers only and do not move money.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  3. Switch Kit — Deposit Switch + Bill Switch                       */
/* ================================================================== */

export type BillSwitchItem = {
  id: string;
  biller: string;
  oldAccountLast4: string;
  amount: number;
  frequency: "Monthly" | "Weekly" | "Quarterly";
  nextDue: string;
  status: "pending" | "switched";
  switchedAt?: string;
};

export function SwitchKitSheet({
  deposit,
  accounts,
  onSaveDeposit,
  onNotify,
}: {
  deposit: DepositSwitch | null;
  bills: BillSwitchItem[];
  accounts: Account[];
  onSaveDeposit: (d: Omit<DepositSwitch, "status" | "submittedAt">) => void;
  onAddBill: (b: BillSwitchItem) => void;
  onSwitchBill: (id: string) => void;
  onRemoveBill: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const [step, setStep] = useState<SwitchStep>("payroll");
  const [form, setForm] = useState({
    employer: deposit?.employer ?? "",
    accountNumber: deposit?.accountNumber ?? accounts.find((account) => account.kind === "deposit")?.fullNumber ?? "",
    accountType: deposit?.accountType ?? "Checking",
    allocationPct: deposit?.allocationPct ?? 100,
    payrollPortal: deposit?.payrollPortal ?? "ADP Workforce Now",
  });
  const [error, setError] = useState("");
  const selectedAccount = accounts.find((account) => account.fullNumber === form.accountNumber);

  const submitDeposit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.employer.trim()) return setError("Enter your employer or payroll provider.");
    if (!selectedAccount?.routingNumber) return setError("Account routing details are unavailable.");
    setError("");
    onSaveDeposit({
      employer: form.employer.trim(),
      routingNumber: selectedAccount.routingNumber,
      accountNumber: selectedAccount.fullNumber,
      accountType: selectedAccount.type === "savings" ? "Savings" : "Checking",
      allocationPct: form.allocationPct,
      remainingPayPct: 100 - form.allocationPct,
      payrollPortal: form.payrollPortal,
    });
    onNotify("Switch details saved locally as a draft. No payroll change was sent.");
  };

  return (
    <div className="bank-switch">
      <div className="bank-zelle-tabs" role="tablist" aria-label="Switch Kit steps">
        {([["payroll", "Deposit Switch"], ["bills", "Bill Switch"], ["transfers", "Recurring"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={step === v} className={`bank-zelle-tab ${step === v ? "is-active" : ""}`} onClick={() => setStep(v)}>
            {label}
          </button>
        ))}
      </div>

      {step === "payroll" && (
        <>
          <p className="bank-form-intro">
            Save a personal reminder only. No payroll connection or direct-deposit change is available here; update your employer's payroll system directly.
          </p>
          <dl className="bank-account-information">
            <div><dt>Routing number</dt><dd>{selectedAccount?.routingNumber || "Unavailable"}</dd></div>
            <div><dt>Bank name</dt><dd>Bravera Bank</dd></div>
            <div><dt>Account</dt><dd>{selectedAccount?.name || "Select an account below"}</dd></div>
          </dl>
          <form className="bank-control-group" onSubmit={submitDeposit}>
            <h3><Wallet size={16} /> Deposit Switch details</h3>
            <label htmlFor="sw-employer">Employer / payroll provider</label>
            <input id="sw-employer" value={form.employer} onChange={(e) => setForm({ ...form, employer: e.target.value })} placeholder="Prairie Mechanical LLC" />
            <label htmlFor="sw-portal">Payroll platform</label>
            <select id="sw-portal" value={form.payrollPortal} onChange={(e) => setForm({ ...form, payrollPortal: e.target.value })}>
              {["ADP Workforce Now", "Gusto", "Paychex Flex", "QuickBooks Payroll", "Workday", "Other"].map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <label htmlFor="sw-acct">Bravera account</label>
            <select id="sw-acct" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} required>
              {accounts.filter((account) => account.kind === "deposit").map((account) => <option key={account.id} value={account.fullNumber}>{account.name} x{account.number}</option>)}
            </select>
            <label htmlFor="sw-split" className="bank-mt-sm">
              {form.allocationPct}% of each paycheck to Bravera • {100 - form.allocationPct}% stays at your old bank
            </label>
            <input id="sw-split" type="range" min="0" max="100" step="10" value={form.allocationPct} onChange={(e) => setForm({ ...form, allocationPct: Number(e.target.value) })} />
            {error && <p className="bank-form-error" role="alert">{error}</p>}
            <button type="submit" className="bank-primary-button"><Link2 size={16} /> Save draft</button>
          </form>
          {deposit && (
            <div className="bank-callout bank-callout-ok">
              <CheckCircle2 size={17} />
              <div>
                <strong>Switch details saved as a draft</strong>
                <p>No payroll changes were sent. Log in to {deposit.payrollPortal} and update your direct deposit manually.</p>
              </div>
            </div>
          )}
        </>
      )}

      {step === "bills" && (
        <div className="bank-callout bank-callout-warn"><Link2 size={17} /><div><strong>Bill switching is not connected</strong><p>No bill-payment instructions can be sent or verified here. Update each biller directly until a bill-switch provider is integrated.</p></div></div>
      )}

      {step === "transfers" && (
        <div className="bank-callout bank-callout-ok">
          <Repeat2 size={17} />
          <div>
            <strong>Recurring transfers are not connected</strong>
            <p>Recurring money movement requires a verified banking provider integration. No transfer will be scheduled from this screen.</p>
          </div>
        </div>
      )}
      <BankNotice>Switch Kit prepares payroll and bill updates for your new account.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  4. Tax documents — 1098 / 1099 enrollment + download               */
/* ================================================================== */

export function TaxDocumentsSheet(_props: {
  docs: TaxDoc[];
  holder: string;
  accounts: Account[];
  onToggle: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  return <div className="bank-tax"><div className="bank-callout bank-callout-warn"><FileText size={17} /><div><strong>Tax documents unavailable</strong><p>Official tax forms and electronic delivery settings must come from the banking provider. No sample tax document is generated here.</p></div></div></div>;
}

/* ================================================================== */
/*  5. Rewards (Scorecard) — redeem points                             */
/* ================================================================== */

export function RewardsSheet({
  cardName,
  points,
  redemptions,
  cardSpend,
  onRedeem,
  onNotify,
}: {
  cardId: string;
  cardName: string;
  points: number;
  redemptions: RewardRedemption[];
  cardSpend: number;
  onRedeem: (item: RewardItem) => void;
  onNotify: (m: string) => void;
}) {
  const [cat, setCat] = useState<"all" | "cash" | "giftcard" | "travel" | "charity">("all");
  const earned = rewardsPointsForSpend(cardSpend);
  const list = REWARD_CATALOG.filter((r) => cat === "all" || r.category === cat);

  if (REWARD_CATALOG.length === 0) return <div className="bank-empty-state"><Sparkles size={28} /><h2>Rewards are not connected</h2><p>A verified rewards provider is required before points or redemptions can be shown.</p></div>;

  const redeem = (item: RewardItem) => {
    if (points < item.points) {
      onNotify(`Not enough points. ${item.name} needs ${item.points.toLocaleString()} points.`);
      return;
    }
    onRedeem(item);
    onNotify(`Redeemed ${item.name}. ${item.category === "cash" ? "Posts to your account in up to 3 business days." : item.category === "charity" ? "Your donation is on its way." : "Your reward is processing."}`);
  };

  return (
    <div className="bank-rewards">
      <div className="bank-rewards-hero">
        <div>
          <span className="bank-web-kicker">{cardName} rewards balance</span>
          <strong>{points.toLocaleString()} points</strong>
          <small>
            ≈ {money(pointsToValue(points))} • 1 point = ${POINT_CENT_VALUE / 100}
          </small>
        </div>
        <Sparkles size={30} className="bank-rewards-spark" />
      </div>
      <p className="bank-form-intro">
        Earned {earned.toLocaleString()} points on {money(cardSpend)} of purchases. Redeem for cash
        back into Bravera accounts, gift cards, travel and more. Cash back into Bravera deposit
        accounts can take up to 3 business days to post; statement credits post the day following
        the statement cycle.
      </p>

      <div className="bank-segment bank-seg-wrap" role="radiogroup" aria-label="Reward category">
        {([["all", "All"], ["cash", "Cash back"], ["giftcard", "Gift cards"], ["travel", "Travel"], ["charity", "Charity"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={cat === v} className={cat === v ? "is-active" : ""} onClick={() => setCat(v)}>
            {label}
          </button>
        ))}
      </div>

      {list.map((r) => (
        <div className="bank-reward-row" key={r.id}>
          <div className="bank-reward-info">
            <strong>{r.name}</strong>
            <small>
              {r.points.toLocaleString()} points • worth {money(pointsToValue(r.points))}
            </small>
          </div>
          <button type="button" className={`bank-chip ${points >= r.points ? "" : "bank-chip-disabled"}`} onClick={() => redeem(r)}>
            {points >= r.points ? "Redeem" : `Need ${(r.points - points).toLocaleString()}`}
          </button>
        </div>
      ))}

      {redemptions.length > 0 && (
        <div className="bank-give-history">
          <h3>Redemption history</h3>
          {redemptions.map((r) => (
            <div className="bank-zelle-item" key={r.id}>
              <div className="bank-zelle-item-top">
                <span className="bank-zelle-item-name">
                  {r.category === "charity" ? <Landmark size={15} /> : <Sparkles size={15} />}
                  {r.itemName}
                </span>
                <strong>{money(r.value)}</strong>
              </div>
              <p className="bank-zelle-item-meta">
                {r.points.toLocaleString()} points • posts in {r.postingDays} business day
                {r.postingDays === 1 ? "" : "s"}
              </p>
            </div>
          ))}
        </div>
      )}
      <BankNotice>Redeem rewards points toward the options below.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  6. Check images + stop payments                                    */
/* ================================================================== */

export function CheckImagesSheet(_: { transaction: Transaction; onNotify: (m: string) => void }) {
  return <div className="bank-checkimg"><div className="bank-callout bank-callout-warn"><FileText size={17} /><div><strong>Check images are unavailable</strong><p>Official check images must be provided by the banking system. No illustrative or generated check image is shown.</p></div></div></div>;
}

export function StopPaymentsSheet(props: {
  stops: StopPayment[]; accounts: Account[]; balance: (id: string) => number;
  onCreate: (s: Omit<StopPayment, "id" | "date" | "fee" | "expires">) => void;
  onCancel: (id: string) => void; onNotify: (m: string) => void;
}) {
  return <div className="bank-stop"><div className="bank-callout bank-callout-warn"><ShieldAlert size={17} /><div><strong>Stop-payment service unavailable</strong><p>No stop-payment order was placed. This action and its applicable fees must be confirmed through a connected banking provider. Contact the bank to place or cancel an order.</p>{props.stops.length > 0 && <p>Previously saved local entries are not verified as active bank orders.</p>}</div></div></div>;
}

/* ================================================================== */
/*  7. Multi-institution aggregation + net worth                       */
/* ================================================================== */

export function LinkedAccountsSheet() {
  return <div className="bank-aggregate"><div className="bank-empty-state"><Landmark size={28} /><h2>External account linking is unavailable</h2><p>No external account verification or transfer provider is connected. Linking and transfers are disabled.</p></div></div>;
}

/* ================================================================== */
/*  8. ID Theft Smart (Kroll) — real tiers                             */
/* ================================================================== */

export function IdTheftSmartSheet({}: {
  enrolledTier: string | null;
  onChange: (tier: string | null) => void;
  onNotify: (m: string) => void;
}) {
  return <div className="bank-idsmart"><div className="bank-callout bank-callout-warn"><ShieldAlert size={17} /><div><strong>Identity-protection enrollment is unavailable</strong><p>Provider coverage, plan details, and pricing are not connected. No enrollment or cancellation can be completed here; contact the bank for current availability and terms.</p></div></div><a href="tel:877-483-6811" className="bank-text-button bank-mt-sm">Questions? Call 877-483-6811</a></div>;
}

/* ================================================================== */
/*  Notification center                                                */
/* ================================================================== */

export function NotificationCenter({
  notifications,
  onDismiss,
  onDismissAll,
  onOpenSheets,
}: {
  notifications: BankNotification[];
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
  onOpenSheets: (s: "scheduled" | "reports" | "locations") => void;
}) {
  const [filter, setFilter] = useState<"all" | "security" | "money">("all");
  const shown = notifications.filter((n) =>
    filter === "all" ? true : filter === "security" ? n.kind === "security" : n.kind !== "security",
  );

  return (
    <div className="bank-notif">
      <div className="bank-segment" role="radiogroup" aria-label="Notification filter">
        {([["all", "All"], ["money", "Money"], ["security", "Security"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={filter === v} className={filter === v ? "is-active" : ""} onClick={() => setFilter(v)}>
            {label}
          </button>
        ))}
      </div>
      {notifications.length > 0 && (
        <button type="button" className="bank-text-button bank-notif-clear" onClick={onDismissAll}>
          Mark all as read
        </button>
      )}
      {!shown.length && (
        <div className="bank-empty-state">
          <BellRing size={30} />
          <h2>No alerts</h2>
          <p>You're all caught up. Alerts appear here for large purchases, low balances, upcoming payments and card activity.</p>
        </div>
      )}
      {shown.map((n) => (
        <article className={`bank-notif-item is-${n.kind}`} key={n.id}>
          <span className="bank-notif-icon">
            {n.kind === "security" ? <ShieldAlert size={17} />
              : n.kind === "payment" ? <CalendarClock size={17} />
              : n.kind === "purchase" ? <ArrowUpRight size={17} />
              : n.kind === "deposit" ? <ArrowDownLeft size={17} />
              : n.kind === "transfer" ? <RepeatIcon size={17} />
              : <TrendingUp size={17} />}
          </span>
          <div className="bank-notif-body">
            <strong>{n.title}</strong>
            <p>{n.body}</p>
            <small>{dateLabel(n.date, "full")}</small>
          </div>
          <button type="button" className="bank-icon-button" aria-label={`Dismiss ${n.title}`} onClick={() => onDismiss(n.id)}>
            <Trash2 size={15} />
          </button>
        </article>
      ))}
      <div className="bank-notif-links">
        <button type="button" onClick={() => onOpenSheets("scheduled")}><CalendarClock size={17} /> Scheduled &amp; recurring</button>
        <button type="button" onClick={() => onOpenSheets("reports")}><FileDown size={17} /> Reports &amp; export</button>
        <button type="button" onClick={() => onOpenSheets("locations")}><MapPin size={17} /> Branch &amp; ATM locator</button>
      </div>
      <BankNotice>Alerts are generated from your account activity.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  Scheduled & recurring                                              */
/* ================================================================== */

export function ScheduledSheet({
  items, accounts, balance, onCancel, onRunNow, onOpenTransfer,
}: {
  items: ScheduledItem[];
  accounts: Account[];
  balance: (id: string) => number;
  onCancel: (id: string) => void;
  onRunNow: (item: ScheduledItem) => void;
  onOpenTransfer: () => void;
}) {
  const upcoming = [...items].sort((a, b) => nextOccurrence(a.frequency, a.startDate).localeCompare(nextOccurrence(b.frequency, b.startDate)));
  return (
    <div className="bank-scheduled">
      <p className="bank-form-intro">Recurring transfers and payments are saved as scheduled instructions. Run an occurrence now or cancel the series; automatic date-based execution is not connected.</p>
      {!upcoming.length && (
        <div className="bank-empty-state">
          <CalendarClock size={30} />
          <h2>Nothing scheduled</h2>
          <p>Create a transfer or payment and choose a recurring frequency to see it here.</p>
          <button type="button" className="bank-secondary-button" onClick={onOpenTransfer}><Repeat2 size={15} /> Set up a transfer</button>
        </div>
      )}
      {upcoming.map((s) => {
        const src = accounts.find((account) => account.id === s.sourceId);
        const dest = s.destinationId ? accounts.find((account) => account.id === s.destinationId) : undefined;
        const next = nextOccurrence(s.frequency, s.startDate);
        return (
          <article className="bank-sched-item" key={s.id}>
            <div className="bank-sched-top">
              <strong>{money(s.amount)} <span>{s.kind === "transfer" && dest ? `to ${dest.name} x${dest.number}` : `to ${s.payee}`}</span></strong>
              <span className="bank-pending-pill">{s.frequency}</span>
            </div>
            <p className="bank-sched-meta">From {src?.name} x{src?.number} • Next: {dateLabel(next, "full")}</p>
            <p className="bank-sched-available">{money(balance(s.sourceId))} available in {src?.name}</p>
            {s.memo && <p className="bank-sched-memo">Memo: {s.memo}</p>}
            <div className="bank-chip-row">
              <button type="button" className="bank-chip" onClick={() => onRunNow(s)}><Repeat2 size={13} /> Run now</button>
              <button type="button" className="bank-zelle-cancel-btn" onClick={() => onCancel(s.id)}><Trash2 size={13} /> Cancel series</button>
            </div>
            <small className="bank-ref-code">Ref #{s.reference}</small>
          </article>
        );
      })}
      <BankNotice />
    </div>
  );
}

/* ================================================================== */
/*  Reports — category spending + CSV export                           */
/* ================================================================== */

type Period = "month" | "30d" | "year" | "all";
const PERIODS: { value: Period; label: string; days: number }[] = [
  { value: "month", label: "This month", days: 30 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "year", label: "This year", days: 365 },
  { value: "all", label: "All", days: 3650 },
];
function csvEscape(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function ReportsSheet({
  account, accounts, transactions, onNotify,
}: {
  account: Account;
  accounts: Account[];
  transactions: Transaction[];
  onNotify: (m: string) => void;
}) {
  const [scope, setScope] = useState<"account" | "all">("account");
  const [period, setPeriod] = useState<Period>("30d");
  const scoped = useMemo(() => {
    const cfg = PERIODS.find((p) => p.value === period)!;
    const since = new Date();
    since.setDate(since.getDate() - cfg.days);
    const sinceIso = since.toISOString().slice(0, 10);
    const pool = scope === "account" ? transactions.filter((t) => t.accountId === account.id) : transactions.filter((t) => accounts.some((a) => a.id === t.accountId));
    return period === "all" ? pool : pool.filter((t) => t.date >= sinceIso);
  }, [scope, period, transactions, account.id, accounts]);

  const spent = scoped.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  const earned = scoped.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const categories = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    for (const t of scoped) {
      if (t.amount >= 0) continue;
      const key = t.category || "Other";
      const cur = map.get(key) || { value: 0, count: 0 };
      map.set(key, { value: cur.value + Math.abs(t.amount), count: cur.count + 1 });
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value).slice(0, 7);
  }, [scoped]);
  const maxCat = Math.max(1, ...categories.map((c) => c.value));
  const periodCfg = PERIODS.find((p) => p.value === period)!;

  const downloadCsv = () => {
    const rows = [
      ["Date", "Description", "Category", "Method", "Status", "Reference", "Amount"],
      ...scoped.map((t) => [t.date, t.name, t.category || "", t.method || "", t.status || "Posted", t.reference || "", t.amount.toFixed(2)]),
    ];
    const csv = rows.map((r) => r.map((c) => csvEscape(String(c))).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bravera-${scope === "account" ? account.id : "all"}-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("CSV report downloaded for your finance software.");
  };

  return (
    <div className="bank-reports">
      <div className="bank-segment" role="radiogroup" aria-label="Report scope">
        {([["account", account.name], ["all", "All accounts"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={scope === v} className={scope === v ? "is-active" : ""} onClick={() => setScope(v)}>{label}</button>
        ))}
      </div>
      <div className="bank-segment bank-seg-wrap" role="radiogroup" aria-label="Report period">
        {PERIODS.map((p) => (
          <button key={p.value} type="button" role="radio" aria-checked={period === p.value} className={period === p.value ? "is-active" : ""} onClick={() => setPeriod(p.value)}>{p.label}</button>
        ))}
      </div>
      <dl className="bank-account-information bank-reports-summary">
        <div><dt>Money in</dt><dd className="bank-credit">+{money(earned)}</dd></div>
        <div><dt>Money out</dt><dd>&minus;{money(spent)}</dd></div>
        <div><dt>Net change</dt><dd className={earned - spent >= 0 ? "bank-credit" : ""}>{earned - spent >= 0 ? "+" : "\u2212"}{money(Math.abs(earned - spent))}</dd></div>
        <div><dt>Transactions</dt><dd>{scoped.length}</dd></div>
      </dl>
      <h3 className="bank-reports-heading">Spending by category</h3>
      {!categories.length && <p className="bank-no-similar">No spending in this period.</p>}
      {categories.map((c) => (
        <div className="bank-report-row" key={c.name}>
          <div className="bank-report-row-top">
            <span>{c.name}<small>{Math.round((c.value / Math.max(1, spent)) * 100)}% • {c.count}</small></span>
            <span>{money(c.value)}</span>
          </div>
          <div className="bank-web-meter-track"><div className="bank-web-meter-fill" style={{ width: `${Math.max(4, (c.value / maxCat) * 100)}%` }} /></div>
        </div>
      ))}
      <button type="button" className="bank-primary-button" onClick={downloadCsv}><Download size={16} /> Export {periodCfg.label.toLowerCase()} as CSV</button>
      <BankNotice>Report reflects transactions for the selected period.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  Branch & ATM locator                                               */
/* ================================================================== */

export function LocationsSheet() {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const grouped = useMemo(() => {
    const states: Array<["ND" | "MT" | "MN", string]> = [["ND", "North Dakota"], ["MT", "Montana"], ["MN", "Minnesota"]];
    return states
      .map(([code, label]) => ({ code, label, cities: CITIES.filter((c) => c.state === code && (!query || c.name.toLowerCase().includes(query))) }))
      .filter((g) => g.cities.length > 0);
  }, [query]);
  const total = CITIES.filter((c) => !query || c.name.toLowerCase().includes(query)).length;

  return (
    <div className="bank-locator">
      <div className="bank-search-tools bank-locator-search">
        <div>
          <Search size={17} />
          <input aria-label="Search branches and ATMs" placeholder="Search city or branch" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && (
            <button type="button" className="bank-icon-button" aria-label="Clear branch search" onClick={() => setQ("")}>
              <ExternalLink size={16} />
            </button>
          )}
        </div>
        <span className="bank-locator-count">{total} location{total === 1 ? "" : "s"}</span>
      </div>
      {grouped.map((g) => (
        <section className="bank-locator-group" key={g.code}>
          <h3>{g.label}</h3>
          <ul>
            {g.cities.map((c) => (
              <li key={c.slug}>
                <Link to={`/${c.slug}`} className="bank-locator-item">
                  <MapPin size={16} />
                  <span><strong>Bravera {c.name}</strong><small>Branch • Drive-thru • 24/7 ATM</small></span>
                  <ArrowUpRight size={15} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!total && (
        <div className="bank-empty-state">
          <MapPin size={30} />
          <h2>No matches</h2>
          <p>Try a different city name.</p>
        </div>
      )}
      <div className="bank-locator-help">
        <a href="tel:877-483-6811" className="bank-primary-button"><Phone size={15} /> Call 877-483-6811</a>
        <BankNotice>Hours may vary by branch.</BankNotice>
      </div>
    </div>
  );
}

/* ================================================================== */
/*  Bill pay directory, eStatements vault, wire transfers              */
/* ================================================================== */

function PayeeForm({
  initial, onSubmit, onCancel,
}: {
  initial?: Payee;
  onSubmit: (p: Omit<Payee, "id" | "createdAt">) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? "",
    nickname: initial?.nickname ?? "",
    category: initial?.category ?? "Utilities",
    deliveryMethod: initial?.deliveryMethod ?? "electronic",
    accountNumber: initial?.accountNumber ?? "",
    mailingAddress: initial?.mailingAddress ?? "",
  });
  const [errors, setErrors] = useState<{ name?: string; accountNumber?: string }>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = {
      name: validatePayeeName(f.name),
      accountNumber: validatePayeeAccount(f.accountNumber),
    };
    if (errs.name || errs.accountNumber) return setErrors(errs);
    setErrors({});
    onSubmit({
      name: f.name.trim().toUpperCase(),
      nickname: f.nickname.trim() || undefined,
      category: f.category,
      deliveryMethod: f.deliveryMethod,
      accountNumber: f.accountNumber.trim(),
      mailingAddress: f.deliveryMethod === "check" && f.mailingAddress.trim() ? f.mailingAddress.trim() : undefined,
      paymentLeadDays: f.deliveryMethod === "electronic" ? 2 : 7,
    });
  };

  return (
    <form className="bank-action-form" onSubmit={submit}>
      <div className="bank-action-intro">
        <span><Banknote size={22} strokeWidth={1.6} /></span>
        <p>Add the payee exactly as it appears on your bill, with the account number from your statement.</p>
      </div>

      <label htmlFor="py-name">Payee name</label>
      <input id="py-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="YOUR TOWN UTILITIES" maxLength={40} />
      {errors.name && <p className="bank-form-error" role="alert">{errors.name}</p>}

      <label htmlFor="py-nick">Nickname (optional)</label>
      <input id="py-nick" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="Electric & water" maxLength={24} />

      <label htmlFor="py-cat">Category</label>
      <select id="py-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
        {PAYEE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>

      <label htmlFor="py-method">How the payment is delivered</label>
      <select id="py-method" value={f.deliveryMethod} onChange={(e) => setF({ ...f, deliveryMethod: e.target.value as Payee["deliveryMethod"] })}>
        <option value="electronic">Electronic (ACH) — 2 business days</option>
        <option value="check">Laser check by mail — allow 7 days</option>
      </select>

      <label htmlFor="py-acct">Your account number with this payee</label>
      <input id="py-acct" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value })} placeholder="8891002341" />
      {errors.accountNumber && <p className="bank-form-error" role="alert">{errors.accountNumber}</p>}

      {f.deliveryMethod === "check" && (
        <>
          <label htmlFor="py-addr">Payee mailing address</label>
          <input id="py-addr" value={f.mailingAddress} onChange={(e) => setF({ ...f, mailingAddress: e.target.value })} placeholder="PO Box 1208, Bismarck, ND 58502" />
        </>
      )}

      <div className="bank-chip-row">
        <button type="submit" className="bank-primary-button">{initial ? "Save changes" : "Add payee"}</button>
        <button type="button" className="bank-secondary-button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function PayPaymentForm({
  payees, sourceAccounts, balance, initialPayeeId, onSubmit,
}: {
  payees: Payee[];
  sourceAccounts: Account[];
  balance: (id: string) => number;
  initialPayeeId?: string;
  onSubmit: (p: Omit<ScheduledPayment, "id" | "status">) => void;
}) {
  const [payeeId, setPayeeId] = useState(initialPayeeId ?? payees[0]?.id ?? "");
  const [sourceAccountId, setSourceAccountId] = useState(sourceAccounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [frequency, setFrequency] = useState<ScheduledPayment["frequency"]>("One-time");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");

  const payee = payees.find((p) => p.id === payeeId);
  const windowEnd = payee ? paymentWindowEnd(dueDate, payee.deliveryMethod) : "";
  const value = Math.round(Number(amount) * 100) / 100;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!payee) return setError("Add a payee before scheduling a payment.");
    if (!(value > 0)) return setError("Enter an amount greater than $0.00.");
    if (value > balance(sourceAccountId))
      return setError("The amount exceeds this account's available balance.");
    setError("");
    onSubmit({
      payeeId, sourceAccountId, amount: value, dueDate, frequency,
      memo: memo.trim() || undefined,
    });
    setAmount(""); setMemo("");
  };

  return (
    <form className="bank-action-form" onSubmit={submit}>
      <label htmlFor="pp-payee">Pay to</label>
      <select id="pp-payee" value={payeeId} onChange={(e) => setPayeeId(e.target.value)}>
        {payees.map((p) => (
          <option key={p.id} value={p.id}>{p.nickname || p.name}</option>
        ))}
      </select>
      {payee && (
        <p className="bank-field-help">
          {payee.deliveryMethod === "electronic"
            ? `Electronic delivery • arrives by ${dateLabel(dueDate, "full")}`
            : `Laser check mailed • allow ${payee.paymentLeadDays} days`}
          {" • "}{payee.category}
        </p>
      )}

      <label htmlFor="pp-source">From account</label>
      <select id="pp-source" value={sourceAccountId} onChange={(e) => setSourceAccountId(e.target.value)}>
        {sourceAccounts.map((a) => (
          <option key={a.id} value={a.id}>{a.name} x{a.number}</option>
        ))}
      </select>
      <p className="bank-field-help">{money(balance(sourceAccountId))} available</p>

      <label htmlFor="pp-amount">Amount</label>
      <div className="bank-amount-field"><span>$</span><input id="pp-amount" type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} required /></div>

      <label htmlFor="pp-due">Due date</label>
      <input id="pp-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      {payee && payee.deliveryMethod === "check" && (
        <p className="bank-field-help">
          Mail early enough: send by {dateLabel(windowEnd, "full")} so the check arrives by the due date.
        </p>
      )}

      <label htmlFor="pp-freq">Frequency</label>
      <select id="pp-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as ScheduledPayment["frequency"])}>
        <option value="One-time">One-time</option>
        <option value="Weekly">Weekly</option>
        <option value="Monthly">Monthly</option>
        <option value="Quarterly">Quarterly</option>
      </select>

      <label htmlFor="pp-memo">Memo (optional)</label>
      <input id="pp-memo" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={40} placeholder="Account 8891" />

      {error && <p className="bank-form-error" role="alert">{error}</p>}
      <button type="submit" className="bank-primary-button">
        <Banknote size={16} /> {frequency === "One-time" ? "Schedule payment" : `Schedule ${frequency.toLowerCase()} payment`}
      </button>
      <BankNotice>Payments are sent to the selected payee.</BankNotice>
    </form>
  );
}

export function BillPaySheet({
  payees, scheduled, sourceAccounts, balance, initialPayeeId, initialTab,
  onAddPayee, onUpdatePayee, onDeletePayee, onSchedulePayment, onPayNow, onCancelPayment, onNotify,
}: {
  payees: Payee[];
  scheduled: ScheduledPayment[];
  sourceAccounts: Account[];
  balance: (id: string) => number;
  initialPayeeId?: string;
  initialTab?: "pay" | "payees" | "scheduled";
  onAddPayee: (p: Omit<Payee, "id" | "createdAt">) => void;
  onUpdatePayee: (id: string, patch: Partial<Payee>) => void;
  onDeletePayee: (id: string) => void;
  onSchedulePayment: (p: Omit<ScheduledPayment, "id" | "status">) => void;
  onPayNow: (id: string) => void | Promise<void>;
  onCancelPayment: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const [tab, setTab] = useState<"pay" | "payees" | "scheduled">(initialTab ?? "pay");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const filtered = payees.filter((p) => {
    const q = search.trim().toLowerCase();
    return !q || `${p.name} ${p.nickname ?? ""} ${p.category}`.toLowerCase().includes(q);
  });

  const upcoming = [...scheduled].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const nextRun = useMemo(() => {
    const first = upcoming.find(
      (s) => (s.frequency === "Weekly" || s.frequency === "Monthly" || s.frequency === "Quarterly") && s.status === "Scheduled",
    );
    return first ? nextDueDate(first.frequency as "Weekly" | "Monthly" | "Quarterly", first.dueDate) : null;
  }, [upcoming]);

  return (
    <div className="bank-billpay">
      <div className="bank-zelle-tabs" role="tablist" aria-label="Bill pay">
        {([["pay", "Pay"], ["scheduled", `Scheduled (${scheduled.filter((s) => s.status === "Scheduled").length})`], ["payees", `Payees (${payees.length})`]] as const).map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} className={`bank-zelle-tab ${tab === v ? "is-active" : ""}`} onClick={() => { setTab(v); setAdding(false); setEditingId(null); }}>
            {label}
          </button>
        ))}
      </div>

      {tab === "pay" && !adding && (
        <>
          {payees.length === 0 ? (
            <div className="bank-empty-state">
              <Banknote size={28} />
              <h2>No payees yet</h2>
              <p>Add the companies you pay each month, then schedule payments to them.</p>
              <button type="button" className="bank-primary-button" onClick={() => setAdding(true)}><Plus size={16} /> Add your first payee</button>
            </div>
          ) : (
            <PayPaymentForm
              payees={payees} sourceAccounts={sourceAccounts} balance={balance}
              initialPayeeId={initialPayeeId}
              onSubmit={(p) => { onSchedulePayment(p); onNotify(`Payment to ${payees.find((x) => x.id === p.payeeId)?.nickname || payees.find((x) => x.id === p.payeeId)?.name} scheduled for ${dateLabel(p.dueDate, "full")}.`); }}
            />
          )}
        </>
      )}

      {tab === "pay" && adding && (
        <PayeeForm
          onSubmit={(p) => { onAddPayee(p); setAdding(false); onNotify(`${p.name} added to your payees.`); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {tab === "scheduled" && (
        <>
          {!upcoming.filter((s) => s.status === "Scheduled").length && (
            <div className="bank-empty-state">
              <CalendarClock size={28} />
              <h2>Nothing scheduled</h2>
              <p>Scheduled and recurring payments appear here with their delivery window.</p>
            </div>
          )}
          {upcoming.map((s) => {
            const payee = payees.find((p) => p.id === s.payeeId);
            return (
              <div className="bank-goal" key={s.id}>
                <div className="bank-goal-head">
                  <div>
                    <strong>{payee?.nickname || payee?.name || s.payeeId}</strong>
                    <small>{money(s.amount)} • due {dateLabel(s.dueDate, "full")} • {s.frequency}</small>
                  </div>
                  <span className={`bank-card-status ${s.status === "Paid" ? "" : s.status === "Cancelled" ? "is-frozen" : ""}`}>{s.status}</span>
                </div>
                <p className="bank-field-help">
                  From {sourceAccounts.find((account) => account.id === s.sourceAccountId)?.name || "Account unavailable"}
                  {s.confirmation ? ` • Confirmation ${s.confirmation}` : ""}
                </p>
                {s.status === "Scheduled" && (
                  <div className="bank-chip-row">
                    <button type="button" className="bank-chip" onClick={async () => { try { await onPayNow(s.id); onNotify(`${money(s.amount)} payment sent to ${payee?.nickname || payee?.name}.`); } catch (payError) { onNotify(payError instanceof Error ? payError.message : "Payment could not be completed."); } }}>
                      Pay now
                    </button>
                    <button type="button" className="bank-zelle-cancel-btn" onClick={() => { onCancelPayment(s.id); onNotify("Payment cancelled."); }}>
                      <Trash2 size={13} /> Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {nextRun && (
            <p className="bank-field-help">Next recurring payment runs {dateLabel(nextRun, "full")}.</p>
          )}
          <BankNotice />
        </>
      )}

      {tab === "payees" && !adding && !editingId && (
        <>
          <div className="bank-search-tools">
            <div>
              <Search size={17} />
              <input aria-label="Search payees" placeholder="Search payees" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <button type="button" className="bank-secondary-button" onClick={() => setAdding(true)}><Plus size={16} /> Add a payee</button>
          {!filtered.length && <p className="bank-no-similar">No payees match "{search}".</p>}
          {filtered.map((p) => (
            <div className="bank-goal" key={p.id}>
              <div className="bank-goal-head">
                <div>
                  <strong>{p.nickname || p.name}</strong>
                  <small>{p.name} • {p.category}</small>
                </div>
                <span className={`bank-card-status ${p.deliveryMethod === "check" ? "is-frozen" : ""}`}>
                  {p.deliveryMethod === "electronic" ? "Electronic" : "By mail"}
                </span>
              </div>
              <p className="bank-field-help">Acct {p.accountNumber}{p.mailingAddress ? ` • ${p.mailingAddress}` : ""}</p>
              <div className="bank-chip-row">
                <button type="button" className="bank-chip" onClick={() => { setEditingId(p.id); setTab("payees"); }}>
                  <Pencil size={13} /> Edit
                </button>
                <button type="button" className="bank-zelle-cancel-btn" onClick={() => { onDeletePayee(p.id); onNotify(`${p.name} removed.`); }}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          ))}
          <BankNotice />
        </>
      )}

      {tab === "payees" && adding && (
        <PayeeForm
          onSubmit={(p) => { onAddPayee(p); setAdding(false); onNotify(`${p.name} added to your payees.`); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {tab === "payees" && editingId && (
        <PayeeForm
          initial={payees.find((p) => p.id === editingId)}
          onSubmit={(p) => { onUpdatePayee(editingId, p); setEditingId(null); onNotify(`${p.name} updated.`); }}
          onCancel={() => setEditingId(null)}
        />
      )}
    </div>
  );
}

/* ================================================================== */
/*  eStatements enrollment + document vault                            */
/* ================================================================== */

export function EstatementsSheet(_props: {
  enrollment: EstatementEnrollment;
  accounts: Account[];
  transactions: Transaction[];
  taxDocs: TaxDoc[];
  holder: string;
  onEnroll: (next: EstatementEnrollment) => void;
  onToggleAccount: (accountId: string) => void;
  onNotify: (m: string) => void;
}) {
  return <div className="bank-callout bank-callout-warn"><FileText size={17} /><div><strong>Statements and tax documents unavailable</strong><p>Official statements, tax forms, and e-delivery enrollment must come from the banking provider. No local substitute documents or enrollment settings are created.</p></div></div>;
}

/* ================================================================== */
/*  Wire transfer with callback verification                           */
/* ================================================================== */

function WireBeneficiaryForm({
  initial, onSubmit, onCancel,
}: {
  initial?: WireBeneficiary;
  onSubmit: (b: Omit<WireBeneficiary, "id" | "createdAt">) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? "", bankName: initial?.bankName ?? "",
    routingNumber: initial?.routingNumber ?? "", accountNumber: initial?.accountNumber ?? "",
    accountType: initial?.accountType ?? "Checking", beneficiaryAddress: initial?.beneficiaryAddress ?? "",
    swiftCode: initial?.swiftCode ?? "", iban: initial?.iban ?? "", country: initial?.country ?? "",
    currency: initial?.currency ?? "USD", domestic: initial?.domestic ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {
      name: f.name.trim() ? "" : "Enter the beneficiary's full legal name.",
      bankName: f.bankName.trim() ? "" : "Enter the beneficiary bank's name.",
      routingNumber: f.domestic ? validateRoutingNumber(f.routingNumber) : "",
      accountNumber: f.accountNumber.trim() ? "" : "Enter the beneficiary account number.",
      beneficiaryAddress: f.beneficiaryAddress.trim() ? "" : "Enter the beneficiary's address.",
      swiftCode: !f.domestic ? validateSwift(f.swiftCode) : "",
      iban: !f.domestic ? validateIban(f.iban) : "",
      country: !f.domestic && !f.country.trim() ? "Enter the destination country." : "",
    };
    const failed = Object.entries(errs).filter(([, v]) => v);
    if (failed.length) return setErrors(errs);
    setErrors({});
    onSubmit({
      name: f.name.trim(), bankName: f.bankName.trim(),
      routingNumber: f.routingNumber.trim(), accountNumber: f.accountNumber.trim(),
      accountType: f.accountType as WireBeneficiary["accountType"],
      beneficiaryAddress: f.beneficiaryAddress.trim(),
      swiftCode: f.domestic ? undefined : f.swiftCode.trim().toUpperCase(),
      iban: f.domestic ? undefined : f.iban.trim().toUpperCase(),
      country: f.domestic ? undefined : f.country.trim(),
      currency: f.currency as WireBeneficiary["currency"],
      domestic: f.domestic,
    });
  };

  const err = (k: string) => errors[k] && <p className="bank-form-error" role="alert">{errors[k]}</p>;

  return (
    <form className="bank-action-form" onSubmit={submit}>
      <div className="bank-action-intro">
        <span><Landmark size={22} strokeWidth={1.6} /></span>
        <p>Beneficiary bank details are validated against the ABA and ISO 13616 checksums before the beneficiary can be saved.</p>
      </div>

      <label htmlFor="wb-domestic">Wire type</label>
      <select id="wb-domestic" value={f.domestic ? "d" : "i"} onChange={(e) => setF({ ...f, domestic: e.target.value === "d" })}>
        <option value="d">Domestic (USD)</option>
        <option value="i">International</option>
      </select>

      <label htmlFor="wb-name">Beneficiary name</label>
      <input id="wb-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Carter Equipment Supply" />
      {err("name")}

      <label htmlFor="wb-bank">Beneficiary bank</label>
      <input id="wb-bank" value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} placeholder="First National Bank of Omaha" />
      {err("bankName")}

      {f.domestic ? (
        <>
          <label htmlFor="wb-routing">ABA routing number (9 digits)</label>
          <input id="wb-routing" inputMode="numeric" value={f.routingNumber} onChange={(e) => { setF({ ...f, routingNumber: e.target.value }); setErrors({}); }} placeholder="104000016" maxLength={9} />
          {err("routingNumber")}
        </>
      ) : (
        <>
          <label htmlFor="wb-swift">SWIFT / BIC</label>
          <input id="wb-swift" value={f.swiftCode} onChange={(e) => { setF({ ...f, swiftCode: e.target.value }); setErrors({}); }} placeholder="DEUTDEFF" maxLength={11} />
          {err("swiftCode")}
          <label htmlFor="wb-iban">IBAN or account number</label>
          <input id="wb-iban" value={f.iban} onChange={(e) => { setF({ ...f, iban: e.target.value }); setErrors({}); }} placeholder="DE89370400440532013000" />
          {err("iban")}
          <label htmlFor="wb-country">Destination country</label>
          <input id="wb-country" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} placeholder="Germany" />
          {err("country")}
          <label htmlFor="wb-currency">Currency</label>
          <select id="wb-currency" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as WireBeneficiary["currency"] })}>
            {["USD", "EUR", "GBP", "CAD"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </>
      )}

      <label htmlFor="wb-acct">Beneficiary account number</label>
      <input id="wb-acct" value={f.accountNumber} onChange={(e) => { setF({ ...f, accountNumber: e.target.value }); setErrors({}); }} />
      {err("accountNumber")}

      <label htmlFor="wb-type">Account type</label>
      <select id="wb-type" value={f.accountType} onChange={(e) => setF({ ...f, accountType: e.target.value as WireBeneficiary["accountType"] })}>
        <option>Checking</option><option>Savings</option><option>Business</option>
      </select>

      <label htmlFor="wb-addr">Beneficiary address</label>
      <input id="wb-addr" value={f.beneficiaryAddress} onChange={(e) => { setF({ ...f, beneficiaryAddress: e.target.value }); setErrors({}); }} placeholder="1140 Dodge St, Omaha, NE 68179" />
      {err("beneficiaryAddress")}

      <div className="bank-chip-row">
        <button type="submit" className="bank-primary-button">{initial ? "Save beneficiary" : "Add beneficiary"}</button>
        <button type="button" className="bank-secondary-button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function WireSheet({
  beneficiaries, wires, sourceAccounts, balance, initialTab,
  onAddBeneficiary, onDeleteBeneficiary, onSubmitWire, onVerifyCallback, onNotify,
}: {
  beneficiaries: WireBeneficiary[];
  wires: WireTransfer[];
  sourceAccounts: Account[];
  balance: (id: string) => number;
  initialTab?: "send" | "beneficiaries" | "history";
  onAddBeneficiary: (b: Omit<WireBeneficiary, "id" | "createdAt">) => void;
  onDeleteBeneficiary: (id: string) => void;
  onSubmitWire: (w: Omit<WireTransfer, "id" | "date" | "status" | "callback" | "fee" | "confirmation">) => void | Promise<void>;
  onVerifyCallback: (id: string, matched: boolean) => void | Promise<void>;
  onNotify: (m: string) => void;
}) {
  const [tab, setTab] = useState<"send" | "beneficiaries" | "history">(initialTab ?? "send");
  const [adding, setAdding] = useState(false);
  const [beneId, setBeneId] = useState(beneficiaries[0]?.id ?? "");
  const [sourceAccountId, setSourceAccountId] = useState(sourceAccounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState<{
    bene: WireBeneficiary; amount: number; memo?: string; fee: number; sourceId: string;
  } | null>(null);

  const bene = beneficiaries.find((b) => b.id === beneId);
  const value = Math.round(Number(amount) * 100) / 100;
  const fee = 0;

  const pendingCallback = wires.filter((w) => w.status === "pending_callback");

  const beginReview = (e: FormEvent) => {
    e.preventDefault();
    if (!bene) return setError("Add a beneficiary before sending a wire.");
    if (!(value > 0)) return setError("Enter an amount greater than $0.00.");

    const total = Math.round((value + fee) * 100) / 100;
    if (total > balance(sourceAccountId))
      return setError(`Amount plus the ${money(fee)} wire fee exceeds this account's available balance.`);
    setError("");
    setReviewing({ bene, amount: value, memo: memo.trim() || undefined, fee, sourceId: sourceAccountId });
  };

  const confirmSend = async () => {
    if (!reviewing) return;
    setError("");
    try {
      await onSubmitWire({
        beneficiaryId: reviewing.bene.id, sourceAccountId: reviewing.sourceId,
        amount: reviewing.amount, memo: reviewing.memo,
      });
      setAmount(""); setMemo(""); setReviewing(null);
      onNotify(
        `Wire request submitted for ${reviewing.bene.name}.`
      );
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The wire could not be submitted.");
    }
  };

  return (
    <div className="bank-wire">
      <div className="bank-zelle-tabs" role="tablist" aria-label="Wire transfers">
        {([["send", "Send wire"], ["beneficiaries", `Beneficiaries (${beneficiaries.length})`], ["history", `History (${wires.length})`]] as const).map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} className={`bank-zelle-tab ${tab === v ? "is-active" : ""}`} onClick={() => { setTab(v); setAdding(false); setReviewing(null); }}>
            {label}
          </button>
        ))}
      </div>

      {tab === "send" && !adding && !reviewing && (
        <>
          {pendingCallback.length > 0 && (
            <div className="bank-callout bank-callout-warn">
              <ShieldAlert size={16} />
              <div>
                <strong>{pendingCallback.length} wire{pendingCallback.length === 1 ? "" : "s"} held for callback verification</strong>
                <p>Bravera calls the beneficiary at a known number before releasing large wires. This is the primary defence against business email compromise.</p>
                <button type="button" className="bank-text-button" onClick={() => setTab("history")}>Review held wires</button>
              </div>
            </div>
          )}
          {beneficiaries.length === 0 ? (
            <div className="bank-empty-state">
              <Landmark size={28} />
              <h2>No beneficiaries</h2>
              <p>Add the bank details of the person or company you want to wire funds to.</p>
              <button type="button" className="bank-primary-button" onClick={() => setAdding(true)}><Plus size={16} /> Add beneficiary</button>
            </div>
          ) : (
            <form className="bank-action-form" onSubmit={beginReview}>
              <div className="bank-action-intro">
                <span><Link2 size={22} strokeWidth={1.6} /></span>
                <p>
                  Wire processing, fees, and callback verification require a banking provider integration. No wire can be sent here.
                </p>
              </div>
              <label htmlFor="wire-bene">Beneficiary</label>
              <select id="wire-bene" value={beneId} onChange={(e) => { setBeneId(e.target.value); setError(""); }}>
                {beneficiaries.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} — {b.domestic ? "Domestic" : b.country}</option>
                ))}
              </select>
              {bene && (
                <p className="bank-field-help">
                  {bene.bankName} • acct {bene.accountNumber.slice(-4).padStart(4, "\\u2022")} • {bene.currency}
                </p>
              )}
              <label htmlFor="wire-source">From account</label>
              <select id="wire-source" value={sourceAccountId} onChange={(e) => setSourceAccountId(e.target.value)}>
                {sourceAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} x{a.number}</option>)}
              </select>
              <p className="bank-field-help">{money(balance(sourceAccountId))} available</p>
              <label htmlFor="wire-amount">Amount</label>
              <div className="bank-amount-field"><span>$</span><input id="wire-amount" type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} required /></div>
              {bene && (
                <p className="bank-field-help">
                  Fees will be determined by the banking provider when wire service is available.
                </p>
              )}
              <label htmlFor="wire-memo">Purpose / memo (optional)</label>
              <input id="wire-memo" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={60} placeholder="Invoice 1042" />
              {error && <p className="bank-form-error" role="alert">{error}</p>}
              <button type="submit" className="bank-primary-button">
                <Banknote size={16} /> Review wire details
              </button>
              <BankNotice>Wire details are sent to the selected beneficiary.</BankNotice>
            </form>
          )}
        </>
      )}

      {tab === "send" && adding && (
        <WireBeneficiaryForm
          onSubmit={(b) => { onAddBeneficiary(b); setAdding(false); onNotify(`${b.name} added as a wire beneficiary.`); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {tab === "send" && reviewing && (
        <div className="bank-action-form">
          <div className="bank-callout bank-callout-info">
            <ShieldAlert size={16} />
            <div>
              <strong>Verify before you send</strong>
              <p>
                Wire fraud often starts with an email changing the payment instructions. Confirm the
                bank details by phone using a number you already have — not one from the request email.
              </p>
            </div>
          </div>
          <dl className="bank-account-information">
            <div><dt>Beneficiary</dt><dd>{reviewing.bene.name}</dd></div>
            <div><dt>Bank</dt><dd>{reviewing.bene.bankName}</dd></div>
            <div><dt>{reviewing.bene.domestic ? "Routing (ABA)" : "SWIFT"}</dt><dd>{reviewing.bene.routingNumber || reviewing.bene.swiftCode}</dd></div>
            <div><dt>Account</dt><dd>{reviewing.bene.accountNumber}</dd></div>
            {!reviewing.bene.domestic && <div><dt>Country</dt><dd>{reviewing.bene.country}</dd></div>}
            <div><dt>Amount</dt><dd>{money(reviewing.amount)}</dd></div>
            <div><dt>Wire fee</dt><dd>Unavailable until provider integration</dd></div>
            <div><dt>From</dt><dd>{sourceAccounts.find((account) => account.id === reviewing.sourceId)?.name || "Account unavailable"}</dd></div>
            {reviewing.memo && <div><dt>Memo</dt><dd>{reviewing.memo}</dd></div>}
            <div><dt>Callback required</dt><dd>Unavailable — provider not connected</dd></div>
          </dl>
          <div className="bank-chip-row">
            <button type="button" className="bank-primary-button" onClick={confirmSend}>
              Continue (provider unavailable)
            </button>
            <button type="button" className="bank-secondary-button" onClick={() => setReviewing(null)}>Back</button>
          </div>
        </div>
      )}

      {tab === "beneficiaries" && !adding && (
        <>
          <button type="button" className="bank-secondary-button" onClick={() => setAdding(true)}><Plus size={16} /> Add beneficiary</button>
          {!beneficiaries.length && <p className="bank-no-similar">No beneficiaries saved.</p>}
          {beneficiaries.map((b) => (
            <div className="bank-goal" key={b.id}>
              <div className="bank-goal-head">
                <div>
                  <strong>{b.name}</strong>
                  <small>{b.bankName} • {b.domestic ? "Domestic" : b.country} • {b.currency}</small>
                </div>
                <span className="bank-card-status">{b.domestic ? "Domestic" : "International"}</span>
              </div>
              <p className="bank-field-help">
                {b.domestic ? `ABA ${b.routingNumber}` : `SWIFT ${b.swiftCode}`} • acct {b.accountNumber.slice(-4).padStart(4, "\\u2022")}
              </p>
              <div className="bank-chip-row">
                <button type="button" className="bank-zelle-cancel-btn" onClick={() => { onDeleteBeneficiary(b.id); onNotify(`${b.name} removed.`); }}>
                  <Trash2 size={13} /> Remove
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "beneficiaries" && adding && (
        <WireBeneficiaryForm
          onSubmit={(b) => { onAddBeneficiary(b); setAdding(false); onNotify(`${b.name} added as a wire beneficiary.`); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {tab === "history" && (
        <>
          {!wires.length && <p className="bank-no-similar">No wire activity.</p>}
          {wires.map((w) => {
            const b = beneficiaries.find((x) => x.id === w.beneficiaryId);
            return (
              <div className="bank-goal" key={w.id}>
                <div className="bank-goal-head">
                  <div>
                    <strong>{b?.name ?? "Beneficiary"}</strong>
                    <small>{money(w.amount)} • {dateLabel(w.date, "full")} • fee {money(w.fee)}</small>
                  </div>
                  <span className={`bank-card-status ${w.status === "sent" ? "" : w.status === "rejected" ? "is-frozen" : ""}`}>
                    {w.status === "pending_callback" ? "Held for callback" : w.status === "verified" ? "Verified" : w.status === "sent" ? "Sent" : "Rejected"}
                  </span>
                </div>
                <p className="bank-field-help">
                  {w.callback.required
                    ? `Callback to ${w.callback.calledNumber} • verified by ${w.callback.verifiedBy}`
                    : "No callback required below threshold"}
                  {w.confirmation ? ` • Confirmation ${w.confirmation}` : ""}
                </p>
                {w.status === "pending_callback" && (
                  <div className="bank-chip-row">
                    <button type="button" className="bank-chip" onClick={async () => { try { await onVerifyCallback(w.id, true); onNotify("Callback verified. Wire released."); } catch (verifyError) { onNotify(verifyError instanceof Error ? verifyError.message : "Could not release the wire."); } }}>
                      <CheckCircle2 size={13} /> Callback verified — release
                    </button>
                    <button type="button" className="bank-zelle-cancel-btn" onClick={async () => { try { await onVerifyCallback(w.id, false); onNotify("Callback failed. Wire rejected and funds returned."); } catch (verifyError) { onNotify(verifyError instanceof Error ? verifyError.message : "Could not reject the wire."); } }}>
                      <XCircle size={13} /> Could not verify — reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <BankNotice />
        </>
      )}
    </div>
  );
}
