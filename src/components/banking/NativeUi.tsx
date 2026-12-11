import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import {
  ChevronLeft,
  Info,
  MoreHorizontal,
  NotebookPen,
  Paperclip,
  X,
} from "lucide-react";
import {
  dateLabel,
  money,
  type Account,
  type Transaction,
} from "../../data/mobileBanking";

export function ReceiptDollar({
  size = 28,
  strokeWidth = 1.7,
}: {
  size?: number;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 2.5h14v19l-3-1.5-4 1.5-4-1.5-3 1.5v-19Z" />
      <path d="M14.5 8.5C14.5 7.7 13.5 7 12 7s-2.5.9-2.5 2 1 1.6 2.5 2 2.5.9 2.5 2-1 2-2.5 2-2.5-.7-2.5-1.5M12 5.5v11" />
    </svg>
  );
}

export function NativeSheet({
  title,
  children,
  onClose,
  drawer = false,
  wide = false,
  fullScreen = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  drawer?: boolean;
  wide?: boolean;
  fullScreen?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const el = panel.current;
    const selector =
      "button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex='0']";
    const focusTimer = window.setTimeout(() => {
      (el?.querySelector(selector) as HTMLElement | null)?.focus();
    }, 80);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key !== "Tab" || !el) return;
      const controls = Array.from(
        el.querySelectorAll<HTMLElement>(selector),
      ).filter((item) => item.offsetParent !== null);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);

  return (
    <div className={`bank-overlay ${drawer ? "bank-overlay-drawer" : ""}`}>
      <button
        className="bank-scrim"
        aria-label={`Close ${title.toLowerCase()}`}
        onClick={onClose}
      />
      <div
        ref={panel}
        className={`bank-sheet ${drawer ? "bank-drawer" : ""} ${wide ? "bank-sheet-wide" : ""} ${fullScreen ? "is-full-screen" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bank-sheet-title"
      >
        {!drawer && <div className="bank-sheet-handle" aria-hidden="true" />}
        <header className="bank-sheet-heading">
          <h2 id="bank-sheet-title">{title}</h2>
          <button
            className="bank-icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </header>
        <div className="bank-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function NativeHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack: () => void;
  right?: ReactNode;
}) {
  return (
    <header className="bank-native-header">
      <button className="bank-back" onClick={onBack}>
        <ChevronLeft size={28} strokeWidth={2} />
        <span>Back</span>
      </button>
      <h1>{title}</h1>
      <div className="bank-header-right">{right}</div>
    </header>
  );
}

export function AccountSummary({
  account,
  balance,
  onOpen,
  detailed,
  onInfo,
  hideBalance,
}: {
  account: Account;
  balance: number;
  onOpen?: () => void;
  detailed?: boolean;
  onInfo?: () => void;
  hideBalance?: boolean;
}) {
  const content = (
    <>
      <span className="bank-account-name">{account.name}</span>
      <span className="bank-account-balance">
        {hideBalance ? "****" : money(balance)}
      </span>
      <span className="bank-account-number">
        x{account.number}
        {detailed ? " - 2 min ago" : ""}
      </span>
      <span className="bank-account-available">
        {account.balanceLabel}
        {detailed && (
          <button
            onClick={onInfo}
            className="bank-account-info"
            aria-label="Account information"
          >
            <Info size={16} />
          </button>
        )}
      </span>
    </>
  );
  return onOpen ? (
    <button
      className="bank-account-card"
      onClick={onOpen}
      aria-label={`View ${account.name} transactions`}
    >
      {content}
    </button>
  ) : (
    <div className="bank-account-card">{content}</div>
  );
}

export function TransactionRow({
  transaction,
  account,
  note,
  attached,
  flagged,
  overview,
  selected = false,
  index = 0,
  isNew = false,
  onOpen,
}: {
  transaction: Transaction;
  account: Account;
  note?: string;
  attached?: boolean;
  flagged?: boolean;
  overview?: boolean;
  selected?: boolean;
  index?: number;
  isNew?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      className={`bank-transaction bank-tx-enter ${overview ? "bank-transaction-overview" : ""} ${isNew ? "bank-tx-new" : ""} ${selected ? "is-selected-tx" : ""}`}
      style={{ "--tx-i": index } as CSSProperties}
      onClick={onOpen}
    >
      <span className="bank-transaction-top">
        <span className="bank-transaction-name">
          {transaction.name}
          {transaction.status === "Pending" && (
            <span className="bank-pending-pill">Pending</span>
          )}
        </span>
        <span
          className={`bank-transaction-amount ${transaction.amount > 0 ? "bank-credit" : ""}`}
        >
          {transaction.amount > 0 ? "+" : ""}
          {money(Math.abs(transaction.amount))}
        </span>
      </span>
      {overview && (
        <span className="bank-transaction-meta">
          {dateLabel(transaction.date)}, {account.name}
        </span>
      )}
      {!overview && note && (
        <span className="bank-transaction-note">
          <NotebookPen size={13} />
          {note}
        </span>
      )}
      {!overview && attached && (
        <span className="bank-transaction-note">
          <Paperclip size={13} />
          Image attached
        </span>
      )}
      {!overview && flagged && (
        <span className="bank-transaction-flag">
          Flagged for review
        </span>
      )}
    </button>
  );
}

export function SectionHeading({
  title,
  onMore,
  label,
  extra,
}: {
  title: string;
  onMore?: () => void;
  label?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="bank-section-heading">
      <h2>{title}</h2>
      {(extra || onMore) && (
        <div className="bank-section-actions">
          {extra}
          {onMore && (
            <button
              className="bank-icon-button"
              aria-label={label || `${title} options`}
              onClick={onMore}
            >
              <MoreHorizontal size={24} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function TransactionSkeleton({
  rows = 6,
  overview = false,
  groups = 2,
}: {
  rows?: number;
  overview?: boolean;
  groups?: number;
}) {
  const widths = [62, 54, 46, 68, 58, 49];
  const renderRows = (count: number, offset = 0) =>
    Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className={`bank-skeleton-row ${overview ? "bank-skeleton-row-overview" : ""}`}
      >
        <div className="bank-skeleton-top">
          <span
            className="bank-shimmer bank-skeleton-name"
            style={{ width: `${widths[(i + offset) % widths.length]}%` }}
          />
          <span className="bank-shimmer bank-skeleton-amount" />
        </div>
        {overview && <span className="bank-shimmer bank-skeleton-meta" />}
      </div>
    ));

  if (overview) {
    return (
      <div
        className="bank-transaction-list bank-skeleton-list"
        role="status"
        aria-label="Loading transactions"
      >
        {renderRows(rows)}
      </div>
    );
  }

  return (
    <div
      className="bank-skeleton-groups"
      role="status"
      aria-label="Loading transactions"
    >
      {Array.from({ length: groups }).map((_, g) => (
        <div className="bank-date-group" key={g}>
          <span className="bank-shimmer bank-skeleton-date" />
          <div className="bank-history-list">{renderRows(g === 0 ? 4 : 3, g * 2)}</div>
        </div>
      ))}
    </div>
  );
}

export function BankNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="bank-notice">
      {children || "Your Bravera accounts and recent activity."}
    </p>
  );
}
