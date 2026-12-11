import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Account } from "../../data/mobileBanking";

type Preferences = { name: string; visible: boolean; activity: boolean; alertsEnabled: boolean; lowBalanceThreshold: number };

export function AccountPreferences({
  account,
  preferences,
  onSave,
  notify,
  onDocuments,
  onAdvanced,
}: {
  account: Account;
  preferences?: Preferences;
  onSave: (preferences: Preferences) => void;
  notify: (message: string) => void;
  onDocuments: () => void;
  onAdvanced: () => void;
}) {
  const [name, setName] = useState(preferences?.name || account.name);
  const [visible, setVisible] = useState(preferences?.visible ?? true);
  const [activity, setActivity] = useState(preferences?.activity ?? true);
  const [alertsEnabled, setAlertsEnabled] = useState(preferences?.alertsEnabled ?? false);
  const [threshold, setThreshold] = useState(String(preferences?.lowBalanceThreshold ?? 0));
  const [alertExpanded, setAlertExpanded] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = () => {
    const amount = Math.max(0, Math.round((Number(threshold) || 0) * 100) / 100);
    if (alertsEnabled && account.kind !== "deposit") { notify("Account-specific low-balance alerts are available for deposit accounts."); return; }
    if (alertsEnabled && amount <= 0) { notify("Enter a threshold greater than $0.00 to enable this alert."); return; }
    const next = { name: name.trim() || account.name, visible, activity, alertsEnabled, lowBalanceThreshold: amount };
    onSave(next);
    setName(next.name);
    setThreshold(String(amount));
    setSaved(true);
    notify("Account display and alert preferences saved.");
  };
  const cancel = () => {
    setName(preferences?.name || account.name);
    setVisible(preferences?.visible ?? true);
    setActivity(preferences?.activity ?? true);
    setAlertsEnabled(preferences?.alertsEnabled ?? false);
    setThreshold(String(preferences?.lowBalanceThreshold ?? 0));
  };
  return <div className="bank-account-preferences">
    <header className="bank-account-preferences-name">
      <div><strong>{name}</strong><small>x{account.number}</small></div>
      <button type="button" onClick={() => { const next = window.prompt("Account nickname", name); if (next?.trim()) setName(next.trim().slice(0, 32)); }}>Rename</button>
    </header>
    <h3>Display options</h3>
    <button type="button" role="switch" aria-checked={visible} className="bank-account-pref-row" onClick={() => setVisible((v) => !v)}><span>Display in online and mobile banking</span><i className={visible ? "is-on" : ""}><b /></i></button>
    <button type="button" role="switch" aria-checked={activity} className="bank-account-pref-row" onClick={() => setActivity((v) => !v)}><span>Display activity and transactions</span><i className={activity ? "is-on" : ""}><b /></i></button>
    <p className="bank-account-pref-help">This account will be visible on the dashboard and account pages. You may set up and receive alerts for this account.</p>
    <button className="bank-account-pref-link" type="button" aria-expanded={alertExpanded} onClick={() => setAlertExpanded((v) => !v)}><span><strong>Alert preferences</strong><small>{alertsEnabled ? "1 active" : "0 active"}</small></span><ChevronRight size={18} /></button>
    {alertExpanded && <section className="bank-account-alert-settings">
      <label className="bank-account-alert-toggle"><span><strong>Low balance alert</strong><small>Notify when this account falls below your amount</small></span><input type="checkbox" checked={alertsEnabled} disabled={account.kind !== "deposit"} onChange={(event) => setAlertsEnabled(event.target.checked)} /></label>
      <label className="bank-account-alert-threshold"><span>Alert below</span><span><b>$</b><input type="number" min="0" step="0.01" inputMode="decimal" value={threshold} onChange={(event) => setThreshold(event.target.value)} aria-label="Low balance alert threshold" /></span></label>
    </section>}
    <button className="bank-account-pref-link" type="button" onClick={onDocuments}><span><strong>Documents</strong><small>Statements and tax documents</small></span><ChevronRight size={18} /></button>
    <button className="bank-account-pref-link" type="button" onClick={onAdvanced}><span><strong>Documents</strong></span><em>Advanced settings</em></button>
    <footer><button type="button" onClick={cancel}>Cancel</button><button type="button" onClick={save}>{saved ? "Saved" : "Save"}</button></footer>
  </div>;
}
