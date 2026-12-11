import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  BellRing,
  Check,
  ChevronRight,
  CreditCard,
  Globe2,
  LockOpen,
  MapPin,
  Nfc,
  Plus,
  ShieldCheck,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  UserCheck,
  Wallet2,
} from "lucide-react";
import {
  ACCOUNT_BY_ID,
  CARDS,
  MOBILE_ASSETS,
  dateLabel,
  type CardSettings,
  type TravelNotice,
  type Account,
} from "../../data/mobileBanking";
import { BankNotice } from "./NativeUi";

function SwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled,
  icon: Icon,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  icon?: typeof BellRing;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="bank-switch-row bank-control-row"
      onClick={() => onChange(!checked)}
    >
      <span className="bank-control-text">
        {Icon && <Icon size={17} className="bank-control-icon" />}
        <span>
          <strong>{label}</strong>
          {description && <small>{description}</small>}
        </span>
      </span>
      <span className={`bank-switch-pill ${checked ? "is-on" : ""}`}>
        <span />
      </span>
    </button>
  );
}

export function CardManagement({
  prefs,
  cards,
  accounts,
  holderName,
  initialCardId,
  onChange,
  onReorder,
  notify,
  compact = false,
}: {
  prefs: Record<string, CardSettings>;
  cards: typeof CARDS;
  accounts: Account[];
  holderName: string;
  initialCardId?: string;
  onChange: (cardId: string, patch: Partial<CardSettings>) => void;
  onReorder: (cardId: string) => Promise<string>;
  notify: (message: string) => void;
  compact?: boolean;
}) {
  const [cardId, setCardId] = useState(
    cards.some((c) => c.id === initialCardId) ? initialCardId! : cards[0].id,
  );
  const card = cards.find((c) => c.id === cardId) || cards[0];
  const s = prefs[card.id] || { on: true, contactless: true, alerts: true, international: false, online: true, atm: true, wallet: false, perTransactionLimit: 500, monthlyLimit: 3000, parentalControls: false, parentalWeeklyCap: 100, travelNotices: [], reportedLost: false };
  const account = accounts.find((item) => item.id === card.accountId) || ACCOUNT_BY_ID[card.accountId];

  const [perTx, setPerTx] = useState(String(s.perTransactionLimit));
  const [monthly, setMonthly] = useState(String(s.monthlyLimit));
  const [weeklyCap, setWeeklyCap] = useState(String(s.parentalWeeklyCap));
  const [dest, setDest] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  const [confirmLost, setConfirmLost] = useState(false);
  const [reissuing, setReissuing] = useState(false);

  const selectCard = (id: string) => {
    setCardId(id);
    const n = prefs[id];
    setPerTx(String(n.perTransactionLimit));
    setMonthly(String(n.monthlyLimit));
    setWeeklyCap(String(n.parentalWeeklyCap));
    setError("");
    setConfirmLost(false);
  };

  const saveLimits = (event: FormEvent) => {
    event.preventDefault();
    const p = Math.round(Number(perTx) * 100) / 100;
    const m = Math.round(Number(monthly) * 100) / 100;
    if (!(p > 0) || !(m > 0)) return setError("Spending limits must be greater than $0.00.");
    if (p > m) return setError("The per-transaction limit cannot exceed the monthly limit.");
    onChange(card.id, { perTransactionLimit: p, monthlyLimit: m });
    setError("");
    notify(`${card.label} ••${card.last4} limits updated.`);
  };

  const saveWeeklyCap = () => {
    const w = Math.round(Number(weeklyCap) * 100) / 100;
    if (!(w > 0)) return setError("Weekly cap must be greater than $0.00.");
    onChange(card.id, { parentalWeeklyCap: w });
    setError("");
    notify("Parental monitoring weekly cap saved.");
  };

  const addTravel = (event: FormEvent) => {
    event.preventDefault();
    if (!dest.trim()) return setError("Enter a destination for the travel notice.");
    if (!start || !end) return setError("Choose travel start and end dates.");
    if (end < start) return setError("The return date must be on or after the departure date.");
    const notice: TravelNotice = {
      id: `travel-${crypto.randomUUID()}`,
      destination: dest.trim().slice(0, 40),
      start,
      end,
    };
    onChange(card.id, { travelNotices: [...s.travelNotices, notice] });
    setDest(""); setStart(""); setEnd(""); setError("");
    notify(`Travel notice added for ${notice.destination}.`);
  };

  const removeTravel = (id: string) => {
    onChange(card.id, { travelNotices: s.travelNotices.filter((t) => t.id !== id) });
    notify("Travel notice removed.");
  };

  const reportLost = () => {
    onChange(card.id, { reportedLost: true, on: false });
    setConfirmLost(false);
    notify(`Card ••${card.last4} locked and reported lost. A replacement has been ordered.`);
  };

  const replaceCard = () => {
    onChange(card.id, { reportedLost: false, on: true });
    notify("Replacement card activated.");
  };

  const reorderCard = async () => {
    if (!window.confirm(`Request a simulated replacement for card ending ${card.last4}? The current card will be turned off.`)) return;
    setReissuing(true);
    try {
      const replacementId = await onReorder(card.id);
      setCardId(replacementId);
      setConfirmLost(false);
      notify("Replacement card created in the Bravera demo environment. No physical card was ordered.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Card replacement could not be requested.");
    } finally {
      setReissuing(false);
    }
  };

  const status = s.reportedLost ? "Reported lost" : s.on ? "Active" : "Locked";

  return (
    <div className={`bank-card-mgmt ${compact ? "is-compact" : ""}`}>
      <div className="bank-card-mgmt-side">
      <div className="bank-chip-row bank-card-selector" role="tablist" aria-label="Choose a card">
        {cards.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === card.id}
            className={`bank-chip ${c.id === card.id ? "is-selected" : ""}`}
            onClick={() => selectCard(c.id)}
          >
            {c.label} ••{c.last4}
          </button>
        ))}
      </div>

      <div className="bank-card-mobile-overview">
        <div><strong>{holderName.toUpperCase()}</strong><small>•••• •••• •••• {card.last4}, <span>{status}</span></small><em>{account?.name ?? card.label} (x{account?.number ?? card.last4})</em></div>
        <button type="button" role="switch" aria-checked={s.on} aria-label="Card active" className={`bank-card-mobile-switch ${s.on ? "is-on" : ""}`} onClick={() => { if (s.reportedLost) return; onChange(card.id, { on: !s.on }); notify(!s.on ? "Card turned on." : "Card turned off."); }}><span /></button>
      </div>
      {/* Card visual */}
      <div className={`bank-card-visual ${!s.on ? "is-locked" : ""}`} aria-label={`${card.product} ending in ${card.last4}, ${status}`}>
        <div className="bank-card-visual-top">
          <span className="bank-card-visual-brand">
            <img src={MOBILE_ASSETS.logoWhite} alt="Bravera Bank" className="bank-card-visual-logo" />
          </span>
          <span className="bank-card-visual-network">{card.network}</span>
        </div>
        <div className="bank-card-visual-chip" aria-hidden="true" />
        <div className="bank-card-visual-number">•••• •••• •••• {card.last4}</div>
        <div className="bank-card-visual-bottom">
          <div>
            <span>Cardholder</span>
            <strong>{holderName}</strong>
          </div>
          <div>
            <span>Expires</span>
            <strong>{card.expires}</strong>
          </div>
          <span className={`bank-card-status ${s.on ? "" : "is-frozen"}`}>{status}</span>
        </div>
        {!s.on && (
          <div className="bank-card-visual-overlay">
            <LockOpen size={22} />
            <strong>{s.reportedLost ? "Reported lost" : "Card turned off"}</strong>
            <span>New purchases and ATM withdrawals are blocked.</span>
          </div>
        )}
      </div>
      <p className="bank-field-help bank-card-visual-meta">
        {card.product} • Linked to {account?.name ?? card.label} x{account?.number ?? card.last4}
      </p>
      </div>
      <div className="bank-card-mgmt-main">

      <section className="bank-card-services" aria-label="Card services">
        <h3>Card services</h3>
        <button type="button" className="bank-card-service-row" onClick={() => document.getElementById("card-alerts")?.scrollIntoView({ behavior: "smooth", block: "start" })}><ShieldCheck size={23} /><span>Alerts and protections</span><ChevronRight size={18} /></button>
        <button type="button" className="bank-card-service-row" onClick={() => { setConfirmLost(true); document.getElementById("card-lost")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}><ShieldAlert size={23} /><span>Report lost/stolen</span><ChevronRight size={18} /></button>
        <button type="button" className="bank-card-service-row" disabled={reissuing} onClick={() => void reorderCard()}><CreditCard size={23} /><span>{reissuing ? "Requesting replacement…" : "Reorder card"}</span><ChevronRight size={18} /></button>
        <button type="button" className="bank-card-service-row" disabled={!s.reportedLost} onClick={replaceCard}><LockOpen size={23} /><span>Activate new card</span><ChevronRight size={18} /></button>
      </section>

      {/* Activation */}
      <div className="bank-control-group">
        <h3>Card activation</h3>
        <p className="bank-form-intro">
          Turn your card on and off anytime. Turning it off blocks new purchases
          and ATM withdrawals; you can unlock it at any time.
        </p>
        <SwitchRow
          label="Card activation"
          description={s.on ? "Card is ON and ready to use" : "Card is OFF — purchases blocked"}
          checked={s.on}
          icon={CreditCard}
          onChange={(next) => {
            if (s.reportedLost && next) return setError("This card was reported lost. Order a replacement below to reactivate.");
            setError("");
            onChange(card.id, { on: next });
            notify(next ? `Card ••${card.last4} turned on.` : `Card ••${card.last4} turned off.`);
          }}
        />
      </div>

      {/* Controls from Bravera's real card management list */}
      <div className="bank-control-group" id="card-alerts">
        <h3>Card controls</h3>
        <SwitchRow label="Contactless payments (Tap to Pay)" checked={s.contactless} icon={Nfc} onChange={(v) => { onChange(card.id, { contactless: v }); notify(v ? "Tap to Pay enabled." : "Tap to Pay disabled."); }} />
        <SwitchRow label="Instant alerts on transactions" description="Push notification for every authorized transaction" checked={s.alerts} icon={BellRing} onChange={(v) => { onChange(card.id, { alerts: v }); notify(v ? "Instant transaction alerts on." : "Instant transaction alerts off."); }} />
        <SwitchRow label="International transactions" description="Allow use outside the United States" checked={s.international} icon={Globe2} onChange={(v) => { onChange(card.id, { international: v }); notify(v ? "International use allowed." : "International use blocked."); }} />
        <SwitchRow label="Online purchases" checked={s.online} icon={ShoppingBag} onChange={(v) => { onChange(card.id, { online: v }); notify(v ? "Online purchases allowed." : "Online purchases blocked."); }} />
        <SwitchRow label="ATM withdrawals" checked={s.atm} icon={Wallet2} onChange={(v) => { onChange(card.id, { atm: v }); notify(v ? "ATM withdrawals allowed." : "ATM withdrawals blocked."); }} />
      </div>

      {/* Spending limits */}
      <form className="bank-control-group" onSubmit={saveLimits}>
        <h3>Transaction spending limits</h3>
        <div className="bank-form-grid">
          <div>
            <label htmlFor="card-limit-per">Per transaction</label>
            <div className="bank-amount-field">
              <span>$</span>
              <input id="card-limit-per" type="number" inputMode="decimal" min="0.01" step="0.01" value={perTx} onChange={(e) => setPerTx(e.target.value)} required />
            </div>
          </div>
          <div>
            <label htmlFor="card-limit-monthly">Monthly</label>
            <div className="bank-amount-field">
              <span>$</span>
              <input id="card-limit-monthly" type="number" inputMode="decimal" min="0.01" step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} required />
            </div>
          </div>
        </div>
        <button type="submit" className="bank-secondary-button">Save limits</button>
      </form>

      {/* Travel alerts */}
      <form className="bank-control-group" onSubmit={addTravel}>
        <h3>Travel alerts</h3>
        <p className="bank-form-intro">Let us know when you travel so your card keeps working away from home.</p>
        {s.travelNotices.length === 0 && <p className="bank-no-similar">No travel notices on this card.</p>}
        {s.travelNotices.map((t) => (
          <div className="bank-travel-item" key={t.id}>
            <MapPin size={16} />
            <span>
              <strong>{t.destination}</strong>
              <small>{dateLabel(t.start, "full")} – {dateLabel(t.end, "full")}</small>
            </span>
            <button type="button" className="bank-icon-button" aria-label={`Remove travel notice for ${t.destination}`} onClick={() => removeTravel(t.id)}>
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <label htmlFor="travel-dest">Destination</label>
        <input id="travel-dest" value={dest} onChange={(e) => { setDest(e.target.value); setError(""); }} placeholder="e.g. Montana or Germany" maxLength={40} />
        <div className="bank-form-grid">
          <div>
            <label htmlFor="travel-start">Departure</label>
            <input id="travel-start" type="date" value={start} onChange={(e) => { setStart(e.target.value); setError(""); }} />
          </div>
          <div>
            <label htmlFor="travel-end">Return</label>
            <input id="travel-end" type="date" value={end} min={start || undefined} onChange={(e) => { setEnd(e.target.value); setError(""); }} />
          </div>
        </div>
        <button type="submit" className="bank-secondary-button"><Plus size={15} /> Add travel notice</button>
      </form>

      {/* Wallets and connections */}
      <div className="bank-control-group bank-wallet-connections">
        <h3>Wallets and connections</h3>
        {s.wallet ? (
          <div className="bank-wallet-connection"><span className="bank-google-wallet-mark">G Pay</span><span><strong>Google Wallet</strong><small>Card added</small></span><Check size={18} /></div>
        ) : (
          <button type="button" className="bank-wallet-connection" disabled={!s.on} onClick={() => { onChange(card.id, { wallet: true }); notify("Card added to Google Wallet."); }}><span className="bank-google-wallet-mark">G Pay</span><span><strong>Google Wallet</strong><small>Add card to wallet</small></span><Plus size={18} /></button>
        )}
        {!s.wallet && <button type="button" className="bank-text-button bank-mt-sm" disabled={!s.on} onClick={() => { onChange(card.id, { wallet: true }); notify("Card added to Apple Wallet."); }}>Add to Apple Wallet</button>}
      </div>

      {/* Parental controls */}
      <div className="bank-control-group">
        <h3>Parental controls &amp; monitoring</h3>
        <SwitchRow label="Parental controls" description="Spending caps and monitoring notifications for a family card" checked={s.parentalControls} icon={UserCheck} onChange={(v) => { onChange(card.id, { parentalControls: v }); notify(v ? "Parental controls enabled." : "Parental controls disabled."); }} />
        {s.parentalControls && (
          <div className="bank-inline-field">
            <label htmlFor="card-weekly-cap">Weekly spending cap</label>
            <div className="bank-amount-field">
              <span>$</span>
              <input id="card-weekly-cap" type="number" inputMode="decimal" min="0.01" step="0.01" value={weeklyCap} onChange={(e) => setWeeklyCap(e.target.value)} />
            </div>
            <button type="button" className="bank-secondary-button" onClick={saveWeeklyCap}>Save cap</button>
          </div>
        )}
      </div>

      {/* Lost or stolen */}
      <div className="bank-control-group bank-control-group-lost" id="card-lost">
        <h3>Lost or stolen card?</h3>
        <p className="bank-form-intro">
          During business hours call <a href="tel:877-483-6811">877-483-6811</a> or message us in online and mobile banking. After hours, call Visa at <a href="tel:800-325-3678">800-325-3678</a> — 24 hours a day, 7 days a week.
        </p>
        {s.reportedLost ? (
          <button type="button" className="bank-primary-button" onClick={replaceCard}><ShieldCheck size={16} /> Activate replacement card</button>
        ) : confirmLost ? (
          <div className="bank-chip-row">
            <button type="button" className="bank-zelle-cancel-btn" onClick={reportLost}>Yes, report it lost or stolen</button>
            <button type="button" className="bank-chip" onClick={() => setConfirmLost(false)}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="bank-secondary-button" onClick={() => setConfirmLost(true)}>Report lost or stolen</button>
        )}
        <Link to="/digital-services/card-management" className="bank-text-button bank-mt-sm">Card Security on bravera.bank</Link>
      </div>

      {error && <p className="bank-form-error" role="alert">{error}</p>}
      <BankNotice>Use these controls to manage your card. Changes apply to this card.</BankNotice>
      </div>
    </div>
  );
}
