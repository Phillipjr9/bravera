import { useState, type FormEvent } from "react";
import {
  BellRing, CreditCard, FileText, Fingerprint, LockKeyhole, Mail, Palette,
  Receipt, Save, ShieldAlert, Trash2, UserRound, Wallet,
} from "lucide-react";
import { type Account, type AppSettings } from "../../data/mobileBanking";
import { BankNotice } from "./NativeUi";
import { ProfileAvatar } from "./ProfileAvatar";

function Toggle({
  label, description, checked, onChange, icon: Icon,
}: {
  label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; icon?: typeof BellRing;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="bank-switch-row bank-control-row" onClick={() => onChange(!checked)}>
      <span className="bank-control-text">
        {Icon && <Icon size={17} className="bank-control-icon" />}
        <span><strong>{label}</strong>{description && <small>{description}</small>}</span>
      </span>
      <span className={`bank-switch-pill ${checked ? "is-on" : ""}`}><span /></span>
    </button>
  );
}

function Segment<T extends string>({
  label, value, options, onChange,
}: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="bank-segment-block">
      <span className="bank-segment-label">{label}</span>
      <div className="bank-segment" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "is-active" : ""} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsPanel({
  settings, onChange, firstName, profilePhoto, accounts = [], onRename, hideBalances, onToggleHideBalances, onReset, onPasscode, notify, onChangePassword,
}: {
  settings: AppSettings;
  accounts?: Account[];
  onChange: (patch: Partial<AppSettings>) => void;
  firstName: string;
  profilePhoto?: string | null;
  onRename: (name: string) => void;
  hideBalances: boolean;
  onToggleHideBalances: () => void;
  onReset: () => void;
  onPasscode: () => void;
  notify: (message: string) => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const [nameDraft, setNameDraft] = useState(firstName);
  const [thresholdDraft, setThresholdDraft] = useState({
    large: String(settings.largePurchaseThreshold),
    low: String(settings.lowBalanceThreshold),
  });
  const [passwordDraft, setPasswordDraft] = useState({ current: "", next: "", confirm: "" });

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    onRename(nameDraft.trim().slice(0, 20));
    notify("Display name updated.");
  };
  const saveThresholds = (e: FormEvent) => {
    e.preventDefault();
    const large = Math.round(Number(thresholdDraft.large) * 100) / 100;
    const low = Math.round(Number(thresholdDraft.low) * 100) / 100;
    if (!(large > 0) || !(low >= 0)) return notify("Alert amounts must be $0.00 or more.");
    onChange({ largePurchaseThreshold: large, lowBalanceThreshold: low });
    notify("Alert amounts saved.");
  };
  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (passwordDraft.next.length < 8) return notify("New password must be at least 8 characters.");
    if (passwordDraft.next !== passwordDraft.confirm) return notify("Passwords don't match.");
    try {
      await onChangePassword(passwordDraft.current, passwordDraft.next);
      setPasswordDraft({ current: "", next: "", confirm: "" });
      notify("Password changed successfully.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to change password.");
    }
  };

  return (
    <div className="bank-settings">
      <header className="bank-settings-hero">
        <div><span className="bank-settings-eyebrow">ACCOUNT CENTER</span><h2>Settings</h2><p>Manage your profile, security, alerts and banking preferences.</p></div>
        <span className="bank-settings-secure"><LockKeyhole size={15} /> Secure settings</span>
      </header>
      <nav className="bank-settings-nav" aria-label="Settings sections">
        <a href="#settings-profile">Profile</a><a href="#settings-security">Security</a><a href="#settings-alerts">Alerts</a><a href="#settings-statements">Accounts</a><a href="#settings-communications">Preferences</a><a href="#settings-data">Data</a>
      </nav>
      <aside className="bank-settings-side">
      {/* Profile */}
      <section id="settings-profile" className="bank-control-group">
        <h3><UserRound size={16} /> Profile</h3>
        <div className="bank-settings-profile">
          <ProfileAvatar photo={profilePhoto} name={firstName} className="bank-settings-avatar" />
          <div>
            <strong>{firstName}</strong>
            <span>Customer profile</span>
          </div>
        </div>
        <form onSubmit={saveName} className="bank-inline-field">
          <label htmlFor="settings-name">Display name</label>
          <input id="settings-name" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={20} required />
          <button type="submit" className="bank-secondary-button"><Save size={15} /> Save</button>
        </form>
      </section>

      </aside>
      <div className="bank-settings-main">
      {/* Security */}
      <section id="settings-security" className="bank-control-group">
        <h3><ShieldAlert size={16} /> Security</h3>
        <button type="button" className="bank-settings-link" onClick={onPasscode}>
          <LockKeyhole size={17} /> Lock session
        </button>
        <Segment label="Auto-lock after inactivity" value={settings.autoLock} options={[{ value: "1", label: "1 min" }, { value: "5", label: "5 min" }, { value: "15", label: "15 min" }, { value: "30", label: "30 min" }]} onChange={(v) => { onChange({ autoLock: v }); notify(`Auto-lock set to ${v} minute${v === "1" ? "" : "s"}.`); }} />
        <Toggle label="Biometric sign-in" description="Face ID or fingerprint instead of passcode" checked={settings.biometricUnlock} icon={Fingerprint} onChange={(v) => { onChange({ biometricUnlock: v }); notify(v ? "Biometric sign-in enabled." : "Biometric sign-in disabled."); }} />
        <Toggle label="Hide account balances" description="Mask balances on the dashboard" checked={hideBalances} icon={Wallet} onChange={() => { onToggleHideBalances(); notify(hideBalances ? "Balances shown." : "Balances hidden."); }} />
        <form onSubmit={savePassword} className="bank-form-grid bank-mt-sm">
          <label>
            <span>Current password</span>
            <input type="password" autoComplete="current-password" value={passwordDraft.current} onChange={(e) => setPasswordDraft((d) => ({ ...d, current: e.target.value }))} required />
          </label>
          <label>
            <span>New password</span>
            <input type="password" autoComplete="new-password" minLength={8} value={passwordDraft.next} onChange={(e) => setPasswordDraft((d) => ({ ...d, next: e.target.value }))} required />
          </label>
          <label>
            <span>Confirm new password</span>
            <input type="password" autoComplete="new-password" minLength={8} value={passwordDraft.confirm} onChange={(e) => setPasswordDraft((d) => ({ ...d, confirm: e.target.value }))} required />
          </label>
          <button type="submit" className="bank-secondary-button">Change password</button>
        </form>
      </section>

      {/* Alerts */}
      <section id="settings-alerts" className="bank-control-group">
        <h3><BellRing size={16} /> Alerts &amp; notifications</h3>
        <Toggle label="Transaction alerts" description="Push for every posted transaction" checked={settings.txAlerts} icon={Receipt} onChange={(v) => { onChange({ txAlerts: v }); notify(v ? "Transaction alerts on." : "Transaction alerts off."); }} />
        <Toggle label="Large purchase alert" description={`Purchases over ${settings.largePurchaseThreshold >= 0 ? "$" + settings.largePurchaseThreshold.toFixed(2) : "$0.00"}`} checked={settings.largePurchaseAlert} icon={CreditCard} onChange={(v) => { onChange({ largePurchaseAlert: v }); notify(v ? "Large purchase alerts on." : "Large purchase alerts off."); }} />
        <Toggle label="Low balance alert" description={`Balance under $${settings.lowBalanceThreshold.toFixed(2)}`} checked={settings.lowBalanceAlert} onChange={(v) => { onChange({ lowBalanceAlert: v }); notify(v ? "Low balance alerts on." : "Low balance alerts off."); }} />
        <Toggle label="Payment due reminders" description="Loans, cards and bills" checked={settings.paymentReminders} onChange={(v) => { onChange({ paymentReminders: v }); notify(v ? "Payment reminders on." : "Payment reminders off."); }} />
        <Toggle label="Deposit received alerts" checked={settings.depositAlerts} onChange={(v) => { onChange({ depositAlerts: v }); notify(v ? "Deposit alerts on." : "Deposit alerts off."); }} />
        <Toggle label="Security alerts" description="Card lock, password changes and sign-ins" checked={settings.securityAlerts} icon={ShieldAlert} onChange={(v) => { onChange({ securityAlerts: v }); notify(v ? "Security alerts on." : "Security alerts off."); }} />
        <form onSubmit={saveThresholds} className="bank-form-grid bank-mt-sm">
          <div>
            <label htmlFor="settings-large">Large purchase over</label>
            <div className="bank-amount-field"><span>$</span><input id="settings-large" type="number" inputMode="decimal" min="0" step="0.01" value={thresholdDraft.large} onChange={(e) => setThresholdDraft((d) => ({ ...d, large: e.target.value }))} /></div>
          </div>
          <div>
            <label htmlFor="settings-low">Low balance under</label>
            <div className="bank-amount-field"><span>$</span><input id="settings-low" type="number" inputMode="decimal" min="0" step="0.01" value={thresholdDraft.low} onChange={(e) => setThresholdDraft((d) => ({ ...d, low: e.target.value }))} /></div>
          </div>
          <button type="submit" className="bank-secondary-button">Save alert amounts</button>
        </form>
      </section>

      {/* Statements */}
      <section id="settings-statements" className="bank-control-group">
        <h3><FileText size={16} /> Statements &amp; documents</h3>
        <Segment label="Statement delivery" value={settings.statements} options={[{ value: "electronic", label: "E-statements" }, { value: "paper", label: "Paper by mail" }]} onChange={(v) => { onChange({ statements: v }); notify(v === "electronic" ? "E-statements selected." : "Paper statements selected."); }} />
        <label className="bank-select-block" htmlFor="settings-default-acct">
          <span>Default account for transfers &amp; Zelle®</span>
          <select id="settings-default-acct" value={accounts.some((account) => account.id === settings.defaultAccountId) ? settings.defaultAccountId : accounts[0]?.id ?? ""} onChange={(e) => { onChange({ defaultAccountId: e.target.value }); notify("Default account updated."); }}>
            {accounts.filter((a) => a.kind === "deposit").map((a) => (
              <option key={a.id} value={a.id}>{a.name} x{a.number}</option>
            ))}
          </select>
        </label>
      </section>

      {/* Communications & appearance */}
      <section id="settings-communications" className="bank-control-group">
        <h3><Mail size={16} /> Communications</h3>
        <Toggle label="Promotional emails" description="Offers, product news and financial tips" checked={settings.marketingEmails} icon={Mail} onChange={(v) => { onChange({ marketingEmails: v }); notify(v ? "Promotional emails on." : "Promotional emails off."); }} />
        <div className="bank-select-block">
          <span><Palette size={15} /> Appearance</span>
          <div className="bank-segment" role="radiogroup" aria-label="Appearance">
            {([["light", "Light"], ["dark", "Dark"], ["system", "System"]] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={settings.theme === v}
                className={settings.theme === v ? "is-active" : ""}
                onClick={() => { onChange({ theme: v }); notify(`Appearance set to ${label}.`); }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Data */}
      <section id="settings-data" className="bank-control-group bank-control-group-lost">
        <h3><Trash2 size={16} /> Account data</h3>
        <p className="bank-form-intro">Reset this app’s displayed balances, notes, card controls, Zelle® activity and preferences to their defaults.</p>
        <button type="button" className="bank-secondary-button" onClick={onReset}><Trash2 size={15} /> Reset app data</button>
        <a href="tel:877-483-6811" className="bank-text-button bank-mt-sm">Call Bravera: 877-483-6811</a>
      </section>
      <BankNotice>Settings are saved to your profile.</BankNotice>
      </div>
    </div>
  );
}
