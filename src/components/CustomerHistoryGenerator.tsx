import { useEffect, useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import {
  apiGenerateCustomerHistory,
  type HistoryCadence,
  type StaffAccount,
} from "../utils/api";

type Props = {
  userId: string;
  accounts: StaffAccount[];
  busy: boolean;
  setBusy: Dispatch<SetStateAction<boolean>>;
  onRefresh: () => Promise<void>;
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function dateDaysAgo(days: number) {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function productLabel(account: StaffAccount) {
  if (account.kind === "deposit") {
    return ({
      checking: "checking",
      savings: "savings",
      business: "business checking",
      "private-banking": "private checking",
    } as Record<string, string>)[account.dashboardType] || "deposit";
  }
  if (account.kind === "credit") return "credit card";
  return "deposit account";
}

export function CustomerHistoryGenerator({ userId, accounts, busy, setBusy, onRefresh }: Props) {
  const everydayAccounts = useMemo(
    () => accounts.filter((account) => account.kind === "deposit" || account.kind === "credit"),
    [accounts],
  );
  const [accountId, setAccountId] = useState("all");
  const [startDate, setStartDate] = useState(() => dateDaysAgo(90));
  const [endDate, setEndDate] = useState(todayIso);
  const [cadence, setCadence] = useState<HistoryCadence>("weekly");
  const [perPeriod, setPerPeriod] = useState("3");
  const [randomize, setRandomize] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const today = todayIso();

  useEffect(() => {
    if (accountId !== "all" && !everydayAccounts.some((account) => account.id === accountId)) {
      setAccountId("all");
    }
  }, [accountId, everydayAccounts]);

  async function generate(event: FormEvent) {
    event.preventDefault();
    const eventCount = Number(perPeriod);
    if (!userId || everydayAccounts.length === 0) return;
    if (!startDate || !endDate || startDate > endDate || endDate > today) {
      setError("Choose a valid date range that ends today or earlier.");
      return;
    }
    if (!Number.isInteger(eventCount) || eventCount < 1 || eventCount > 5) {
      setError("Choose between 1 and 5 events per period.");
      return;
    }

    const scope = accountId === "all"
      ? "all everyday accounts"
      : everydayAccounts.find((account) => account.id === accountId)?.name || "the selected account";
    if (!window.confirm(`Generate everyday transaction history for ${scope}, from ${startDate} through ${endDate}? This adds clearly marked sample transactions and applies their balance changes.`)) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiGenerateCustomerHistory(userId, {
        startDate,
        endDate,
        cadence,
        perPeriod: eventCount,
        accountId,
        randomize,
      });
      const summary = `Generated ${result.eventsGenerated.toLocaleString()} simulated events (${result.transactionsAdded.toLocaleString()} ledger entries) across ${result.accountsAffected.length} account${result.accountsAffected.length === 1 ? "" : "s"}.`;
      setNotice(summary);
      try {
        await onRefresh();
      } catch (refreshError) {
        setNotice(`${summary} The entries were saved, but the account display could not be refreshed: ${refreshError instanceof Error ? refreshError.message : "please reload the customer."}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate simulated history.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ac-history-generator" aria-labelledby="ac-history-generator-title">
      <h3 id="ac-history-generator-title">Ledger history generator</h3>
      <p>Generate familiar U.S. everyday activity: direct deposits, ATM withdrawals, debit and credit card purchases, common bills, cash deposits, refunds, and transfers between checking and savings.</p>
      {!everydayAccounts.length && <p className="ac-history-note">Add an everyday checking, savings, or credit card account to generate sample activity.</p>}
      <form onSubmit={generate}>
        <div className="ac-history-generator-fields">
          <label>Accounts to include
            <select value={accountId} onChange={(event) => { setAccountId(event.target.value); setError(""); setNotice(""); }}>
              <option value="all">All everyday accounts</option>
              {everydayAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {productLabel(account)} ···· {account.maskedNumber}
                </option>
              ))}
            </select>
          </label>
          <label>Start date
            <input type="date" max={today} value={startDate} onChange={(event) => { setStartDate(event.target.value); setError(""); setNotice(""); }} required />
          </label>
          <label>End date
            <input type="date" max={today} value={endDate} onChange={(event) => { setEndDate(event.target.value); setError(""); setNotice(""); }} required />
          </label>
          <label>Repeat activity
            <select value={cadence} onChange={(event) => { setCadence(event.target.value as HistoryCadence); setError(""); setNotice(""); }}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </label>
          <label>Events per period
            <select value={perPeriod} onChange={(event) => { setPerPeriod(event.target.value); setError(""); setNotice(""); }}>
              <option value="1">1 event</option>
              <option value="2">2 events</option>
              <option value="3">3 events</option>
              <option value="4">4 events</option>
              <option value="5">5 events</option>
            </select>
          </label>
        </div>
        <label className="ac-history-randomize">
          <input type="checkbox" checked={randomize} onChange={(event) => { setRandomize(event.target.checked); setError(""); setNotice(""); }} />
          Randomize timing, merchants, amounts, and activity mix
        </label>
        <p className="ac-history-note">Entries are marked “simulated” and use everyday checking, savings, and credit-card activity only. Dates stay within the chosen range and account opening dates. Transfers and card payments create matching entries when both accounts are included. Each run is limited to 25,000 events.</p>
        {error && <p className="ac-error" role="alert">{error}</p>}
        {notice && <p className="ac-history-notice" role="status">{notice}</p>}
        <button className="ac-primary" disabled={busy || everydayAccounts.length === 0}>
          {busy ? "Generating…" : "Generate simulated history"}
        </button>
      </form>
    </section>
  );
}
