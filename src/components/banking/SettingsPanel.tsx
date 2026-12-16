import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft, BellRing, Check, ChevronRight, CircleAlert, FileText, Info,
  Lock, LogOut, Mail, Plane, Plus, ShieldCheck, Trash2,
} from "lucide-react";
import {
  CARDS,
  DEFAULT_CARD_SETTINGS,
  MOBILE_ASSETS,
  type Account,
  type AppSettings,
  type CardSettings,
} from "../../data/mobileBanking";

type SettingsSubpage = "device" | "security" | "alerts" | "travel" | "feedback" | "agreements" | "version" | "reset" | "remove";

type SettingsPanelProps = {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  firstName: string;
  onReset: () => void | Promise<void>;
  onPasscode: () => void;
  notify: (message: string) => void;
  onOpenProfile: () => void;
  onRemoveProfile: () => void;
  previewMode?: boolean;
  accounts: Account[];
  cardPrefs: Record<string, CardSettings>;
  onChangeCard: (cardId: string, patch: Partial<CardSettings>) => void;
  onOpenAccounts: () => void;
  onAddAccount: () => void;
  onVerifyDevice: (pin: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<void>;
  onSendFeedback: (message: string) => Promise<void>;
};

function SettingsToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="bank-settings-control-row">
      <span className="bank-settings-control-copy">
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        className={`bank-settings-switch ${checked ? "is-on" : ""}`}
        onClick={onChange}
      >
        <span />
      </button>
    </div>
  );
}

function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bank-settings-detail-card">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function SettingsPanel({
  settings,
  onChange,
  firstName,
  onReset,
  onPasscode,
  notify,
  onOpenProfile,
  onRemoveProfile,
  previewMode = false,
  accounts,
  cardPrefs,
  onChangeCard,
  onOpenAccounts,
  onAddAccount,
  onVerifyDevice,
  onChangePassword,
  onChangePin,
  onSendFeedback,
}: SettingsPanelProps) {
  const [subpage, setSubpage] = useState<SettingsSubpage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinStatus, setPinStatus] = useState("");
  const [devicePin, setDevicePin] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [feedback, setFeedback] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [destination, setDestination] = useState("");
  const [travelStart, setTravelStart] = useState(today);
  const [travelEnd, setTravelEnd] = useState(today);
  const [largePurchaseThreshold, setLargePurchaseThreshold] = useState(String(settings.largePurchaseThreshold));
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState(String(settings.lowBalanceThreshold));
  const [versionCopied, setVersionCopied] = useState(false);

  useEffect(() => setLargePurchaseThreshold(String(settings.largePurchaseThreshold)), [settings.largePurchaseThreshold]);
  useEffect(() => setLowBalanceThreshold(String(settings.lowBalanceThreshold)), [settings.lowBalanceThreshold]);

  const openSubpage = (next: SettingsSubpage) => {
    setError("");
    setStatus("");
    setPasswordError("");
    setPasswordStatus("");
    setPinError("");
    setPinStatus("");
    setSubpage(next);
  };
  const closeSubpage = () => {
    setError("");
    setStatus("");
    setPasswordError("");
    setPasswordStatus("");
    setPinError("");
    setPinStatus("");
    setDevicePin("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setFeedback("");
    setSubpage(null);
  };
  const submit = (callback: () => Promise<void>, successMessage: string) => async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setStatus("");
    setBusy(true);
    try {
      await callback();
      setStatus(successMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't complete that request. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const updateThreshold = (key: "largePurchaseThreshold" | "lowBalanceThreshold", raw: string) => {
    if (key === "largePurchaseThreshold") setLargePurchaseThreshold(raw);
    else setLowBalanceThreshold(raw);
    const amount = Number(raw);
    if (Number.isInteger(amount) && amount >= 1 && amount <= 50_000) {
      if (key === "largePurchaseThreshold") onChange({ largePurchaseThreshold: amount });
      else onChange({ lowBalanceThreshold: amount });
    }
  };
  const normalizeThreshold = (key: "largePurchaseThreshold" | "lowBalanceThreshold", raw: string) => {
    const parsed = Number(raw);
    const amount = Number.isFinite(parsed) ? Math.min(50_000, Math.max(1, Math.round(parsed))) : 1;
    const normalized = String(amount);
    if (key === "largePurchaseThreshold") {
      setLargePurchaseThreshold(normalized);
      onChange({ largePurchaseThreshold: amount });
    } else {
      setLowBalanceThreshold(normalized);
      onChange({ lowBalanceThreshold: amount });
    }
  };

  const deviceVerified = Boolean(settings.deviceVerified);
  const settingsCard = CARDS[0];
  const activeCardPrefs = cardPrefs[settingsCard.id] ?? DEFAULT_CARD_SETTINGS[settingsCard.id];
  const activeTravelNotices = activeCardPrefs.travelNotices ?? [];

  const renderSubpage = () => {
    if (!subpage) return null;
    const pageTitles: Record<SettingsSubpage, string> = {
      device: "Verify this device",
      security: "Security",
      alerts: "Alerts",
      travel: "Travel notices",
      feedback: "Send feedback",
      agreements: "User agreements",
      version: "Version info",
      reset: "Reset cached data",
      remove: "Remove profile",
    };
    const header = (
      <div className="bank-settings-subpage-header">
        <button type="button" className="bank-settings-back" onClick={closeSubpage}>
          <ArrowLeft size={18} />
          <span>Settings</span>
        </button>
        <h2>{pageTitles[subpage]}</h2>
      </div>
    );

    let content: ReactNode = null;
    if (subpage === "device") {
      content = (
        <div className="bank-settings-subpage-content">
          {deviceVerified ? (
            <SettingsCard title="This device is verified">
              <p className="bank-settings-detail-copy">This browser was verified after entering your account PIN. Verification is stored on this device.</p>
              {status && <p className="bank-settings-success" role="status">{status}</p>}
              <button type="button" className="bank-secondary-button" onClick={() => { onChange({ deviceVerified: false }); notify("Device verification removed from this browser."); closeSubpage(); }}>
                Remove device verification
              </button>
            </SettingsCard>
          ) : (
            <SettingsCard title="Confirm it’s you">
              <p className="bank-settings-detail-copy">Re-enter your four-digit banking PIN to verify this browser. The PIN is checked by your signed-in banking session and is never saved in the settings.</p>
              {previewMode && <p className="bank-settings-demo-note">Demo preview PIN: 1234. This preview verification is local to this browser.</p>}
              <form className="bank-settings-form" onSubmit={submit(async () => {
                await onVerifyDevice(devicePin);
                onChange({ deviceVerified: true });
                setDevicePin("");
                notify("This browser has been verified.");
              }, "Device verified.")}>
                <label htmlFor="settings-device-pin">Four-digit PIN</label>
                <input id="settings-device-pin" type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} minLength={4} value={devicePin} onChange={(event) => setDevicePin(event.target.value.replace(/\D/g, "").slice(0, 4))} required />
                {error && <p className="bank-settings-error" role="alert">{error}</p>}
                {status && <p className="bank-settings-success" role="status">{status}</p>}
                <button type="submit" className="bank-primary-button" disabled={busy || devicePin.length !== 4}>{busy ? "Verifying…" : "Verify this device"}</button>
              </form>
            </SettingsCard>
          )}
        </div>
      );
    } else if (subpage === "security") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Session security">
            <label className="bank-settings-field" htmlFor="settings-auto-lock">
              <span>Auto-lock after inactivity</span>
              <select id="settings-auto-lock" value={settings.autoLock} onChange={(event) => onChange({ autoLock: event.target.value as AppSettings["autoLock"] })}>
                <option value="1">1 minute</option>
                <option value="5">5 minutes</option>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
              </select>
            </label>
            <SettingsToggle
              label="Biometric unlock preference"
              description="Saved as a preference. This web version does not launch Face ID or fingerprint prompts."
              checked={settings.biometricUnlock}
              onChange={() => onChange({ biometricUnlock: !settings.biometricUnlock })}
            />
            <button type="button" className="bank-secondary-button" onClick={onPasscode}>
              <Lock size={17} /> Lock banking session now
            </button>
          </SettingsCard>

          <SettingsCard title="Change password">
            {previewMode ? (
              <p className="bank-settings-detail-copy">Password changes are disabled in the development preview. Sign in to your own banking profile to update your password.</p>
            ) : (
              <form className="bank-settings-form" onSubmit={async (event) => {
                event.preventDefault(); setPasswordError(""); setPasswordStatus(""); setBusy(true);
                try {
                  if (newPassword !== confirmPassword) throw new Error("The new passwords do not match.");
                  await onChangePassword(currentPassword, newPassword);
                  setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
                  setPasswordStatus("Password changed. Use your new password the next time you sign in.");
                } catch (err) {
                  setPasswordError(err instanceof Error ? err.message : "We couldn't update your password. Please try again.");
                } finally { setBusy(false); }
              }}>
                <label htmlFor="settings-current-password">Current password</label>
                <input id="settings-current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
                <label htmlFor="settings-new-password">New password</label>
                <input id="settings-new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
                <label htmlFor="settings-confirm-password">Confirm new password</label>
                <input id="settings-confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
                {passwordError && <p className="bank-settings-error" role="alert">{passwordError}</p>}
                {passwordStatus && <p className="bank-settings-success" role="status">{passwordStatus}</p>}
                <button type="submit" className="bank-primary-button" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
              </form>
            )}
          </SettingsCard>

          <SettingsCard title="Change PIN">
            {previewMode ? (
              <p className="bank-settings-detail-copy">PIN changes are disabled in the development preview so the shared demo account stays unchanged. Sign in to your own banking profile to update your PIN.</p>
            ) : (
              <form className="bank-settings-form" onSubmit={async (event) => {
                event.preventDefault(); setPinError(""); setPinStatus(""); setBusy(true);
                try {
                  if (newPin !== confirmPin) throw new Error("The new PINs do not match.");
                  if (newPin === currentPin) throw new Error("Choose a new PIN that differs from your current PIN.");
                  await onChangePin(currentPin, newPin);
                  setCurrentPin(""); setNewPin(""); setConfirmPin("");
                  setPinStatus("PIN changed. Enter your new PIN to unlock banking.");
                } catch (err) {
                  setPinError(err instanceof Error ? err.message : "We couldn't update your PIN. Please try again.");
                } finally { setBusy(false); }
              }}>
                <label htmlFor="settings-current-pin">Current four-digit PIN</label>
                <input id="settings-current-pin" type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} value={currentPin} onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, "").slice(0, 4))} required />
                <label htmlFor="settings-new-pin">New four-digit PIN</label>
                <input id="settings-new-pin" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={newPin} onChange={(event) => setNewPin(event.target.value.replace(/\D/g, "").slice(0, 4))} required />
                <label htmlFor="settings-confirm-pin">Confirm new PIN</label>
                <input id="settings-confirm-pin" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4))} required />
                {pinError && <p className="bank-settings-error" role="alert">{pinError}</p>}
                {pinStatus && <p className="bank-settings-success" role="status">{pinStatus}</p>}
                <p className="bank-settings-detail-copy">For your security, changing your PIN locks all active banking sessions.</p>
                <button type="submit" className="bank-primary-button" disabled={busy || currentPin.length !== 4 || newPin.length !== 4 || confirmPin.length !== 4}>{busy ? "Updating…" : "Update PIN"}</button>
              </form>
            )}
          </SettingsCard>
        </div>
      );
    } else if (subpage === "alerts") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Account alerts">
            <SettingsToggle label="Payment and transfer alerts" description="Includes incoming Zelle® payments." checked={settings.txAlerts} onChange={() => onChange({ txAlerts: !settings.txAlerts })} />
            <SettingsToggle label="Large purchase alerts" checked={settings.largePurchaseAlert} onChange={() => onChange({ largePurchaseAlert: !settings.largePurchaseAlert })} />
            {settings.largePurchaseAlert && <label className="bank-settings-field" htmlFor="settings-large-purchase"><span>Alert at or above</span><span className="bank-settings-money-field"><b>$</b><input id="settings-large-purchase" type="number" inputMode="decimal" min="1" max="50000" step="1" value={largePurchaseThreshold} onChange={(event) => updateThreshold("largePurchaseThreshold", event.target.value)} onBlur={() => normalizeThreshold("largePurchaseThreshold", largePurchaseThreshold)} /></span></label>}
            <SettingsToggle label="Low balance alerts" checked={settings.lowBalanceAlert} onChange={() => onChange({ lowBalanceAlert: !settings.lowBalanceAlert })} />
            {settings.lowBalanceAlert && <label className="bank-settings-field" htmlFor="settings-low-balance"><span>Alert below</span><span className="bank-settings-money-field"><b>$</b><input id="settings-low-balance" type="number" inputMode="decimal" min="1" max="50000" step="1" value={lowBalanceThreshold} onChange={(event) => updateThreshold("lowBalanceThreshold", event.target.value)} onBlur={() => normalizeThreshold("lowBalanceThreshold", lowBalanceThreshold)} /></span></label>}
            <SettingsToggle label="Payment reminders" checked={settings.paymentReminders} onChange={() => onChange({ paymentReminders: !settings.paymentReminders })} />
            <SettingsToggle label="Deposit alerts" checked={settings.depositAlerts} onChange={() => onChange({ depositAlerts: !settings.depositAlerts })} />
            <SettingsToggle label="Security alerts" checked={settings.securityAlerts} description="Card activity and protection notices." onChange={() => onChange({ securityAlerts: !settings.securityAlerts })} />
          </SettingsCard>
          <SettingsCard title="Account preferences">
            <label className="bank-settings-field" htmlFor="settings-default-account">
              <span>Default account</span>
              <select id="settings-default-account" value={accounts.some((item) => item.id === settings.defaultAccountId) ? settings.defaultAccountId : (accounts[0]?.id ?? "")} onChange={(event) => onChange({ defaultAccountId: event.target.value })}>
                {accounts.map((item) => <option key={item.id} value={item.id}>{item.name} ···· {item.number}</option>)}
              </select>
            </label>
            <label className="bank-settings-field" htmlFor="settings-statements">
              <span>Statement delivery preference</span>
              <select id="settings-statements" value={settings.statements} onChange={(event) => onChange({ statements: event.target.value as AppSettings["statements"] })}>
                <option value="electronic">Electronic statements</option>
                <option value="paper">Paper statements</option>
              </select>
            </label>
            <p className="bank-settings-detail-copy">These preferences are saved on this device. Electronic statement enrollment can be managed separately from eStatements.</p>
          </SettingsCard>
        </div>
      );
    } else if (subpage === "travel") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title={`Travel notices · ${settingsCard.label}`}>
            <p className="bank-settings-detail-copy">Add a travel destination and dates for card ending in {settingsCard.last4}. These demo notices are saved on this device and do not contact the card network.</p>
            {activeTravelNotices.length > 0 ? (
              <div className="bank-settings-travel-list">
                {activeTravelNotices.map((notice) => (
                  <div className="bank-settings-travel-item" key={notice.id}>
                    <div><strong>{notice.destination}</strong><small>{notice.start} – {notice.end}</small></div>
                    <button type="button" className="bank-settings-delete" aria-label={`Remove travel notice for ${notice.destination}`} onClick={() => { onChangeCard(settingsCard.id, { travelNotices: activeTravelNotices.filter((item) => item.id !== notice.id) }); notify(`Travel notice for ${notice.destination} removed.`); }}><Trash2 size={17} /></button>
                  </div>
                ))}
              </div>
            ) : <p className="bank-settings-empty">No travel notices have been added.</p>}
            <form className="bank-settings-form" onSubmit={(event) => {
              event.preventDefault();
              setError(""); setStatus("");
              if (!destination.trim()) { setError("Enter a travel destination."); return; }
              if (travelEnd < travelStart || travelStart < today) { setError("Choose valid travel dates that start today or later and end after they begin."); return; }
              const notice = { id: `travel-${crypto.randomUUID()}`, destination: destination.trim(), start: travelStart, end: travelEnd };
              onChangeCard(settingsCard.id, { travelNotices: [...activeTravelNotices, notice] });
              setDestination(""); setTravelStart(today); setTravelEnd(today);
              setStatus("Travel notice saved on this device.");
              notify(`Travel notice saved for ${settingsCard.label}.`);
            }}>
              <label htmlFor="settings-travel-destination">Destination</label>
              <input id="settings-travel-destination" value={destination} onChange={(event) => setDestination(event.target.value)} maxLength={80} required placeholder="City, state or country" />
              <div className="bank-settings-date-grid">
                <label htmlFor="settings-travel-start">Start date<input id="settings-travel-start" type="date" min={today} value={travelStart} onChange={(event) => setTravelStart(event.target.value)} required /></label>
                <label htmlFor="settings-travel-end">End date<input id="settings-travel-end" type="date" min={travelStart || today} value={travelEnd} onChange={(event) => setTravelEnd(event.target.value)} required /></label>
              </div>
              {error && <p className="bank-settings-error" role="alert">{error}</p>}
              {status && <p className="bank-settings-success" role="status">{status}</p>}
              <button type="submit" className="bank-primary-button">Save travel notice</button>
            </form>
          </SettingsCard>
        </div>
      );
    } else if (subpage === "feedback") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Tell us how we can help">
            <p className="bank-settings-detail-copy">Send a message to Bravera support. Do not include passwords, PINs, full account numbers or other sensitive credentials.</p>
            <form className="bank-settings-form" onSubmit={submit(async () => {
              const message = feedback.trim();
              if (message.length < 5) throw new Error("Enter at least five characters of feedback.");
              await onSendFeedback(message);
              setFeedback("");
            }, previewMode ? "Feedback saved for this local preview only; it was not sent to the bank." : "Feedback sent to Bravera support.")}>
              <label htmlFor="settings-feedback-message">Your feedback</label>
              <textarea id="settings-feedback-message" value={feedback} onChange={(event) => setFeedback(event.target.value)} minLength={5} maxLength={4000} rows={6} required placeholder="Type your message" />
              {error && <p className="bank-settings-error" role="alert">{error}</p>}
              {status && <p className="bank-settings-success" role="status">{status}</p>}
              <button type="submit" className="bank-primary-button" disabled={busy || feedback.trim().length < 5}>{busy ? "Sending…" : "Send feedback"}</button>
            </form>
          </SettingsCard>
        </div>
      );
    } else if (subpage === "agreements") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Legal information">
            <p className="bank-settings-detail-copy">Review Bravera’s public terms and security information. Account-specific agreements may differ from these website disclosures.</p>
            <a className="bank-settings-link" href="/#/terms-of-service" target="_blank" rel="noreferrer"><FileText size={18} /> Terms of service <ChevronRight size={18} /></a>
            <a className="bank-settings-link" href="/#/security-and-fraud-resources" target="_blank" rel="noreferrer"><ShieldCheck size={18} /> Privacy & security resources <ChevronRight size={18} /></a>
            <p className="bank-settings-detail-copy">For copies of your signed account agreements, contact Bravera support or visit a branch.</p>
          </SettingsCard>
        </div>
      );
    } else if (subpage === "version") {
      const build = import.meta.env.DEV ? "Development preview" : `Web banking · ${import.meta.env.MODE}`;
      const platform = typeof navigator === "undefined" ? "Web browser" : navigator.platform || "Web browser";
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Bravera Online Banking">
            <dl className="bank-settings-version-list">
              <div><dt>Version</dt><dd>Web banking</dd></div>
              <div><dt>Build</dt><dd>{build}</dd></div>
              <div><dt>Platform</dt><dd>{platform}</dd></div>
            </dl>
            <button type="button" className="bank-secondary-button" onClick={async () => {
              const details = `Bravera Online Banking\n${build}\n${platform}`;
              try { await navigator.clipboard.writeText(details); setVersionCopied(true); notify("Version information copied."); }
              catch { setStatus(details); }
            }}><Check size={17} /> {versionCopied ? "Version info copied" : "Copy version info"}</button>
            {status && <p className="bank-settings-success" role="status">{status}</p>}
          </SettingsCard>
        </div>
      );
    } else if (subpage === "reset") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Clear this browser’s banking cache?">
            <p className="bank-settings-detail-copy">This resets local app preferences and cached demo data, then reloads available account information. It does not close your account, change your credentials or delete bank records.</p>
            {error && <p className="bank-settings-error" role="alert">{error}</p>}
            <div className="bank-settings-action-row">
              <button type="button" className="bank-secondary-button" onClick={closeSubpage} disabled={busy}>Cancel</button>
              <button type="button" className="bank-primary-button" onClick={async () => {
                setBusy(true); setError("");
                try { await onReset(); closeSubpage(); }
                catch (err) { setError(err instanceof Error ? err.message : "Unable to clear cached data."); }
                finally { setBusy(false); }
              }} disabled={busy}>{busy ? "Resetting…" : "Reset cached data"}</button>
            </div>
          </SettingsCard>
        </div>
      );
    } else if (subpage === "remove") {
      content = (
        <div className="bank-settings-subpage-content">
          <SettingsCard title="Remove this profile from this browser?">
            {previewMode ? (
              <>
                <p className="bank-settings-detail-copy">Profile removal is disabled in the development preview. Sign out from your own banking profile to remove its saved browser data.</p>
                <button type="button" className="bank-secondary-button" onClick={closeSubpage}>Back to settings</button>
              </>
            ) : (
              <>
                <p className="bank-settings-detail-copy">You’ll be signed out and this browser’s saved profile data will be removed. This does not close your bank account or delete server records.</p>
                {error && <p className="bank-settings-error" role="alert">{error}</p>}
                <div className="bank-settings-action-row">
                  <button type="button" className="bank-secondary-button" onClick={closeSubpage} disabled={busy}>Cancel</button>
                  <button type="button" className="bank-settings-danger-button" onClick={() => { setBusy(true); onRemoveProfile(); }} disabled={busy}>{busy ? "Signing out…" : "Remove profile and sign out"}</button>
                </div>
              </>
            )}
          </SettingsCard>
        </div>
      );
    }

    return <div className="bank-settings-detail">{header}{content}</div>;
  };

  return (
    <div className={`bank-settings-screen ${subpage ? "bank-settings-screen-detail" : ""}`}>
      {subpage ? renderSubpage() : <>
        <div className={`bank-settings-warning ${deviceVerified ? "is-verified" : ""}`}>
          {deviceVerified ? <ShieldCheck size={22} className="bank-settings-warning-icon" /> : <CircleAlert size={22} className="bank-settings-warning-icon" />}
          <div>
            <strong>{deviceVerified ? "This device is verified" : "This device is unverified"}</strong>
            <p>{deviceVerified ? "This browser was verified with your banking PIN." : "For your security, this device is blocked from performing certain actions until it's been verified."}</p>
            <button type="button" className="bank-settings-verify" onClick={() => openSubpage("device")}>
              {deviceVerified ? "Manage device verification" : "Verify this device"}
            </button>
          </div>
        </div>

        <button type="button" className="bank-settings-profile-row" onClick={onOpenProfile}>
          <span className="bank-avatar-initials">{firstName.slice(0, 1)}C</span>
          <span className="bank-settings-profile-text">
            <strong>{firstName} Carrillo</strong>
            <small>(701) 937-0199</small>
          </span>
          <ChevronRight size={20} />
        </button>

        <div className="bank-settings-group">
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("security")}>
            <span className="bank-settings-icon bank-settings-icon-grey"><Lock size={20} /></span>
            <span>Security</span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" aria-label="Manage alert preferences" onClick={() => openSubpage("alerts")}>
            <span className="bank-settings-icon bank-settings-icon-red"><BellRing size={20} /></span>
            <span>Alerts</span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("travel")}>
            <span className="bank-settings-icon bank-settings-icon-orange"><Plane size={20} /></span>
            <span>Travel notices</span>
            <ChevronRight size={20} />
          </button>
        </div>

        <h3 className="bank-settings-section-label">Accounts</h3>
        <div className="bank-settings-group bank-settings-group-accounts">
          <button type="button" className="bank-settings-row" onClick={onOpenAccounts}>
            <img src={MOBILE_ASSETS.menuLogo} alt="" className="bank-settings-logo-icon" />
            <span>Bravera Bank</span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" onClick={onAddAccount}>
            <span className="bank-settings-icon bank-settings-icon-grey"><Plus size={20} /></span>
            <span className="bank-settings-row-text">
              <strong>Add account</strong>
              <small>Add an account</small>
            </span>
            <ChevronRight size={20} />
          </button>
        </div>

        <div className="bank-settings-group bank-settings-group-compact">
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("feedback")}>
            <span className="bank-settings-icon bank-settings-icon-blue"><Mail size={20} /></span>
            <span>Send feedback</span>
            <ChevronRight size={20} />
          </button>
        </div>

        <div className="bank-settings-group">
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("agreements")}>
            <span className="bank-settings-icon bank-settings-icon-blue"><FileText size={20} /></span>
            <span>User agreements</span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("version")}>
            <span className="bank-settings-icon bank-settings-icon-green"><Info size={20} /></span>
            <span>Version info</span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("reset")}>
            <span className="bank-settings-icon bank-settings-icon-grey"><Trash2 size={20} /></span>
            <span className="bank-settings-row-text">
              <strong>Reset cached data</strong>
              <small>Clears local cache and refreshes data from the server.</small>
            </span>
            <ChevronRight size={20} />
          </button>
          <button type="button" className="bank-settings-row" onClick={() => openSubpage("remove")}>
            <span className="bank-settings-icon bank-settings-icon-grey"><LogOut size={20} /></span>
            <span className="bank-settings-row-text">
              <strong>Remove profile</strong>
              <small>Signs out and removes this browser’s saved profile.</small>
            </span>
            <ChevronRight size={20} />
          </button>
        </div>
      </>}
    </div>
  );
}
