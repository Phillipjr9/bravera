import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import {
  CARDS,
  DEFAULT_CARD_SETTINGS,
  MOBILE_ASSETS,
  type CardSettings,
} from "../../data/mobileBanking";

export function CardManagement({
  prefs,
  initialCardId,
  onChange,
  notify,
}: {
  prefs: Record<string, CardSettings>;
  initialCardId?: string;
  onChange: (cardId: string, patch: Partial<CardSettings>) => void;
  notify: (message: string) => void;
  compact?: boolean;
}) {
  const card = CARDS.find((item) => item.id === initialCardId) ?? CARDS[0];
  const settings = prefs[card.id] ?? DEFAULT_CARD_SETTINGS[card.id];
  const [confirmLost, setConfirmLost] = useState(false);

  const toggleCard = () => {
    if (settings.reportedLost && !settings.on) {
      notify("A replacement must be activated before this card can be turned on.");
      return;
    }
    const next = !settings.on;
    onChange(card.id, { on: next });
    notify(next ? "Daily card turned on." : "Daily card turned off.");
  };

  const reportLost = () => {
    onChange(card.id, { reportedLost: true, on: false });
    setConfirmLost(false);
    notify("Card reported lost or stolen.");
  };

  return (
    <div className="bank-manage-card-content">
      <div className="bank-managed-card-summary">
        <div className="bank-managed-card-copy">
          <strong>{card.holder.toUpperCase()}</strong>
          <small>•••• •••• •••• {card.last4} <span aria-hidden="true">|</span> {settings.reportedLost ? "Reported lost" : settings.on ? "Active" : "Locked"}</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.on}
          aria-label="Card active"
          className={`bank-card-active-toggle ${settings.on ? "is-on" : ""}`}
          onClick={toggleCard}
        >
          <span />
        </button>
      </div>

      <h2 className="bank-card-services-title">Card services</h2>
      <div className="bank-card-services-list">
        <button type="button" className="bank-card-service-row" onClick={() => { const next = !settings.alerts; onChange(card.id, { alerts: next }); notify(next ? "Card alerts enabled." : "Card alerts disabled."); }}>
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.alertsAndProtections} alt="" aria-hidden="true" />
          <span>Alerts and protections</span>
          <ChevronRight size={20} />
        </button>
        <button type="button" className="bank-card-service-row" onClick={() => setConfirmLost(true)}>
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.reportLostStolen} alt="" aria-hidden="true" />
          <span>Report card lost/stolen</span>
          <ChevronRight size={20} />
        </button>
        <button type="button" className="bank-card-service-row" onClick={() => notify("A replacement Daily debit card has been requested.")}>
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.reorderCard} alt="" aria-hidden="true" />
          <span>Reorder card</span>
          <ChevronRight size={20} />
        </button>
        <button type="button" className="bank-card-service-row is-disabled" disabled>
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.activateCard} alt="" aria-hidden="true" />
          <span>Activate new card</span>
        </button>
      </div>

      {confirmLost && (
        <div className="bank-card-confirm-lost" role="alertdialog" aria-label="Confirm lost card">
          <strong>Report this card lost or stolen?</strong>
          <p>The Daily card ending in {card.last4} will be locked immediately.</p>
          <div>
            <button type="button" onClick={reportLost}>Yes, report card</button>
            <button type="button" onClick={() => setConfirmLost(false)}>Cancel</button>
          </div>
        </div>
      )}

      <h2 className="bank-card-services-title bank-card-wallet-title">Wallets and connections</h2>
      <div className="bank-card-services-list">
        <button
          type="button"
          className="bank-card-service-row bank-card-wallet-row"
          disabled={!settings.on || settings.wallet}
          onClick={() => { onChange(card.id, { wallet: true }); notify("Daily added to Apple Wallet."); }}
        >
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.applePay} alt="" aria-hidden="true" />
          <span>{settings.wallet ? "Added to Apple Wallet" : "Add to Apple Wallet"}</span>
          {settings.wallet ? <Check size={20} /> : <ChevronRight size={20} />}
        </button>
      </div>
    </div>
  );
}
