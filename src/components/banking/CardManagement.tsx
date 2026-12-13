import type { CardSettings, Account } from "../../data/mobileBanking";
import type { ApiCustomerCard } from "../../utils/api";

export function CardManagement(_props: {
  prefs: Record<string, CardSettings>;
  cards: ApiCustomerCard[];
  accounts: Account[];
  holderName: string;
  initialCardId?: string;
  onChange: (cardId: string, patch: Partial<CardSettings>) => void;
  notify: (message: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="bank-callout bank-callout-warn">
      <strong>Card controls unavailable</strong>
      <p>Card status, replacement, spending limits, alerts, and security preferences require a verified card issuer. No card changes can be made here.</p>
    </div>
  );
}
