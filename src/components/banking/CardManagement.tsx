import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import {
  getDefaultCardSettings,
  MOBILE_ASSETS,
  type BankCard,
  type CardSettings,
} from "../../data/mobileBanking";

export function CardManagement({
  cards,
  prefs,
  initialCardId,
  onChange,
  onToggleActive,
  onReorder,
  notify,
  loading = false,
  loadError = false,
}: {
  cards: BankCard[];
  prefs: Record<string, CardSettings>;
  initialCardId?: string;
  onChange: (cardId: string, patch: Partial<CardSettings>) => void;
  onToggleActive: (cardId: string, active: boolean, reportedLost?: boolean) => Promise<void>;
  onReorder: (cardId: string) => Promise<{ id: string; last4: string }>;
  notify: (message: string) => void;
  loading?: boolean;
  loadError?: boolean;
}) {
  const [selectedCardId, setSelectedCardId] = useState(initialCardId ?? cards[0]?.id ?? "");
  const [confirmLost, setConfirmLost] = useState(false);
  const [reordering, setReordering] = useState(false);
  const previousInitialCardId = useRef(initialCardId);

  useEffect(() => {
    const initialCardChanged = previousInitialCardId.current !== initialCardId;
    previousInitialCardId.current = initialCardId;
    if (initialCardChanged && initialCardId && cards.some((item) => item.id === initialCardId)) {
      setSelectedCardId(initialCardId);
      return;
    }
    setSelectedCardId((current) => cards.some((item) => item.id === current) ? current : (cards[0]?.id ?? ""));
  }, [cards, initialCardId]);

  const card = cards.find((item) => item.id === selectedCardId) ?? cards[0];
  const settings = card ? (prefs[card.id] ?? getDefaultCardSettings(card.id)) : null;
  const isActive = card ? (card.active ?? settings?.on ?? true) : false;
  const cardName = card?.accountName || card?.label || "Card";

  useEffect(() => setConfirmLost(false), [card?.id]);

  if (!card || !settings) {
    return (
      <div className="bank-manage-card-content">
        {loading ? (
          <p className="bank-settings-empty" role="status">Loading your cards…</p>
        ) : loadError ? (
          <p className="bank-settings-error" role="alert">Your card details could not be loaded. Please try again.</p>
        ) : (
          <p className="bank-settings-empty">No cards are currently associated with your accounts.</p>
        )}
      </div>
    );
  }

  const toggleCard = async () => {
    if (settings.reportedLost && !isActive) {
      notify("A replacement must be activated before this card can be turned on.");
      return;
    }
    const next = !isActive;
    try {
      await onToggleActive(card.id, next);
      notify(`${cardName} card turned ${next ? "on" : "off"}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Card status could not be updated.");
    }
  };

  const reportLost = async () => {
    try {
      await onToggleActive(card.id, false, true);
      setConfirmLost(false);
      notify(`${cardName} card reported lost or stolen.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "This card could not be reported lost.");
    }
  };

  const reorderCard = async () => {
    if (!window.confirm(`Order a replacement for your ${cardName} ending in ${card.last4}? Your current card will be turned off.`)) return;
    setReordering(true);
    try {
      const replacement = await onReorder(card.id);
      setSelectedCardId(replacement.id);
      notify(`Replacement card ending in ${replacement.last4} ordered. Your previous card is now turned off.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Your replacement card could not be ordered.");
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="bank-manage-card-content">
      {cards.length > 1 && (
        <label className="bank-card-select-label">
          Choose a card
          <select
            aria-label="Choose a card"
            value={card.id}
            onChange={(event) => setSelectedCardId(event.target.value)}
          >
            {cards.map((item) => (
              <option key={item.id} value={item.id}>
                {item.accountName || item.label} · {item.label} ending in {item.last4}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="bank-managed-card-summary">
        <div className="bank-managed-card-copy">
          <strong>{card.holder.toUpperCase()}</strong>
          <small>{card.product} · {card.network} · Exp {card.expires}</small>
          <small>•••• •••• •••• {card.last4} <span aria-hidden="true">|</span> {settings.reportedLost ? "Reported lost" : isActive ? "Active" : "Locked"}</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isActive}
          aria-label="Card active"
          className={`bank-card-active-toggle ${isActive ? "is-on" : ""}`}
          onClick={() => void toggleCard()}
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
        <button type="button" className="bank-card-service-row" disabled={reordering} onClick={() => void reorderCard()}>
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
          <p>The {cardName} card ending in {card.last4} will be locked immediately.</p>
          <div>
            <button type="button" onClick={() => void reportLost()}>Yes, report card</button>
            <button type="button" onClick={() => setConfirmLost(false)}>Cancel</button>
          </div>
        </div>
      )}

      <h2 className="bank-card-services-title bank-card-wallet-title">Wallets and connections</h2>
      <div className="bank-card-services-list">
        <button
          type="button"
          className="bank-card-service-row bank-card-wallet-row"
          disabled={!isActive || settings.wallet}
          onClick={() => { onChange(card.id, { wallet: true }); notify(`${card.label} added to Apple Wallet.`); }}
        >
          <img className="bank-card-service-icon" src={MOBILE_ASSETS.cardServiceIcons.applePay} alt="" aria-hidden="true" />
          <span>{settings.wallet ? "Added to Apple Wallet" : "Add to Apple Wallet"}</span>
          {settings.wallet ? <Check size={20} /> : <ChevronRight size={20} />}
        </button>
      </div>
    </div>
  );
}
