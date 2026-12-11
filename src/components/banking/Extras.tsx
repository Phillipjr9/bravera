import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, BellRing, CalendarClock, CheckCircle2, ChevronDown,
  Download, ExternalLink, FileDown, FileText, Landmark, Link2, Mail, MapPin, Pencil, Phone,
  PiggyBank, Plus, Repeat2, Repeat2 as RepeatIcon, ScanLine, Search, ShieldAlert, Sparkles,
  Trash2, TrendingUp, Wallet, XCircle,
} from "lucide-react";
import {
  ACCOUNT_BY_ID, BILL_SWITCH_SUGGESTIONS, CHARITIES, CHECK_IMAGE_FEE_NOTE, DAILY_WIRE_LIMIT,
  DOMESTIC_WIRE_FEE, ESTATEMENT_STEPS, GIVING_MIN_DONATION, INTERNATIONAL_WIRE_FEE,
  OVERDRAFT_CONFIG, PAYEE_CATEGORIES, POINT_CENT_VALUE, REWARD_CATALOG, STOP_PAYMENT_FEE,
  WIRE_CALLBACK_THRESHOLD, buildStatementLines, checkImageSvg, dateLabel, money, netWorth,
  nextDueDate, nextOccurrence, paymentWindowEnd, pointsToValue, rewardsPointsForSpend,
  statementText, taxDocText, validateIban, validatePayeeAccount, validatePayeeName,
  validateRoutingNumber, validateSwift, wireFee,
  type BankNotification, type Account, type Transaction, type DepositSwitch,
  type ExternalInstitution, type GivingDonation, type RewardRedemption, type RewardItem,
  type Payee, type ScheduledPayment, type StatementDoc, type EstatementEnrollment,
  type WireBeneficiary, type WireTransfer,
  type SavingsGoal, type ScheduledItem, type StopPayment, type SwitchStep, type TaxDoc,
} from "../../data/mobileBanking";
import { CITIES } from "../../data/site";
import { Link } from "react-router-dom";
import { BankNotice } from "./NativeUi";

/* ================================================================== */
/*  1. Overdraft & NSF + Reg E opt-in                                  */
/* ================================================================== */

export function OverdraftPanel({
  consent,
  onChange,
  accounts,
  balance,
  onNotify,
}: {
  consent: { optedIn: boolean; acknowledgedAt?: string };
  onChange: (c: { optedIn: boolean; acknowledgedAt?: string }) => void;
  accounts: Account[];
  balance: (id: string) => number;
  onNotify: (m: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const checking = accounts.filter((a) => a.kind === "deposit" && a.type === "checking");
  const overdrawn = checking.filter((a) => balance(a.id) < 0);

  return (
    <div className="bank-odp">
      <div className="bank-callout bank-callout-warn">
        <ShieldAlert size={17} />
        <div>
          <strong>How overdrafts work at Bravera</strong>
          <p>
            An overdraft fee of ${OVERDRAFT_CONFIG.feePerItem}.00 is charged per item for covering
            overdrafts created by check, draft, in-person withdrawal or other electronic means. A
            return (RTN) item fee of ${OVERDRAFT_CONFIG.feePerItem}.00 is charged per item for
            non-sufficient funds. Consumer accounts are capped at {OVERDRAFT_CONFIG.maxFeesPerDay}{" "}
            fees per day, and no fee is charged when the shortfall is under $
            {OVERDRAFT_CONFIG.deMinimis}.00.
          </p>
        </div>
      </div>

      <div className="bank-odp-status">
        <div>
          <span className="bank-web-kicker">Debit card &amp; ATM overdraft coverage</span>
          <strong>{consent.optedIn ? "Opted in" : "Not opted in"}</strong>
          {consent.acknowledgedAt && (
            <small>Acknowledged {consent.acknowledgedAt}</small>
          )}
        </div>
        <span className={`bank-card-status ${consent.optedIn ? "" : "is-frozen"}`}>
          {consent.optedIn ? "Opted in" : "Declined"}
        </span>
      </div>

      <p className="bank-form-intro">
        Federal law (Regulation E) requires your written opt-in before we may charge an overdraft
        fee on an ATM withdrawal or one-time debit card purchase. Checks, ACH and recurring debit
        card payments can be paid into overdraft with a fee without an opt-in. You can change your
        election at any time.
      </p>

      {!consent.optedIn && !confirming && (
        <button type="button" className="bank-secondary-button" onClick={() => setConfirming(true)}>
          <ShieldAlert size={15} /> Opt in to debit card overdraft coverage
        </button>
      )}

      {confirming && (
        <div className="bank-odp-confirm">
          <p>
            If you opt in, an ATM withdrawal or one-time debit card purchase that overdraws your
            account may be paid, and a ${OVERDRAFT_CONFIG.feePerItem}.00 fee will apply per item.
            If you decline, those transactions are simply declined and no fee is charged — but
            checks and recurring payments can still overdraw your account and incur a fee.
          </p>
          <div className="bank-chip-row">
            <button
              type="button"
              className="bank-primary-button"
              onClick={() => {
                onChange({ optedIn: true, acknowledgedAt: new Date().toLocaleDateString() });
                setConfirming(false);
                onNotify("You are opted in to debit card overdraft coverage.");
              }}
            >
              <CheckCircle2 size={16} /> Yes, opt in
            </button>
            <button type="button" className="bank-chip" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {consent.optedIn && (
        <button
          type="button"
          className="bank-secondary-button"
          onClick={() => {
            onChange({ optedIn: false });
            onNotify("Overdraft coverage declined. ATM and one-time debit purchases will be declined.");
          }}
        >
          Change election to decline
        </button>
      )}

      {overdrawn.length > 0 && (
        <div className="bank-callout bank-callout-danger">
          <Banknote size={17} />
          <div>
            <strong>Account currently overdrawn</strong>
            {overdrawn.map((a) => (
              <p key={a.id}>
                {a.name} x{a.number}: {money(balance(a.id))}
              </p>
            ))}
            <p>
              Bring the balance positive within {OVERDRAFT_CONFIG.graceDays} business days to avoid
              a sustained overdraft fee of ${OVERDRAFT_CONFIG.dailySustainedFee}.00 per day.
            </p>
          </div>
        </div>
      )}

      <BankNotice>Fee amounts follow published bank fee schedules.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  2. Round-ups + Giving Center (Savings Center)                      */
/* ================================================================== */

export function GivingSavingsSheet({
  goals,
  donations,
  sourceAccounts,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
  onDonate,
  onNotify,
}: {
  goals: SavingsGoal[];
  donations: GivingDonation[];
  sourceAccounts: Account[];
  onCreateGoal: (g: Omit<SavingsGoal, "id" | "balance">) => void;
  onUpdateGoal: (id: string, patch: Partial<SavingsGoal>) => void;
  onDeleteGoal: (id: string) => void;
  onDonate: (d: Omit<GivingDonation, "id" | "date" | "receipt" | "type">) => void;
  onNotify: (m: string) => void;
}) {
  const [tab, setTab] = useState<"savings" | "giving" | "roundups">("savings");
  const [newGoal, setNewGoal] = useState({ name: "", target: "500", accountId: "savings", roundUp: true, split: 50 });
  const [charityId, setCharityId] = useState(CHARITIES[0].id);
  const [amount, setAmount] = useState("25");
  const [recurring, setRecurring] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const charity = CHARITIES.find((c) => c.id === charityId)!;
  const filtered = CHARITIES.filter(
    (c) => !search || `${c.name} ${c.city} ${c.ein}`.toLowerCase().includes(search.toLowerCase()),
  );
  const roundUpTotal = donations.filter((d) => d.type === "roundup").reduce((s, d) => s + d.amount, 0);
  const givenTotal = donations.filter((d) => d.type === "donation").reduce((s, d) => s + d.amount, 0);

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
    setNewGoal({ ...newGoal, name: "", target: "500" });
  };

  const donate = (e: FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(amount) * 100) / 100;
    if (!(amt >= GIVING_MIN_DONATION))
      return setError(`The minimum donation amount is $${GIVING_MIN_DONATION}.`);
    setError("");
    onDonate({
      charityName: charity.name,
      charityEin: charity.ein,
      amount: amt,
      accountId: sourceAccounts[0]?.id ?? "checking",
      anonymous,
      recurring,
    });
    onNotify(`$${amt.toFixed(2)} donation recorded. Tax receipt issued immediately.`);
    setAmount("25");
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
            const done = g.balance >= g.target;
            return (
              <div className="bank-goal" key={g.id}>
                <div className="bank-goal-head">
                  <div>
                    <strong>{g.name}</strong>
                    <small>{ACCOUNT_BY_ID[g.accountId]?.name} x{ACCOUNT_BY_ID[g.accountId]?.number}</small>
                  </div>
                  {done && <span className="bank-card-status">{done ? "Goal reached" : ""}</span>}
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
                    <div className={`bank-web-meter-fill ${done ? "is-positive" : ""}`} style={{ width: `${Math.max(3, pct)}%` }} />
                  </div>
                </div>
                <div className="bank-chip-row">
                  <button type="button" className="bank-chip" onClick={() => onUpdateGoal(g.id, { roundUpEnabled: !g.roundUpEnabled })}>
                    {g.roundUpEnabled ? "Pause round-ups" : "Resume round-ups"}
                  </button>
                  <button type="button" className="bank-chip" onClick={() => onUpdateGoal(g.id, { roundUpSplitPct: g.roundUpSplitPct === 100 ? 50 : Math.min(100, g.roundUpSplitPct + 25) })}>
                    Split {g.roundUpSplitPct}%
                  </button>
                  <button type="button" className="bank-chip" onClick={() => onUpdateGoal(g.id, { balance: Math.min(g.target, g.balance + 25) })}>
                    + $25
                  </button>
                  <button type="button" className="bank-zelle-cancel-btn" onClick={() => onDeleteGoal(g.id)}>
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
                {done && (
                  <p className="bank-field-help">
                    Funds stay in the goal unless you move them. Delete to transfer back to {ACCOUNT_BY_ID[g.accountId]?.name}.
                  </p>
                )}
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
            <button type="button" role="switch" aria-checked={newGoal.roundUp} aria-label="Enable round-ups" className="bank-switch-row bank-control-row" onClick={() => setNewGoal({ ...newGoal, roundUp: !newGoal.roundUp })}>
              <span className="bank-control-text"><span><strong>Round up purchases into this goal</strong></span></span>
              <span className={`bank-switch-pill ${newGoal.roundUp ? "is-on" : ""}`}><span /></span>
            </button>
            {newGoal.roundUp && (
              <label htmlFor="goal-split" className="bank-mt-sm">
                Split: {newGoal.split}% to savings, {100 - newGoal.split}% to Giving Center
              </label>
            )}
            {newGoal.roundUp && <input id="goal-split" type="range" min="0" max="100" step="25" value={newGoal.split} onChange={(e) => setNewGoal({ ...newGoal, split: Number(e.target.value) })} />}
            {error && <p className="bank-form-error" role="alert">{error}</p>}
            <button type="submit" className="bank-primary-button"><Plus size={16} /> Create goal</button>
          </form>
        </>
      )}

      {tab === "giving" && (
        <>
          <p className="bank-form-intro">
            Send funds to over 1.5 million registered U.S. organizations, or choose one of
            Bravera's nonprofit partners. The minimum donation is ${GIVING_MIN_DONATION}. Search by
            charity name, city or EIN.
          </p>
          <div className="bank-search-tools">
            <div>
              <Search size={17} />
              <input aria-label="Find your charity or cause" placeholder="Find Your Charity or Cause" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="bank-charity-list">
            {filtered.map((c) => (
              <button type="button" key={c.id} className={`bank-charity ${c.id === charityId ? "is-selected" : ""}`} onClick={() => setCharityId(c.id)}>
                <span>
                  <strong>{c.name}</strong>
                  <small>{c.city} • EIN {c.ein}</small>
                </span>
                {c.partner && <span className="bank-pending-pill">Partner</span>}
              </button>
            ))}
          </div>
          <form className="bank-control-group" onSubmit={donate}>
            <h3><Landmark size={16} /> Donate to {charity.name}</h3>
            <label htmlFor="give-amount">Amount</label>
            <div className="bank-amount-field"><span>$</span><input id="give-amount" type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <button type="button" role="switch" aria-checked={recurring} aria-label="Make recurring" className="bank-switch-row bank-control-row" onClick={() => setRecurring(!recurring)}>
              <span className="bank-control-text"><span><strong>Make this a recurring donation</strong></span></span>
              <span className={`bank-switch-pill ${recurring ? "is-on" : ""}`}><span /></span>
            </button>
            <button type="button" role="switch" aria-checked={anonymous} aria-label="Donate anonymously" className="bank-switch-row bank-control-row" onClick={() => setAnonymous(!anonymous)}>
              <span className="bank-control-text"><span><strong>Donate anonymously</strong><small>Your data won't be shared with the nonprofit</small></span></span>
              <span className={`bank-switch-pill ${anonymous ? "is-on" : ""}`}><span /></span>
            </button>
            {error && <p className="bank-form-error" role="alert">{error}</p>}
            <button type="submit" className="bank-primary-button"><Landmark size={16} /> Donate {money(Number(amount) || 0)}</button>
          </form>
          <div className="bank-give-faq">
            <h3>How donations post</h3>
            <p>
              Funds reach our holding account within 1–2 days, then Spiral distributes them,
              typically within 45 days. You receive a tax receipt immediately after donating.
            </p>
          </div>
        </>
      )}

      {tab === "roundups" && (
        <>
          <div className="bank-give-stats">
            <div><strong>{money(roundUpTotal)}</strong><span>Rounded up to savings</span></div>
            <div><strong>{money(givenTotal)}</strong><span>Given to nonprofits</span></div>
          </div>
          <p className="bank-form-intro">
            Every debit purchase rounds up to the next dollar. You can split the spare change
            between a savings goal and a nonprofit.
          </p>
          <button
            type="button"
            className="bank-secondary-button"
            onClick={() => {
              const eligible = goals.filter((g) => g.roundUpEnabled);
              if (!eligible.length) return onNotify("Enable round-ups on a savings goal first.");
              const g = eligible[0];
              const donated = (g.roundUpSplitPct / 100) * 1;
              const saved = 1 - donated;
              onUpdateGoal(g.id, { balance: Math.round((g.balance + saved) * 100) / 100 });
              onDonate({
                charityName: charity.name,
                charityEin: charity.ein,
                amount: Math.max(GIVING_MIN_DONATION, Math.round(donated * 100) / 100),
                accountId: g.accountId,
                anonymous: true,
                recurring: false,
              });
              onNotify(`Purchase round-up: ${money(saved)} to savings, ${money(Math.max(GIVING_MIN_DONATION, donated))} to ${charity.name}.`);
            }}
          >
            <Sparkles size={16} /> Try a round-up purchase
          </button>
          {donations.length > 0 && (
            <div className="bank-give-history">
              <h3>Recent activity</h3>
              {donations.slice(0, 6).map((d) => (
                <div className="bank-zelle-item" key={d.id}>
                  <div className="bank-zelle-item-top">
                    <span className="bank-zelle-item-name">
                      {d.type === "roundup" ? <Sparkles size={15} /> : <Landmark size={15} />}
                      {d.type === "roundup" ? `Round-up — ${d.charityName}` : d.charityName}
                    </span>
                    <strong>{money(d.amount)}</strong>
                  </div>
                  <p className="bank-zelle-item-meta">
                    Receipt #{d.receipt} • {d.anonymous ? "Anonymous" : "Donor info shared"}
                    {d.recurring ? " • Recurring" : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <BankNotice>Round-ups, goals and donations apply to your selected accounts.</BankNotice>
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
  bills,
  onSaveDeposit,
  onAddBill,
  onSwitchBill,
  onRemoveBill,
  onNotify,
}: {
  deposit: DepositSwitch | null;
  bills: BillSwitchItem[];
  onSaveDeposit: (d: Omit<DepositSwitch, "status" | "submittedAt">) => void;
  onAddBill: (b: BillSwitchItem) => void;
  onSwitchBill: (id: string) => void;
  onRemoveBill: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const [step, setStep] = useState<SwitchStep>("payroll");
  const [form, setForm] = useState({
    employer: deposit?.employer ?? "",
    accountNumber: deposit?.accountNumber ?? "",
    accountType: deposit?.accountType ?? "Checking",
    allocationPct: deposit?.allocationPct ?? 100,
    payrollPortal: deposit?.payrollPortal ?? "ADP Workforce Now",
  });
  const [error, setError] = useState("");

  const submitDeposit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.employer.trim()) return setError("Enter your employer or payroll provider.");
    if (form.accountNumber.replace(/\D/g, "").length < 4) return setError("Enter the Bravera account number receiving your pay.");
    setError("");
    onSaveDeposit({
      employer: form.employer.trim(),
      routingNumber: "091310615",
      accountNumber: form.accountNumber.trim(),
      accountType: form.accountType,
      allocationPct: form.allocationPct,
      remainingPayPct: 100 - form.allocationPct,
      payrollPortal: form.payrollPortal,
    });
    onNotify("Deposit Switch submitted. Update your payroll portal to finish.");
  };

  const switchedCount = bills.filter((b) => b.status === "switched").length;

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
            Log into your payroll platform through online or mobile banking and update where your
            direct deposit goes — no forms, no paperwork. Free to use.
          </p>
          <dl className="bank-account-information">
            <div><dt>Routing number</dt><dd>091310615</dd></div>
            <div><dt>Bank name</dt><dd>Bravera Bank</dd></div>
            <div><dt>Account type</dt><dd>{form.accountType}</dd></div>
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
            <label htmlFor="sw-acct">Bravera account number</label>
            <input id="sw-acct" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder="8010011234" inputMode="numeric" />
            <label htmlFor="sw-type">Account type</label>
            <select id="sw-type" value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value as "Checking" | "Savings" })}>
              <option>Checking</option><option>Savings</option>
            </select>
            <label htmlFor="sw-split" className="bank-mt-sm">
              {form.allocationPct}% of each paycheck to Bravera • {100 - form.allocationPct}% stays at your old bank
            </label>
            <input id="sw-split" type="range" min="0" max="100" step="10" value={form.allocationPct} onChange={(e) => setForm({ ...form, allocationPct: Number(e.target.value) })} />
            {error && <p className="bank-form-error" role="alert">{error}</p>}
            <button type="submit" className="bank-primary-button"><Link2 size={16} /> Submit deposit switch</button>
          </form>
          {deposit?.status === "submitted" && (
            <div className="bank-callout bank-callout-ok">
              <CheckCircle2 size={17} />
              <div>
                <strong>Deposit switch submitted</strong>
                <p>
                  {deposit.allocationPct}% of pay to Bravera {deposit.accountType} •
                  {" "}{deposit.remainingPayPct}% remaining at your old bank. Log into{" "}
                  {deposit.payrollPortal} to confirm the change.
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {step === "bills" && (
        <>
          <p className="bank-form-intro">
            Move recurring payments — utilities, subscriptions, loan payments or memberships — from
            an old account to Bravera in a few minutes.
          </p>
          <h3 className="bank-reports-heading">Suggested from your transactions</h3>
          {BILL_SWITCH_SUGGESTIONS.map((b) => {
            const exists = bills.some((x) => x.biller === b.biller);
            return (
              <div className="bank-travel-item" key={b.biller}>
                <span>
                  <strong>{b.biller}</strong>
                  <small>{money(b.amount)} • {b.frequency} • from ••{b.oldAccountLast4}</small>
                </span>
                {!exists ? (
                  <button type="button" className="bank-chip" onClick={() => { onAddBill({ id: `bill-${crypto.randomUUID()}`, biller: b.biller, oldAccountLast4: b.oldAccountLast4, amount: b.amount, frequency: b.frequency, nextDue: "2024-12-15", status: "pending" }); onNotify(`${b.biller} added to your switch list.`); }}>
                    <Plus size={13} /> Add
                  </button>
                ) : (
                  <span className="bank-pending-pill">Added</span>
                )}
              </div>
            );
          })}
          {bills.length > 0 && (
            <div className="bank-control-group">
              <h3>Your switch list ({switchedCount}/{bills.length} switched)</h3>
              {bills.map((b) => (
                <div className="bank-travel-item" key={b.id}>
                  <span>
                    <strong>{b.biller}</strong>
                    <small>{money(b.amount)} • {b.frequency}</small>
                  </span>
                  {b.status === "switched" ? (
                    <span className="bank-card-status">Switched</span>
                  ) : (
                    <button type="button" className="bank-chip" onClick={() => { onSwitchBill(b.id!); onNotify(`${b.biller} switched to Bravera.`); }}>
                      Switch
                    </button>
                  )}
                  <button type="button" className="bank-icon-button" aria-label={`Remove ${b.biller}`} onClick={() => onRemoveBill(b.id!)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {step === "transfers" && (
        <div className="bank-callout bank-callout-ok">
          <Repeat2 size={17} />
          <div>
            <strong>Recurring transfers</strong>
            <p>
              Once your paycheck lands at Bravera, set up recurring transfers and round-ups from
              Scheduled &amp; recurring and the Giving and Savings Center.
            </p>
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

export function TaxDocumentsSheet({
  docs,
  holder,
  onToggle,
  onNotify,
}: {
  docs: TaxDoc[];
  holder: string;
  onToggle: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const download = (t: TaxDoc) => {
    const blob = new Blob([taxDocText(t, holder, "091310615")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bravera-document-${t.form}-${t.year}-${t.accountId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Illustrative ${t.form} document downloaded for ${t.year}.`);
  };

  return (
    <div className="bank-tax">
      <p className="bank-form-intro">
        Receive your tax statements electronically — no more waiting for the mail. Accounts are not
        automatically enrolled, even if you already get eStatements. Enroll each account you want
        tax documents for.
      </p>
      <div className="bank-callout bank-callout-info">
        <FileText size={17} />
        <div><strong>Available tax statements</strong><p>1098 Mortgage Interest • 1099-INT Interest Income • 1099-DIV Dividends and Distributions • 1099-MISC Miscellaneous Income</p></div>
      </div>
      {docs.map((t) => (
        <div className="bank-tax-item" key={t.id}>
          <div className="bank-tax-head">
            <span>
              <strong>{t.label}</strong>
              <small>
                {t.year} • {ACCOUNT_BY_ID[t.accountId]?.name ?? t.accountId} •{" "}
                {money(t.amount)}
              </small>
            </span>
            <span className={`bank-card-status ${t.enrolled ? "" : "is-frozen"}`}>
              {t.enrolled ? "Enrolled" : "By mail"}
            </span>
          </div>
          <div className="bank-chip-row">
            <button type="button" className="bank-chip" onClick={() => { onToggle(t.id); onNotify(t.enrolled ? `${t.form} will be mailed for ${t.year}.` : `${t.form} enrolled for electronic delivery.`); }}>
              {t.enrolled ? "Unenroll" : "Enroll in eTax statements"}
            </button>
            <button type="button" className="bank-chip" onClick={() => download(t)}>
              <Download size={13} /> View illustrative document
            </button>
          </div>
        </div>
      ))}
      <BankNotice>These documents are provided for your records.</BankNotice>
    </div>
  );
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

export function CheckImagesSheet({
  transaction,
  onNotify,
}: {
  transaction: Transaction;
  onNotify: (m: string) => void;
}) {
  const front = checkImageSvg({
    payee: transaction.name, amount: Math.abs(transaction.amount),
    checkNumber: (transaction.reference || "BRV-000000").replace(/\D/g, "").slice(-6) || "1042",
    date: transaction.date, memo: transaction.description.slice(0, 28),
  });
  const back = checkImageSvg({
    payee: transaction.name, amount: Math.abs(transaction.amount),
    checkNumber: (transaction.reference || "BRV-000000").replace(/\D/g, "").slice(-6) || "1042",
    date: transaction.date, back: true,
  });
  return (
    <div className="bank-checkimg">
      <p className="bank-form-intro">{CHECK_IMAGE_FEE_NOTE}</p>
      {(["front", "back"] as const).map((side) => (
        <figure className="bank-checkimg-figure" key={side}>
          <figcaption>{side === "front" ? "Check front" : "Check back — endorsement"}</figcaption>
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(side === "front" ? front : back)}`} alt={`Illustrative check ${side} for ${transaction.name}`} />
        </figure>
      ))}
      <div className="bank-chip-row">
        <button type="button" className="bank-chip" onClick={() => { navigator.clipboard?.writeText(transaction.reference || ""); onNotify("Reference copied."); }}>
          Copy reference
        </button>
        <button type="button" className="bank-chip" onClick={() => onNotify("Image is available in this app only. Nothing was uploaded.")}>
          Save image
        </button>
      </div>
      <BankNotice>Check images are shown for your records.</BankNotice>
    </div>
  );
}

export function StopPaymentsSheet({
  stops,
  accounts,
  balance,
  onCreate,
  onCancel,
  onNotify,
}: {
  stops: StopPayment[];
  accounts: Account[];
  balance: (id: string) => number;
  onCreate: (s: Omit<StopPayment, "id" | "date" | "fee" | "expires">) => void;
  onCancel: (id: string) => void;
  onNotify: (m: string) => void;
}) {
  const [form, setForm] = useState({ checkNumber: "", payee: "", amount: "", accountId: "checking", reason: "" });
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{3,8}$/.test(form.checkNumber)) return setError("Enter a check number of 3-8 digits.");
    if (!form.payee.trim()) return setError("Enter the payee name exactly as written on the check.");
    const amt = Math.round(Number(form.amount) * 100) / 100;
    if (!(amt > 0)) return setError("Enter the check amount.");
    setError("");
    onCreate({
      checkNumber: form.checkNumber, payee: form.payee.trim(), amount: amt,
      accountId: form.accountId, reason: form.reason.trim() || undefined,
    });
    onNotify(`Stop payment placed on check ${form.checkNumber}. ${money(STOP_PAYMENT_FEE)} fee applies.`);
    setForm({ checkNumber: "", payee: "", amount: "", accountId: "checking", reason: "" });
    setConfirming(false);
  };

  const acct = ACCOUNT_BY_ID[form.accountId];

  return (
    <div className="bank-stop">
      <div className="bank-callout bank-callout-warn">
        <ShieldAlert size={17} />
        <div>
          <strong>Before you place a stop payment</strong>
          <p>
            A stop payment order is effective for 6 months and carries a ${STOP_PAYMENT_FEE}.00 fee.
            We may charge a fee for each re-submission or re-presentment of an item, resulting in
            multiple fees if an item is returned more than once. For lost or stolen cards, use Card
            Management instead.
          </p>
        </div>
      </div>

      {stops.length > 0 && (
        <div className="bank-control-group">
          <h3>Active stop payments</h3>
          {stops.map((s) => (
            <div className="bank-travel-item" key={s.id}>
              <span>
                <strong>Check {s.checkNumber} — {s.payee}</strong>
                <small>
                  {money(s.amount)} • {ACCOUNT_BY_ID[s.accountId]?.name} • placed {s.date} • expires {s.expires}
                </small>
              </span>
              <button type="button" className="bank-zelle-cancel-btn" onClick={() => { onCancel(s.id); onNotify("Stop payment removed."); }}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <form className="bank-control-group" onSubmit={create}>
        <h3><ScanLine size={16} /> Place a stop payment</h3>
        <label htmlFor="sp-acct">Account</label>
        <select id="sp-acct" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
          {accounts.filter((a) => a.kind === "deposit").map((a) => (
            <option key={a.id} value={a.id}>{a.name} x{a.number}</option>
          ))}
        </select>
        <p className="bank-field-help">{money(balance(form.accountId))} available in {acct?.name}</p>
        <label htmlFor="sp-check">Check number</label>
        <input id="sp-check" inputMode="numeric" value={form.checkNumber} onChange={(e) => { setForm({ ...form, checkNumber: e.target.value }); setError(""); }} placeholder="1042" />
        <label htmlFor="sp-payee">Payee</label>
        <input id="sp-payee" value={form.payee} onChange={(e) => { setForm({ ...form, payee: e.target.value }); setError(""); }} placeholder="George's BBQ & Pub" />
        <label htmlFor="sp-amount">Check amount</label>
        <div className="bank-amount-field"><span>$</span><input id="sp-amount" type="number" inputMode="decimal" step="0.01" value={form.amount} onChange={(e) => { setForm({ ...form, amount: e.target.value }); setError(""); }} /></div>
        <label htmlFor="sp-reason">Reason (optional)</label>
        <input id="sp-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Never received goods" />
        {error && <p className="bank-form-error" role="alert">{error}</p>}
        {!confirming ? (
          <button type="submit" className="bank-primary-button"><ScanLine size={16} /> Place stop payment ({money(STOP_PAYMENT_FEE)})</button>
        ) : (
          <div className="bank-chip-row">
            <button type="submit" className="bank-primary-button">Confirm stop payment</button>
            <button type="button" className="bank-chip" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        )}
        {!confirming && form.checkNumber && form.payee && form.amount && (
          <button type="button" className="bank-text-button bank-mt-sm" onClick={() => setConfirming(true)}>
            Review before placing
          </button>
        )}
      </form>
      <BankNotice>Stop payments can be placed from this account.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  7. Multi-institution aggregation + net worth                       */
/* ================================================================== */

export function LinkedAccountsSheet({
  institutions, accounts, balance, onRemove, onAdd, onTransfer, onNotify,
}: {
  institutions: ExternalInstitution[];
  accounts: Account[];
  balance: (id: string) => number;
  onRemove: (id: string) => void | Promise<void>;
  onAdd: (input: { name: string; bankName: string; accountType: "checking" | "savings"; accountNumber: string; routingNumber: string; openingBalance: number }) => Promise<ExternalInstitution>;
  onTransfer: (input: { externalAccountId: string; internalAccountId: string; direction: "into_bravera" | "out_of_bravera"; amount: number; memo?: string }) => Promise<ExternalInstitution>;
  onNotify: (m: string) => void;
}) {
  const nw = netWorth(accounts, balance, institutions);
  const depositAccounts = accounts.filter((account) => account.kind === "deposit");
  const [showAdd, setShowAdd] = useState(false);
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<"checking" | "savings">("checking");
  const [accountNumber, setAccountNumber] = useState("");
  const [routingNumber, setRoutingNumber] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [transferAccount, setTransferAccount] = useState("");
  const [transferDirection, setTransferDirection] = useState<"into_bravera" | "out_of_bravera">("into_bravera");
  const [transferTarget, setTransferTarget] = useState(depositAccounts[0]?.id || "");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferMemo, setTransferMemo] = useState("");
  const [transferError, setTransferError] = useState("");

  const addInstitution = async (event: FormEvent) => {
    event.preventDefault();
    const accountDigits = accountNumber.replace(/\D/g, "");
    const routingDigits = routingNumber.replace(/\D/g, "");
    const routingError = validateRoutingNumber(routingDigits);
    const balanceValue = Number(openingBalance || 0);
    if (!bankName.trim() || !accountName.trim() || accountDigits.length < 4 || accountDigits.length > 17 || routingError || !Number.isFinite(balanceValue) || balanceValue < 0) {
      setFormError(routingError || "Enter the bank, a nickname, a 4–17 digit account number, and a valid opening balance.");
      return;
    }
    setBusy(true); setFormError("");
    try {
      await onAdd({ name: accountName.trim(), bankName: bankName.trim(), accountType, accountNumber: accountDigits, routingNumber: routingDigits, openingBalance: Math.round(balanceValue * 100) / 100 });
      setBankName(""); setAccountName(""); setAccountNumber(""); setRoutingNumber(""); setOpeningBalance(""); setShowAdd(false);
      onNotify("Linked to your Bravera demo profile. Full account and routing numbers were discarded; transfers below only update simulated balances.");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The account could not be linked.");
    } finally { setBusy(false); }
  };

  const transfer = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Math.round(Number(transferAmount) * 100) / 100;
    if (!transferAccount || !transferTarget || !Number.isFinite(amount) || amount < 1 || amount > 50000) {
      setTransferError("Choose both accounts and enter an amount from $1.00 to $50,000."); return;
    }
    const linked = institutions.find((item) => item.id === transferAccount);
    if (!linked) { setTransferError("Choose a linked account."); return; }
    if (transferDirection === "into_bravera" && amount > linked.balance) { setTransferError("The linked demo balance is not sufficient."); return; }
    if (transferDirection === "out_of_bravera" && amount > balance(transferTarget)) { setTransferError("The Bravera account does not have enough available funds."); return; }
    setBusy(true); setTransferError("");
    try {
      await onTransfer({ externalAccountId: transferAccount, internalAccountId: transferTarget, direction: transferDirection, amount, memo: transferMemo.trim() });
      setTransferAmount(""); setTransferMemo(""); setTransferAccount("");
      onNotify("Demo transfer recorded. No money moved between actual banks.");
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : "The demo transfer could not be recorded.");
    } finally { setBusy(false); }
  };

  return (
    <div className="bank-aggregate">
      <div className="bank-rewards-hero bank-nw"><div><span className="bank-web-kicker">Net worth across institutions</span><strong className={nw.net >= 0 ? "bank-credit" : ""}>{money(nw.net)}</strong><small>{money(nw.assets)} assets • {money(nw.liabilities)} liabilities</small></div><TrendingUp size={30} className="bank-rewards-spark" /></div>
      <p className="bank-form-intro">Add your own external checking or savings account using its bank routing and account numbers. Full numbers are used only for validation and are never stored.</p>
      {institutions.map((item) => (
        <div className="bank-ext-item" key={item.id}>
          <span className="bank-ext-logo" style={{ background: item.logoColor }}>{item.bankName.slice(0, 1)}</span>
          <span className="bank-ext-info"><strong>{item.name}</strong><small>{item.bankName} • {item.accountType} • acct {item.maskedAccount} • routing {item.maskedRoutingNumber}</small></span>
          <span className="bank-ext-bal bank-credit">{money(item.balance)}</span>
          <button type="button" className="bank-secondary-button" onClick={() => { setTransferAccount(transferAccount === item.id ? "" : item.id); setTransferError(""); }}>Transfer</button>
          <button type="button" className="bank-icon-button" aria-label={`Unlink ${item.name}`} onClick={async () => { try { await onRemove(item.id); onNotify(`${item.name} unlinked.`); } catch { onNotify("Could not unlink that account. Please retry."); } }}><Trash2 size={15} /></button>
        </div>
      ))}
      {transferAccount && <form className="bank-form" onSubmit={transfer}>
        <h3>Simulated transfer</h3>
        <label htmlFor="external-transfer-direction">Direction</label>
        <select id="external-transfer-direction" value={transferDirection} onChange={(event) => setTransferDirection(event.target.value as typeof transferDirection)}><option value="into_bravera">External account to Bravera</option><option value="out_of_bravera">Bravera to external account</option></select>
        <label htmlFor="external-transfer-target">Bravera deposit account</label>
        <select id="external-transfer-target" value={transferTarget} onChange={(event) => setTransferTarget(event.target.value)}>{depositAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} • {account.number}</option>)}</select>
        <label htmlFor="external-transfer-amount">Amount</label><input id="external-transfer-amount" type="number" min="1" max="50000" step="0.01" value={transferAmount} onChange={(event) => setTransferAmount(event.target.value)} required placeholder="0.00" />
        <label htmlFor="external-transfer-memo">Memo (optional)</label><input id="external-transfer-memo" value={transferMemo} onChange={(event) => setTransferMemo(event.target.value)} maxLength={120} />
        {transferError && <p role="alert" className="bank-error">{transferError}</p>}
        <button className="bank-primary-button" type="submit" disabled={busy}>{busy ? "Processing…" : "Record demo transfer"}</button>
      </form>}
      <button type="button" className="bank-secondary-button" onClick={() => { setShowAdd((open) => !open); setFormError(""); }}><Link2 size={16} /> Add external account</button>
      {showAdd && <form className="bank-form" onSubmit={addInstitution}>
        <p className="bank-form-intro">This demo validates domestic U.S. bank details and stores only masked digits. It does not verify ownership or connect to the other bank.</p>
        <label htmlFor="linked-bank-name">Bank or credit union</label><input id="linked-bank-name" value={bankName} onChange={(event) => setBankName(event.target.value)} maxLength={80} required placeholder="e.g. Community Credit Union" />
        <label htmlFor="linked-account-name">Account nickname</label><input id="linked-account-name" value={accountName} onChange={(event) => setAccountName(event.target.value)} maxLength={60} required placeholder="e.g. My savings" />
        <label htmlFor="linked-type">Account type</label><select id="linked-type" value={accountType} onChange={(event) => setAccountType(event.target.value as typeof accountType)}><option value="checking">Checking</option><option value="savings">Savings</option></select>
        <label htmlFor="linked-account-number">Account number</label><input id="linked-account-number" inputMode="numeric" autoComplete="off" minLength={4} maxLength={17} value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 17))} required placeholder="4–17 digits" />
        <label htmlFor="linked-routing-number">9-digit routing number</label><input id="linked-routing-number" inputMode="numeric" autoComplete="off" pattern="[0-9]{9}" maxLength={9} value={routingNumber} onChange={(event) => setRoutingNumber(event.target.value.replace(/\D/g, "").slice(0, 9))} required placeholder="U.S. ABA routing number" />
        <label htmlFor="linked-balance">Starting demo balance</label><input id="linked-balance" type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} placeholder="0.00" />
        {formError && <p role="alert" className="bank-error">{formError}</p>}
        <button className="bank-primary-button" type="submit" disabled={busy}>{busy ? "Linking…" : "Link demo account"}</button>
      </form>}
      <BankNotice>Simulated demo transfers update Bravera's demo ledger and the linked account's manually entered balance only. No real bank verification, ACH network, or money movement is connected.</BankNotice>
    </div>
  );
}

/* ================================================================== */
/*  8. ID Theft Smart (Kroll) — real tiers                             */
/* ================================================================== */

const TIERS = [
  {
    id: "t1", name: "Tier 1 — Restoration", price: 0, unit: "Included with select accounts",
    points: ["Investigate fraudulent activity", "Organize details and explain your rights", "Initiate credit freezes on your behalf", "Issue fraud alerts with credit bureaus, SSA, FTC and USPS", "Prepare appropriate documentation"],
  },
  {
    id: "t2", name: "Tier 2 — Single bureau monitoring", price: 3.95, unit: "per month",
    points: ["All Tier 1 services", "Continuous monitoring through Experian and idINTEGRITY", "Real-time alerts: new accounts, delinquencies, public records, change of address", "Lost or stolen card reports, major derogatory marks", "Personal info bought or sold online"],
  },
  {
    id: "t3", name: "Tier 3 — Three bureau monitoring", price: 7.95, unit: "per month",
    points: ["All Tier 1 services", "Continuous monitoring through Experian, Equifax, TransUnion and idINTEGRITY", "Real-time alerts across all three bureaus", "Unconfirmed address and fraud/victim statements", "Over card limits and new account activity"],
  },
  {
    id: "t4", name: "Child Monitor add-on", price: 3.95, unit: "additional per month",
    points: ["Added to Tier 2 or Tier 3", "Monitors up to four children's SSNs", "Unauthorized use of name, aliases, addresses", "Credit files and fraudulent credit activity"],
  },
];

export function IdTheftSmartSheet({
  enrolledTier,
  onChange,
  onNotify,
}: {
  enrolledTier: string | null;
  onChange: (tier: string | null) => void;
  onNotify: (m: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>("t2");
  return (
    <div className="bank-idsmart">
      <p className="bank-form-intro">
        Together with Kroll, Bravera can help you monitor your identity and credit with ID Theft
        Smart services. You may not be able to prevent identity theft, but we can help you restore
        your identity if it occurs.
      </p>
      {enrolledTier && (
        <div className="bank-callout bank-callout-ok">
          <CheckCircle2 size={17} />
          <div><strong>Currently enrolled</strong><p>{TIERS.find((t) => t.id === enrolledTier)?.name}</p></div>
        </div>
      )}
      {TIERS.map((t) => {
        const open = expanded === t.id;
        const active = enrolledTier === t.id;
        return (
          <div className={`bank-tier ${active ? "is-active" : ""}`} key={t.id}>
            <button type="button" className="bank-tier-head" aria-expanded={open} onClick={() => setExpanded(open ? null : t.id)}>
              <span>
                <strong>{t.name}</strong>
                <small>{t.price === 0 ? t.unit : `$${t.price.toFixed(2)} ${t.unit}`}</small>
              </span>
              <ChevronDown size={17} className={open ? "rotate-180" : ""} />
            </button>
            {open && (
              <div className="bank-tier-body">
                <ul>
                  {t.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={active ? "bank-secondary-button" : "bank-primary-button"}
                  onClick={() => {
                    onChange(active ? null : t.id);
                    onNotify(active ? "ID Theft Smart enrollment cancelled." : `Enrolled in ${t.name}.`);
                  }}
                >
                  {active ? "Cancel enrollment" : "Enroll"}
                </button>
              </div>
            )}
          </div>
        );
      })}
      <a href="tel:877-483-6811" className="bank-text-button bank-mt-sm">Questions? Call 877-483-6811</a>
      <BankNotice>Enrollment updates your ID Theft Smart coverage.</BankNotice>
    </div>
  );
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
  items, balance, onCancel, onRunNow, onOpenTransfer,
}: {
  items: ScheduledItem[];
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
        const src = ACCOUNT_BY_ID[s.sourceId];
        const dest = s.destinationId ? ACCOUNT_BY_ID[s.destinationId] : undefined;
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
  const [sourceAccountId, setSourceAccountId] = useState(sourceAccounts[0]?.id ?? "checking");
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
                  From {ACCOUNT_BY_ID[s.sourceAccountId]?.name} x{ACCOUNT_BY_ID[s.sourceAccountId]?.number}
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

function makeDocs(accounts: Account[], transactions: Transaction[]): StatementDoc[] {
  const periods = ["2024-11", "2024-10", "2024-02"];
  const docs: StatementDoc[] = [];
  for (const a of accounts.filter((x) => x.kind === "deposit" || x.kind === "wealth")) {
    for (const period of periods) {
      const opening = Math.max(0, Math.round((a.balance * 0.94) * 100) / 100);
      const built = buildStatementLines(a.id, period, transactions, opening);
      if (!built.lines.length) continue;
      docs.push({
        id: `st-${a.id}-${period}`,
        accountId: a.id,
        kind: "statement",
        label: `${a.name} — statement`,
        period,
        postedAt: `${period}-28`,
        openingBalance: opening,
        closingBalance: built.closingBalance,
        lines: built.lines,
      });
    }
  }
  // Notices
  docs.push({ id: "nt-1", accountId: "checking", kind: "notice", label: " overdraft coverage election", period: "2024-11", postedAt: "2024-11-25", openingBalance: 0, closingBalance: 0, lines: [] });
  docs.push({ id: "nt-2", accountId: "savings", kind: "notice", label: " Reg D withdrawal notice", period: "2024-11", postedAt: "2024-11-24", openingBalance: 0, closingBalance: 0, lines: [] });
  return docs;
}

export function EstatementsSheet({
  enrollment, accounts, transactions, taxDocs, holder,
  onEnroll, onToggleAccount, onNotify,
}: {
  enrollment: EstatementEnrollment;
  accounts: Account[];
  transactions: Transaction[];
  taxDocs: TaxDoc[];
  holder: string;
  onEnroll: (next: EstatementEnrollment) => void;
  onToggleAccount: (accountId: string) => void;
  onNotify: (m: string) => void;
}) {
  const [tab, setTab] = useState<"vault" | "enroll">(enrollment.enrolled ? "vault" : "enroll");
  const [kind, setKind] = useState<"statement" | "notice" | "tax">("statement");
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const docs = useMemo(() => makeDocs(accounts, transactions), [accounts, transactions]);
  const eligible = accounts.filter((a) => a.kind === "deposit" || a.kind === "wealth");

  const download = (d: StatementDoc) => {
    const a = ACCOUNT_BY_ID[d.accountId];
    const txt = statementText({
      account: a, period: d.period, holder,
      openingBalance: d.openingBalance, closingBalance: d.closingBalance, lines: d.lines,
    });
    const url = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bravera-statement-${a.id}-${d.period}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify(`Statement for ${a.name} (${d.period}) downloaded.`);
  };

  const downloadTax = (t: TaxDoc) => {
    const txt = [
      `BRAVERA BANK — ${t.label}`, `Tax Year: ${t.year}`, `Recipient: ${holder}`,
      `Reported amount: ${money(t.amount)}`, ``,
      `Payer: Bravera Bank, 220 1st Ave. W, Dickinson, ND 58601`,
      `This statement was generated for your records.`,
    ].join("\n");
    const url = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bravera-document-${t.form}-${t.year}-${t.accountId}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify(`Illustrative ${t.form} document downloaded.`);
  };

  const shown = docs.filter((d) => d.kind === kind);

  return (
    <div className="bank-estmt">
      <div className="bank-zelle-tabs" role="tablist" aria-label="Statements and notices">
        {([["vault", "Documents"], ["enroll", "Enrollment"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} className={`bank-zelle-tab ${tab === v ? "is-active" : ""}`} onClick={() => setTab(v)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "vault" && !enrollment.enrolled && (
        <div className="bank-callout bank-callout-warn">
          <ShieldAlert size={16} />
          <div>
            <strong>Enrollment required</strong>
            <p>You need to enroll each account before its documents appear here. Paper statements you received before enrolling are not available electronically.</p>
          </div>
        </div>
      )}

      {tab === "vault" && (
        <>
          <div className="bank-segment bank-seg-wrap" role="radiogroup" aria-label="Document type">
            {([["statement", "eStatements"], ["notice", "Notices"], ["tax", "Tax documents"]] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={kind === v} className={kind === v ? "is-active" : ""} onClick={() => setKind(v)}>{label}</button>
            ))}
          </div>

          {kind === "tax" && (
            <>
              {!taxDocs.length && <p className="bank-no-similar">No tax documents available.</p>}
              {taxDocs.map((t) => (
                <div className="bank-goal" key={t.id}>
                  <div className="bank-goal-head">
                    <div>
                      <strong>{t.label}</strong>
                      <small>{t.year} • {money(t.amount)}</small>
                    </div>
                    <span className={`bank-card-status ${t.enrolled ? "" : "is-frozen"}`}>{t.enrolled ? "Enrolled" : "By mail"}</span>
                  </div>
                  <div className="bank-chip-row">
                    <button type="button" className="bank-chip" onClick={() => downloadTax(t)}><Download size={13} /> View illustrative document</button>
                  </div>
                </div>
              ))}
            </>
          )}

          {kind !== "tax" && (
            <>
              {!shown.filter((d) => enrollment.accountIds.includes(d.accountId)).length && (
                <p className="bank-no-similar">
                  {enrollment.enrolled ? "No documents for your enrolled accounts yet." : "Enroll an account to see its documents."}
                </p>
              )}
              {shown
                .filter((d) => enrollment.accountIds.includes(d.accountId))
                .map((d) => {
                  const open = openDoc === d.id;
                  return (
                    <div className="bank-goal" key={d.id}>
                      <div className="bank-goal-head">
                        <div>
                          <strong>{d.label}</strong>
                          <small>{d.period} • posted {dateLabel(d.postedAt, "full")}</small>
                        </div>
                        <span className="bank-card-status">{d.kind === "statement" ? "Statement" : "Notice"}</span>
                      </div>
                      <div className="bank-chip-row">
                        <button type="button" className="bank-chip" onClick={() => setOpenDoc(open ? null : d.id)}>
                          <ChevronDown size={13} /> {open ? "Hide" : "Preview"}
                        </button>
                        <button type="button" className="bank-chip" onClick={() => download(d)}>
                          <Download size={13} /> Download
                        </button>
                      </div>
                      {open && (
                        <div className="bank-stmt-preview">
                          <div className="bank-stmt-line"><span>Opening balance</span><span>{money(d.openingBalance)}</span></div>
                          {d.lines.map((l, i) => (
                            <div className="bank-stmt-line" key={i}>
                              <span>{dateLabel(l.date)} • {l.description}</span>
                              <span className={l.amount > 0 ? "bank-credit" : ""}>
                                {l.amount > 0 ? "+" : "\u2212"}{money(Math.abs(l.amount))}
                              </span>
                            </div>
                          ))}
                          <div className="bank-stmt-line bank-stmt-total">
                            <span>Closing balance</span><span>{money(d.closingBalance)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </>
          )}
        </>
      )}

      {tab === "enroll" && (
        <>
          <p className="bank-form-intro">
            With eStatements you safeguard your information and access statements from anywhere.
            Enroll each account individually — accounts are not automatically enrolled even if you
            already receive eStatements for other documents.
          </p>
          <ol className="bank-steps">
            {ESTATEMENT_STEPS.map((s, i) => (
              <li key={s}>
                <span className="bank-step-num">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <form
            className="bank-control-group"
            onSubmit={(e) => {
              e.preventDefault();
              onEnroll({
                enrolled: true,
                enrolledAt: new Date().toISOString().slice(0, 10),
                accountIds: enrollment.accountIds,
                email: enrollment.email,
              });
              onNotify("eStatements enrollment saved. Statements will be emailed to you.");
            }}
          >
            <h3><Mail size={16} /> Enrollment</h3>
            <label htmlFor="es-email">Delivery email</label>
            <input
              id="es-email" type="email" value={enrollment.email}
              onChange={(e) => onEnroll({ ...enrollment, email: e.target.value })}
            />
            <label>Accounts to enroll</label>
            {eligible.map((a) => {
              const on = enrollment.accountIds.includes(a.id);
              return (
                <button
                  key={a.id} type="button" role="switch" aria-checked={on}
                  className="bank-switch-row bank-control-row"
                  onClick={() => onToggleAccount(a.id)}
                >
                  <span className="bank-control-text"><span><strong>{a.name} x{a.number}</strong></span></span>
                  <span className={`bank-switch-pill ${on ? "is-on" : ""}`}><span /></span>
                </button>
              );
            })}
            <button type="submit" className="bank-primary-button">
              {enrollment.enrolled ? "Save enrollment" : "Agree to terms and enroll"}
            </button>
            <p className="bank-field-help">
              You can receive both eStatements and paper statements by contacting us at 877-483-6811.
            </p>
          </form>
          {enrollment.enrolled && (
            <div className="bank-callout bank-callout-ok">
              <CheckCircle2 size={16} />
              <div>
                <strong>Enrolled {enrollment.enrolledAt ? `since ${dateLabel(enrollment.enrolledAt, "full")}` : ""}</strong>
                <p>{enrollment.accountIds.length} account{enrollment.accountIds.length === 1 ? "" : "s"} receive electronic delivery at {enrollment.email}.</p>
              </div>
            </div>
          )}
        </>
      )}
      <BankNotice>Documents are generated from your account activity.</BankNotice>
    </div>
  );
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
  const [sourceAccountId, setSourceAccountId] = useState(sourceAccounts[0]?.id ?? "checking");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState<{
    bene: WireBeneficiary; amount: number; memo?: string; fee: number; sourceId: string;
  } | null>(null);

  const bene = beneficiaries.find((b) => b.id === beneId);
  const value = Math.round(Number(amount) * 100) / 100;
  const fee = bene ? wireFee(bene) : 0;
  const needsCallback = value >= WIRE_CALLBACK_THRESHOLD;
  const pendingCallback = wires.filter((w) => w.status === "pending_callback");

  const beginReview = (e: FormEvent) => {
    e.preventDefault();
    if (!bene) return setError("Add a beneficiary before sending a wire.");
    if (!(value > 0)) return setError("Enter an amount greater than $0.00.");
    if (value > DAILY_WIRE_LIMIT) return setError(`Wires are limited to ${money(DAILY_WIRE_LIMIT)} per day.`);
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
        needsCallback
          ? `Wire held for callback verification. Call ${reviewing.bene.name} at a known number before release.`
          : `Wire sent to ${reviewing.bene.name}. Confirmation issued.`,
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
                  Domestic wires {money(DOMESTIC_WIRE_FEE)} • international {money(INTERNATIONAL_WIRE_FEE)}.
                  Wires of {money(WIRE_CALLBACK_THRESHOLD)} or more require callback verification before release.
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
                  Wire fee {money(fee)} • total debit {money(value + fee)}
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
            <div><dt>Wire fee</dt><dd>{money(reviewing.fee)}</dd></div>
            <div><dt>Total debit</dt><dd>{money(Math.round((reviewing.amount + reviewing.fee) * 100) / 100)}</dd></div>
            <div><dt>From</dt><dd>{ACCOUNT_BY_ID[reviewing.sourceId]?.name}</dd></div>
            {reviewing.memo && <div><dt>Memo</dt><dd>{reviewing.memo}</dd></div>}
            <div><dt>Callback required</dt><dd>{needsCallback ? "Yes — over threshold" : "No"}</dd></div>
          </dl>
          <div className="bank-chip-row">
            <button type="button" className="bank-primary-button" onClick={confirmSend}>
              {needsCallback ? "Submit and hold for callback" : "Send wire now"}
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
