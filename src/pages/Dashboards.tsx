import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeftRight,
  BellRing,
  Banknote,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Info,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  FileSpreadsheet,
  Flag,
  Landmark,
  Link as LinkIcon,
  ListFilter,
  LockKeyhole,
  MapPin,
  Menu,
  MessageSquarePlus,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  ScanLine,
  Repeat2,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TreePine,
  Soup,
  Droplets,
  Wallet,
  UserRoundX,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  ACCOUNTS,
  ACCOUNT_BY_ID,
  ACCOUNT_GROUPS,
  ACCOUNT_LABELS,
  BRAVERA_ROUTING,
  DASHBOARD_TYPES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_CARD_SETTINGS,
  DEFAULT_INSTITUTIONS,
  DEFAULT_STOP_PAYMENTS,
  DEFAULT_TAX_DOCS,
  DEFAULT_ZELLE_ENROLLMENT,
  SAMPLE_TRANSACTIONS,
  CARDS,
  MOBILE_ASSETS,
  STOP_PAYMENT_FEE,
  addDays,
  nextOccurrence,
  type BankNotification,
  type ScheduledItem,
  dateLabel,
  formatAccountDetails,
  money,
  getDefaultCardSettings,
  normalizeCardSettings,
  REWARD_CATALOG,
  type AppSettings,
  type CardSettings,
  type BankCard,
  type DashboardType,
  type Account,
  type Transaction,
  type DepositSwitch,
  type ExternalInstitution,
  type GivingDonation,
  type OverdraftConsent,
  type RewardItem,
  type RewardRedemption,
  type SavingsGoal,
  type StopPayment,
  type TaxDoc,
  type ZelleEnrollment,
  type ZelleRequest,
} from "../data/mobileBanking";
import { CardManagement } from "../components/banking/CardManagement";
import { SettingsPanel } from "../components/banking/SettingsPanel";
import {
  BankNotice,
  NativeHeader,
  NativeSheet,
  ReceiptDollar,
  TransactionRow,
  TransactionSkeleton,
} from "../components/banking/NativeUi";
import {
  ActionSheet,
  type ActionKind,
  type BankingOperation,
} from "../components/banking/ActionSheet";
import {
  ZelleSheet,
  type ZelleSendPayload,
} from "../components/banking/ZelleSheet";
import { DesktopDashboard } from "../components/banking/DesktopDashboard";
import { PasscodeGate } from "../components/banking/PasscodeGate";
import {
  BillPaySheet, CheckImagesSheet, EstatementsSheet, GivingSavingsSheet, IdTheftSmartSheet,
  LinkedAccountsSheet, LocationsSheet, NotificationCenter, OverdraftPanel, ReportsSheet,
  RewardsSheet, ScheduledSheet, StopPaymentsSheet, SwitchKitSheet, TaxDocumentsSheet,
  WireSheet, type BillSwitchItem,
} from "../components/banking/Extras";
import {
  DEFAULT_ESTATEMENT_ENROLLMENT, DEFAULT_PAYEES, DEFAULT_WIRE_BENEFICIARIES,
  DOMESTIC_WIRE_FEE, INTERNATIONAL_WIRE_FEE, WIRE_CALLBACK_THRESHOLD,
  type EstatementEnrollment, type Payee, type ScheduledPayment, type WireBeneficiary,
  type WireTransfer,
} from "../data/mobileBanking";
import { apiChangePassword, apiChangePin, apiCreateOwnAccount, apiGetAccounts, apiGetCustomerCards, apiSetCustomerCardOn, apiReorderCustomerCard, apiGetCustomerMessages, apiGetLedger, apiGetScheduled, apiCancelScheduled, apiLockPin, apiLogout, apiPostOperation, apiSendCustomerMessage, apiUpdateCustomerContact, apiVerifyPin, type ApiAccount, type CustomerAccountProduct, type ApiCustomerMessage } from "../utils/api";
import { EMPTY_SESSION, PREVIEW_SESSION, type AuthSession } from "../utils/session";
import {
  toCustomerFacingTransaction,
  withoutSimulatedHistoryTransactions,
} from "../utils/customerTransactionDisplay.js";
import { useLocalStore } from "../utils/useLocalStore";
import "../styles/mobile-banking.css";

export { DASHBOARD_TYPES };
export type { DashboardType };

const EMPTY_LEDGER = {
  adjustments: {} as Record<string, number>,
  transactions: SAMPLE_TRANSACTIONS as Transaction[],
};

function formatMaskedAccountNumber(number?: string) {
  const suffix = String(number || "").replace(/\D/g, "").slice(-4);
  return suffix ? `••••••${suffix}` : "Not available";
}
function withDesignTransactions(ledger: { adjustments: Record<string, number>; transactions: Transaction[] }) {
  const present = new Set(ledger.transactions.map((transaction) => transaction.id));
  return {
    adjustments: ledger.adjustments ?? {},
    transactions: [
      ...ledger.transactions,
      ...SAMPLE_TRANSACTIONS.filter((transaction) => !present.has(transaction.id)),
    ],
  };
}
const INITIAL_NOTES: Record<string, string> = {
  utilities: "Need to call to dispute overage.",
};
type CardPrefs = Record<string, CardSettings>;

type Attachment = { name: string; url: string }
type View = "home" | "accounts" | "transactions" | "details" | "passcode" | "transfers" | "documents" | "payees" | "conversation" | "profile" | "settings" | "manage-card";
const DOCUMENT_ROWS = [
  { title: "Statement November 2026", type: "Statements" },
  { title: "Charge Back Notices November 2026", type: "Notices" },
  { title: "Statement October 2026", type: "Statements" },
  { title: "Statement September 2026", type: "Statements" },
  { title: "Image NSF Notice August 2026", type: "Notices" },
  { title: "Statement August 2026", type: "Statements" },
  { title: "Statement July 2026", type: "Statements" },
  { title: "Statement June 2026", type: "Statements" },
  { title: "Statement May 2026", type: "Statements" },
  { title: "Statement April 2026", type: "Statements" },
] as const;

type Sheet =
  | ActionKind
  | "zelle"
  | "menu"
  | "options"
  | "create-account"
  | "account-info"
  | "cards"
  | "statements"
  | "profile"
  | "settings"
  | "notifications"
  | "scheduled"
  | "reports"
  | "locations"
  | "overdraft"
  | "give"
  | "switchkit"
  | "taxdocs"
  | "rewards"
  | "checkimages"
  | "stop-payments"
  | "linked"
  | "idtheft"
  | "billpay"
  | "estatements"
  | "wires"
  | null;

function TransactionDetails({
  transaction,
  account,
  onBack,
  allTransactions,
  note,
  onNote,
  attachment,
  onAttachment,
  flagged,
  onToggleFlag,
  onCancelZelle,
  onOpenSheet,
  embedded = false,
  notify,
}: {
  transaction: Transaction;
  account: Account;
  onBack: () => void;
  allTransactions: Transaction[];
  note: string;
  onNote: (note: string) => void;
  attachment?: Attachment;
  onAttachment: (value?: Attachment) => void;
  flagged: boolean;
  onToggleFlag: () => void;
  onCancelZelle?: () => void;
  onOpenSheet?: (s: "checkimages" | "stop-payments") => void;
  embedded?: boolean;
  notify: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note);
  const upload = useRef<HTMLInputElement>(null);
  const similar = allTransactions
    .filter(
      (item) =>
        item.id !== transaction.id &&
        item.name.toLowerCase().replace(/[^a-z]/g, "") ===
          transaction.name.toLowerCase().replace(/[^a-z]/g, ""),
    )
    .slice(0, 3);

  const attach = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
        file.type,
      ) ||
      file.size > 3 * 1024 * 1024
    ) {
      notify("Choose a JPG, PNG, WebP, or GIF smaller than 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onAttachment({ name: file.name, url: String(reader.result) });
      notify("Image attached in this preview. Nothing was uploaded.");
    };
    reader.onerror = () =>
      notify("That image could not be read. Please try another.");
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    onNote(draft.trim());
    setEditing(false);
    notify("Note saved on this device.");
  };

  return (
    <div className={`bank-details-view ${embedded ? "is-embedded" : ""}`}>
      {embedded ? (
        <header className="bank-embedded-detail-head">
          <h2>Details</h2>
        </header>
      ) : (
        <NativeHeader title="Details" onBack={onBack} />
      )}
      <div className="bank-detail-hero">
        <div className="bank-detail-coins" aria-hidden="true">
          <CircleDollarSign size={148} strokeWidth={1} />
          <CircleDollarSign size={102} strokeWidth={1.1} />
        </div>
        <div className="bank-detail-summary">
          <h2>{transaction.name}</h2>
          <div>
            <strong className={transaction.amount > 0 ? "bank-credit" : ""}>
              {transaction.amount > 0 ? "+" : ""}
              {money(Math.abs(transaction.amount))}
            </strong>
            <span>{dateLabel(transaction.date, "numeric")}</span>
          </div>
        </div>
      </div>
      <section
        className="bank-detail-actions"
        aria-label="Transaction attachments and notes"
      >
        <button
          className="bank-detail-action"
          onClick={() => {
            setDraft(note);
            setEditing((value) => !value);
          }}
        >
          <NotebookPen size={23} strokeWidth={1.6} />
          <span>{note ? "Edit Notes" : "Add Notes"}</span>
          <ChevronRight size={17} />
        </button>
        {!editing && note && <p className="bank-saved-note">{note}</p>}
        {editing && (
          <form className="bank-note-editor" onSubmit={save}>
            <label htmlFor="transaction-note">Your note</label>
            <textarea
              id="transaction-note"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={3}
              maxLength={2000}
              autoFocus
              placeholder="Add a note about this transaction"
            />
            <div>
              <button
                className="bank-secondary-button"
                type="button"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
              <button className="bank-primary-button" type="submit">
                Save note
              </button>
            </div>
          </form>
        )}
        {transaction.category !== "Zelle®" &&
          (transaction.method?.includes("Debit Card") ||
            transaction.method?.includes("Visa •") ||
            transaction.method?.includes("Bravera ATM")) && (
          <button className="bank-detail-action" onClick={() => onOpenSheet?.("checkimages")}>
            <ScanLine size={23} strokeWidth={1.6} />
            <span>View Check Images</span>
            <ChevronRight size={17} />
          </button>
        )}
        {transaction.amount < 0 &&
          (transaction.method?.includes("ACH") ||
            transaction.method?.includes("Bill Pay") ||
            transaction.method?.includes("Autopay") ||
            transaction.method?.includes("Internal Payment")) && (
          <button className="bank-detail-action" onClick={() => onOpenSheet?.("stop-payments")}>
            <XCircle size={22} strokeWidth={1.6} />
            <span>Stop payment on this item</span>
            <ChevronRight size={17} />
          </button>
        )}
        <button
          className="bank-detail-action"
          onClick={() => upload.current?.click()}
        >
          <Camera size={25} strokeWidth={1.6} />
          <span>{attachment ? "Replace Image" : "Attach Image"}</span>
          <ChevronRight size={17} />
        </button>
        <input
          className="sr-only"
          type="file"
          ref={upload}
          onChange={attach}
          accept="image/jpeg,image/png,image/webp,image/gif"
          aria-label="Attach transaction image"
        />
        {attachment && (
          <figure className="bank-attachment-preview">
            <img src={attachment.url} alt={`Attachment: ${attachment.name}`} />
            <figcaption>
              <span>{attachment.name}</span>
              <button
                className="bank-icon-button"
                aria-label="Remove attachment"
                onClick={() => onAttachment(undefined)}
              >
                <Trash2 size={17} />
              </button>
            </figcaption>
          </figure>
        )}
        {transaction.cancellableZelle &&
          transaction.status === "Pending" &&
          onCancelZelle && (
            <button
              className="bank-detail-action bank-detail-action-danger"
              onClick={onCancelZelle}
            >
              <XCircle size={22} strokeWidth={1.6} />
              <span>Cancel This Payment</span>
              <ChevronRight size={17} />
            </button>
          )}
        <button
          className="bank-detail-action"
          onClick={() => {
            onToggleFlag();
            notify(
              flagged
                ? "Review flag removed."
                : "Transaction flagged for review.",
            );
          }}
        >
          <Flag size={22} strokeWidth={1.6} />
          <span>{flagged ? "Flagged for review" : "Report an issue"}</span>
          <ChevronRight size={17} />
        </button>
      </section>
      <section className="bank-similar-transactions">
        <h2>Similar Transactions</h2>
        {similar.length ? (
          <div className="bank-similar-list">
            {similar.map((item) => (
              <div key={item.id}>
                <span>{dateLabel(item.date, "full")}</span>
                <span>{money(Math.abs(item.amount))}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="bank-no-similar">
            No other sample transactions at this merchant.
          </p>
        )}
        <dl className="bank-detail-meta">
          <div>
            <dt>Status</dt>
            <dd>{transaction.status || "Posted"}</dd>
          </div>
          {transaction.category && (
            <div>
              <dt>Category</dt>
              <dd>{transaction.category}</dd>
            </div>
          )}
          {transaction.method && (
            <div>
              <dt>Method</dt>
              <dd>{transaction.method}</dd>
            </div>
          )}
          {transaction.reference && (
            <div>
              <dt>Reference</dt>
              <dd>{transaction.reference}</dd>
            </div>
          )}
        </dl>
        <div className="bank-detail-description">
          <span>{account.name}</span>
          <p>{transaction.description}</p>
        </div>
        <BankNotice>
          Notes stay on this device. Attached images stay in this preview until
          refresh.
        </BankNotice>
      </section>
    </div>
  );
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 768px)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isDesktop;
}

function PinwheelMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M7.2 7.5C4.5 6.2 2.4 5.1 2.8 2.8c.2-1 1-1.3 1.8-.8 1.8 1.1 2.7 3 2.6 5.5Z" fill="currentColor" />
      <path d="M8.5 7.2c1.3-2.7 2.4-4.8 4.7-4.4 1 .2 1.3 1 .8 1.8-1.1 1.8-3 2.7-5.5 2.6Z" fill="currentColor" />
      <path d="M8.8 8.5c2.7 1.3 4.8 2.4 4.4 4.7-.2 1-1 1.3-1.8.8-1.8-1.1-2.7-3-2.6-5.5Z" fill="currentColor" />
      <path d="M7.5 8.8c-1.3 2.7-2.4 4.8-4.7 4.4-1-.2-1.3-1-.8-1.8 1.1-1.8 3-2.7 5.5-2.6Z" fill="currentColor" />
      <circle cx="8" cy="8" r="1.25" fill="white" />
    </svg>
  );
}

function toDashboardAccount(account: ApiAccount): Account {
  return { ...account, routingNumber: "084009519" };
}

function cardForAccount(cards: BankCard[], accountId?: string) {
  if (!accountId) return undefined;
  return cards.find((card) => card.accountId === accountId && card.active !== false)
    ?? cards.find((card) => card.accountId === accountId);
}

function firstAvailableCard(cards: BankCard[]) {
  return cards.find((card) => card.active !== false) ?? cards[0];
}

function AccountTotalsCarousel({
  accountCount,
  totalCash,
  hideBalances,
  onCashClick,
  onViewAll,
  onAddAccount,
}: {
  accountCount: number;
  totalCash: number;
  hideBalances: boolean;
  onCashClick: () => void;
  onViewAll: () => void;
  onAddAccount: () => void;
}) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  const selectSlide = (index: number) => {
    const carousel = carouselRef.current;
    const card = carousel?.querySelectorAll<HTMLButtonElement>(".bank-cash-card")[index];
    if (!carousel || !card) return;
    const left = card.getBoundingClientRect().left - carousel.getBoundingClientRect().left + carousel.scrollLeft;
    carousel.scrollTo({ left, behavior: "smooth" });
    setActiveSlide(index);
  };

  const updateActiveSlide = () => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    setActiveSlide(carousel.scrollLeft > (carousel.scrollWidth - carousel.clientWidth) / 2 ? 1 : 0);
  };

  return (
    <>
      <div
        ref={carouselRef}
        className="bank-account-carousel bank-cash-carousel"
        role="group"
        aria-label="Account totals. Swipe left or right to view account options."
        onScroll={updateActiveSlide}
      >
        <button
          type="button"
          className="bank-cash-card bank-account-card"
          onClick={onCashClick}
          aria-label={`Cash balance, ${accountCount} accounts${hideBalances ? "" : `, ${money(totalCash)}`}`}
        >
          <span className="bank-cash-left">
            <strong>Cash</strong>
            <small>{accountCount} Accounts</small>
          </span>
          <span className="bank-cash-right">
            <strong>{hideBalances ? "Hidden" : money(totalCash)}</strong>
            <small>Balance</small>
          </span>
        </button>
        <button
          type="button"
          className="bank-cash-card bank-account-card bank-add-account-card"
          onClick={onAddAccount}
          aria-label="Add account"
        >
          <span className="bank-add-account-icon" aria-hidden="true"><Plus size={22} /></span>
          <span className="bank-cash-left">
            <strong>Add account</strong>
            <small>Open a new account</small>
          </span>
          <ChevronRight className="bank-add-account-chevron" size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="bank-carousel-controls">
        <div className="bank-carousel-pagination" role="group" aria-label="Account summary panels">
          <button type="button" aria-label="Cash balance panel" aria-pressed={activeSlide === 0} onClick={() => selectSlide(0)}>
            <span className={`bank-carousel-dot${activeSlide === 0 ? " is-active" : ""}`} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Add account panel" aria-pressed={activeSlide === 1} onClick={() => selectSlide(1)}>
            <span className={`bank-carousel-dot${activeSlide === 1 ? " is-active" : ""}`} aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="bank-view-all" onClick={onViewAll}>View all</button>
      </div>
    </>
  );
}

function CustomerAccountOpeningForm({
  previewMode,
  onCreated,
}: {
  previewMode: boolean;
  onCreated: (account: ApiAccount) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [productType, setProductType] = useState<CustomerAccountProduct>("checking");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (previewMode) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiCreateOwnAccount({ name, productType });
      await onCreated(result.account);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "We couldn't open your account. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="bank-action-form bank-account-opening-form" onSubmit={submit}>
      <div className="bank-action-intro">
        <span><Wallet size={21} /></span>
        <p>Choose a name and type for your new account.</p>
      </div>
      <label htmlFor="bank-new-account-name">Account name</label>
      <input
        id="bank-new-account-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={80}
        required
        placeholder="e.g. Everyday checking"
      />
      <label htmlFor="bank-new-account-type">Account type</label>
      <select id="bank-new-account-type" value={productType} onChange={(event) => setProductType(event.target.value as CustomerAccountProduct)}>
        <option value="checking">Checking</option>
        <option value="savings">Savings</option>
        <option value="business">Business checking</option>
      </select>
      <p className="bank-field-help">New accounts start at $0.00 and will be available in Bravera admin tools for funding.</p>
      {previewMode && <p className="bank-form-error" role="status">Sign in to your customer account to open an account.</p>}
      {error && <p className="bank-form-error" role="alert">{error}</p>}
      <button className="bank-primary-button" type="submit" disabled={saving || previewMode}>
        {saving ? "Opening account…" : "Open account"}
      </button>
    </form>
  );
}

export function DashboardPage({ type, previewMode = false }: { type: DashboardType; previewMode?: boolean }) {
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("view") || "home";
  const view: View = [
    "home",
    "accounts",
    "transactions",
    "details",
    "passcode",
    "transfers",
    "documents",
    "payees",
    "conversation",
    "profile",
    "settings",
    "manage-card",
  ].includes(requestedView)
    ? (requestedView as View)
    : "home";
  // The uploaded references are the native mobile app screens. Keep that shell
  // at wide preview widths too, so a desktop browser shows a centered mobile bank.
  const desktopLayout = false;
  const [storedAuthSession, setAuthSession] = useLocalStore<AuthSession>(
    "bravera-session",
    EMPTY_SESSION,
  );
  const authSession = previewMode ? PREVIEW_SESSION : storedAuthSession;
  const [remoteAccounts, setRemoteAccounts] = useState<Account[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accountsLoadFailed, setAccountsLoadFailed] = useState(false);
  const accountsHaveSucceeded = useRef(false);
  const [customerCards, setCustomerCards] = useState<BankCard[]>(previewMode ? CARDS : []);
  const [customerCardsLoaded, setCustomerCardsLoaded] = useState(previewMode);
  const [customerCardsLoadFailed, setCustomerCardsLoadFailed] = useState(false);
  const [customerCardsPersistent, setCustomerCardsPersistent] = useState(false);
  const customerCardsHaveSucceeded = useRef(false);
  const [cardPrefs, setCardPrefs] = useLocalStore<CardPrefs>(
    "bravera-mobile-cards",
    DEFAULT_CARD_SETTINGS,
    normalizeCardSettings,
  );
  useEffect(() => {
    if (previewMode) {
      setRemoteAccounts(ACCOUNTS);
      setAccountsLoaded(true);
      setAccountsLoadFailed(false);
      accountsHaveSucceeded.current = true;
      setCustomerCards(CARDS);
      setCustomerCardsLoaded(true);
      setCustomerCardsLoadFailed(false);
      setCustomerCardsPersistent(false);
      customerCardsHaveSucceeded.current = true;
      return;
    }
    if (!authSession.pinVerified) {
      setCustomerCards([]);
      setCustomerCardsLoaded(false);
      setCustomerCardsLoadFailed(false);
      setCustomerCardsPersistent(false);
      customerCardsHaveSucceeded.current = false;
      return;
    }
    let cancelled = false;
    let loading = false;
    const loadCustomerData = async () => {
      if (loading) return;
      loading = true;
      const [accountResult, cardResult] = await Promise.all([
        apiGetAccounts(),
        apiGetCustomerCards(),
      ]);
      loading = false;
      if (cancelled) return;
      if (accountResult) {
        setRemoteAccounts(accountResult.accounts.map(toDashboardAccount));
        setAccountsLoadFailed(false);
        accountsHaveSucceeded.current = true;
      } else if (!accountsHaveSucceeded.current) {
        setAccountsLoadFailed(true);
      }
      setAccountsLoaded(true);
      if (cardResult) {
        setCustomerCards(cardResult.cards);
        setCustomerCardsPersistent(cardResult.persistent);
        if (cardResult.persistent) {
          setCardPrefs((current) => {
            const next = { ...current };
            for (const card of cardResult.cards) {
              const defaults = getDefaultCardSettings(card.id);
              const saved = current[card.id] ?? defaults;
              const remote = card.settings ?? {};
              next[card.id] = {
                ...defaults,
                ...saved,
                ...remote,
                on: typeof remote.on === "boolean" ? remote.on : saved.on,
              };
            }
            return next;
          });
        }
        setCustomerCardsLoadFailed(false);
        customerCardsHaveSucceeded.current = true;
      } else if (!customerCardsHaveSucceeded.current) {
        setCustomerCardsLoadFailed(true);
      }
      setCustomerCardsLoaded(true);
    };
    const refreshWhenActive = () => {
      if (document.visibilityState === "visible") void loadCustomerData();
    };
    void loadCustomerData();
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    const refreshTimer = window.setInterval(refreshWhenActive, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
      window.clearInterval(refreshTimer);
    };
  }, [previewMode, authSession.pinVerified]);
  useEffect(() => {
    if (previewMode) return;
    let cancelled = false;
    void apiGetScheduled().then((items) => { if (!cancelled && items) setScheduled(items); });
    return () => { cancelled = true; };
  }, [previewMode]);
  const accountMap = useMemo(() => accountsLoaded ? { ...ACCOUNT_BY_ID, ...Object.fromEntries(remoteAccounts.map((a) => [a.id, a])) } : ACCOUNT_BY_ID, [remoteAccounts, accountsLoaded]);
  const displayAccounts = accountsLoaded ? remoteAccounts : ACCOUNTS;
  const cashAccounts = useMemo(() => displayAccounts.filter((item) => item.kind === "deposit"), [displayAccounts]);
  const accountIds = accountsLoaded ? remoteAccounts.filter((a) => a.type === type).map((a) => a.id) : ACCOUNT_GROUPS[type];
  const visibleAccountIds = accountIds.length ? accountIds : accountsLoaded ? remoteAccounts.map((a) => a.id) : ACCOUNT_GROUPS[type];
  const account = accountMap[params.get("account") || ""] || accountMap[visibleAccountIds[0]] || accountMap[ACCOUNT_GROUPS[type][0]];
  const [ledger, setLedger] = useLocalStore(
    "bravera-mobile-ledger",
    EMPTY_LEDGER,
  );
  useEffect(() => {
    if (previewMode) return;
    let cancelled = false;
    void apiGetLedger().then((remote) => {
      if (!cancelled && remote) {
        setLedger(withDesignTransactions({
          adjustments: remote.adjustments ?? {},
          transactions: remote.transactions ?? [],
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [previewMode, setLedger]);
  const [notes, setNotes] = useLocalStore<Record<string, string>>(
    "bravera-mobile-notes",
    INITIAL_NOTES,
  );
  const [flags, setFlags] = useLocalStore<Record<string, boolean>>(
    "bravera-mobile-flags",
    {},
  );
  const displayCustomerCards = useMemo(() => customerCards.map((card) => ({
    ...card,
    bankActive: card.active !== false,
    active: card.active !== false && (cardPrefs[card.id]?.on ?? true),
  })), [customerCards, cardPrefs]);
  const [appSettings, setAppSettings] = useLocalStore<AppSettings>(
    "bravera-mobile-settings",
    DEFAULT_APP_SETTINGS,
  );
  const [scheduled, setScheduled] = useLocalStore<ScheduledItem[]>(
    "bravera-mobile-scheduled",
    [],
  );
  const [readState, setReadState] = useLocalStore<{ ids: string[]; clearedAt: string | null }>(
    "bravera-mobile-notif-read",
    { ids: [], clearedAt: null },
  );
  const dismissedNotifs = readState.ids;
  const clearedAt = readState.clearedAt;
  const setDismissedNotifs = (
    next: (cur: { ids: string[]; clearedAt: string | null }) => {
      ids: string[];
      clearedAt: string | null;
    },
  ) => setReadState((cur) => next(cur));
  const [goals, setGoals] = useLocalStore<SavingsGoal[]>("bravera-mobile-goals", [
    { id: "goal-1", name: "Emergency fund", accountId: "money-mk", target: 6000, balance: 3480.75, roundUpEnabled: true, roundUpSplitPct: 50 },
  ]);
  const [donations, setDonations] = useLocalStore<GivingDonation[]>("bravera-mobile-giving", []);
  const [depositSwitch, setDepositSwitch] = useLocalStore<DepositSwitch | null>("bravera-mobile-switch-deposit", null);
  const [switchBills, setSwitchBills] = useLocalStore<BillSwitchItem[]>("bravera-mobile-switch-bills", []);
  const [taxDocs, setTaxDocs] = useLocalStore<TaxDoc[]>("bravera-mobile-taxdocs", DEFAULT_TAX_DOCS);
  const [rewardsPoints, setRewardsPoints] = useLocalStore("bravera-mobile-points", 4820);
  const [redemptions, setRedemptions] = useLocalStore<RewardRedemption[]>("bravera-mobile-redemptions", []);
  const [stops, setStops] = useLocalStore<StopPayment[]>("bravera-mobile-stops", DEFAULT_STOP_PAYMENTS);
  const [institutions, setInstitutions] = useLocalStore<ExternalInstitution[]>("bravera-mobile-linked", DEFAULT_INSTITUTIONS);
  const [odConsent, setOdConsent] = useLocalStore<OverdraftConsent>("bravera-mobile-odp", { optedIn: false });
  const [idTheftTier, setIdTheftTier] = useLocalStore<string | null>("bravera-mobile-idtheft", "t2");
  const [payees, setPayees] = useLocalStore<Payee[]>("bravera-mobile-payees", DEFAULT_PAYEES);
  const [billPayments, setBillPayments] = useLocalStore<ScheduledPayment[]>("bravera-mobile-billpay", []);
  const [wireBeneficiaries, setWireBeneficiaries] = useLocalStore<WireBeneficiary[]>("bravera-mobile-wire-benes", DEFAULT_WIRE_BENEFICIARIES);
  const [wires, setWires] = useLocalStore<WireTransfer[]>("bravera-mobile-wires", []);
  const [estmtEnrollment, setEstmtEnrollment] = useLocalStore<EstatementEnrollment>(
    "bravera-mobile-estmt", DEFAULT_ESTATEMENT_ENROLLMENT,
  );
  const lastActivity = useRef(Date.now());
  const [, setSessionLocked] = useState(
    () => Boolean(authSession.signedIn) && !authSession.pinVerified,
  );
  const [pinCooldownMessage, setPinCooldownMessage] = useState("");
  const [zelleEnrollment, setZelleEnrollment] = useLocalStore<ZelleEnrollment>(
    "bravera-mobile-zelle-enroll",
    DEFAULT_ZELLE_ENROLLMENT,
  );
  const [zelleRequests, setZelleRequests] = useLocalStore<ZelleRequest[]>(
    "bravera-mobile-zelle-reqs",
    [],
  );
  const [firstName, setFirstName] = useLocalStore(
    "bravera-mobile-name",
    authSession.user?.first || "Customer",
  );
  const customerLastName = authSession.user?.last?.trim() || "";
  const customerName = [firstName.trim(), customerLastName].filter(Boolean).join(" ") || "Customer";
  const customerInitials = `${firstName.trim().slice(0, 1)}${customerLastName.slice(0, 1)}`.toUpperCase() || "C";
  const [hideBalances, setHideBalances] = useLocalStore(
    "bravera-mobile-hidden",
    false,
  );
  const [attachments, setAttachments] = useState<Record<string, Attachment>>(
    {},
  );
  const [sheet, setSheet] = useState<Sheet>(null);
  const [menuExpanded, setMenuExpanded] = useState(false);
  const [conversationDraft, setConversationDraft] = useState("");
  const [conversationMessages, setConversationMessages] = useState<ApiCustomerMessage[]>([]);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [conversationSending, setConversationSending] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [payeeFilter, setPayeeFilter] = useState("");
  const [showPayeeFilter, setShowPayeeFilter] = useState(false);
  const [billPayInitialTab, setBillPayInitialTab] = useState<"pay" | "payees" | "scheduled" | undefined>();
  const [editingProfile, setEditingProfile] = useState(false);
  const [editingContact, setEditingContact] = useState(false);
  const [contactDraft, setContactDraft] = useState({ phone: "", address: "", email: "" });
  const [contactSaving, setContactSaving] = useState(false);
  const [contactError, setContactError] = useState("");
  const [toast, setToast] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const initialPreferredAccount = visibleAccountIds.includes(appSettings.defaultAccountId)
    ? appSettings.defaultAccountId
    : visibleAccountIds[0];
  const [activeAccount, setActiveAccount] = useState(initialPreferredAccount);
  const [nameDraft, setNameDraft] = useState(firstName);
  const [showFullAcct, setShowFullAcct] = useState(false);
  const [statementAcctId, setStatementAcctId] = useState(initialPreferredAccount);
  const [statementPeriod, setStatementPeriod] = useState("2024-11");
  const [txLoading, setTxLoading] = useState(false);
  const [txGen, setTxGen] = useState(0);
  const [recentTxIds, setRecentTxIds] = useState<string[]>([]);
  const loadTimer = useRef<number | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<string | null>(null);

  const triggerTxLoad = (durationMs = 380) => {
    window.clearTimeout(loadTimer.current);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setTxLoading(false);
      setTxGen((g) => g + 1);
      return;
    }
    setTxLoading(true);
    loadTimer.current = window.setTimeout(() => {
      setTxLoading(false);
      setTxGen((g) => g + 1);
    }, durationMs);
  };

  useEffect(() => () => window.clearTimeout(loadTimer.current), []);

  const transactions = useMemo(
    () =>
      withoutSimulatedHistoryTransactions(ledger.transactions).map(toCustomerFacingTransaction),
    [ledger.transactions],
  );
  const selectedTransaction = transactions.find(
    (item) => item.id === params.get("transaction"),
  );
  const balance = (id: string) => {
    const currentAccount = accountMap[id];
    if (!currentAccount) return 0;
    return Math.max(
      0,
      Math.round(
        (currentAccount.balance + (ledger.adjustments[id] || 0)) * 100,
      ) / 100,
    );
  };
  const totalCash = useMemo(
    () => cashAccounts.reduce((sum, item) => sum + balance(item.id), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cashAccounts, accountMap, ledger.adjustments],
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const depositedToday = useMemo(
    () =>
      transactions
        .filter((t) => t.name === "MOBILE DEPOSIT" && t.date === todayIso)
        .reduce((sum, t) => sum + Math.max(0, t.amount), 0),
    [transactions, todayIso],
  );

  useEffect(() => {
    document.title = `${ACCOUNT_LABELS[type]} | Bravera Mobile Banking`;
    const accountIdsForType = remoteAccounts.length
      ? remoteAccounts.filter((item) => item.type === type).map((item) => item.id)
      : ACCOUNT_GROUPS[type];
    const defaultId = accountIdsForType.includes(appSettings.defaultAccountId)
      ? appSettings.defaultAccountId
      : accountIdsForType[0] || remoteAccounts[0]?.id || ACCOUNT_GROUPS[type][0];
    setActiveAccount(defaultId);
    setStatementAcctId(defaultId);
  }, [type, remoteAccounts, appSettings.defaultAccountId]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: "instant" });
    setScrollTop(0);
    const requestedSheet = params.get("sheet");
    setSheet(
      requestedSheet &&
        [
          "transfer", "deposit", "pay", "message", "zelle", "menu", "options", "create-account", "account-info", "cards",
          "statements", "profile", "settings", "notifications", "scheduled", "reports", "locations",
          "overdraft", "give", "switchkit", "taxdocs", "rewards", "checkimages", "stop-payments",
          "linked", "idtheft", "billpay", "estatements", "wires",
        ].includes(requestedSheet)
        ? (requestedSheet as Sheet)
        : null,
    );
    setQuery("");
    setSearchOpen(false);
    setActivityFilter("all");
    setShowFullAcct(false);
    if (view === "home" || view === "transactions") {
      triggerTxLoad(view === "transactions" ? 420 : 340);
    }
    // A `sheet` search-param change must reopen the sheet even when the
    // dashboard component is not remounted (hash-only navigation).
    const sheet = params.get("sheet");
    if (sheet && !sheetRef.current) {
      sheetRef.current = sheet;
      setSheet(sheet as Sheet);
    }
    if (!sheet) sheetRef.current = null;
  }, [type, view, params, account.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (view !== "conversation") return;
    setConversationError("");
    if (previewMode) {
      setConversationLoading(false);
      return;
    }
    let cancelled = false;
    setConversationLoading(true);
    void apiGetCustomerMessages()
      .then((result) => { if (!cancelled) setConversationMessages(result.messages); })
      .catch((error) => { if (!cancelled) setConversationError(error instanceof Error ? error.message : "Messages could not be loaded."); })
      .finally(() => { if (!cancelled) setConversationLoading(false); });
    return () => { cancelled = true; };
  }, [view, previewMode]);

  const go = (next: View, extra: Record<string, string> = {}) => {
    setParams(next === "home" ? {} : { view: next, ...extra });
  };
  const goBack = (fallback: View = "home") => {
    const previous = params.get("from");
    const validViews: View[] = ["home", "accounts", "transactions", "transfers", "payees", "documents", "profile", "settings", "manage-card", "conversation"];
    go(previous && validViews.includes(previous as View) ? (previous as View) : fallback);
  };
  const downloadDocument = (title: string) => {
    const contents = [
      "BRAVERA BANK",
      title,
      "Account: Daily x5944",
      `Member: ${customerName}`,
      "Statement period: 2026",
      "This sample document is provided for the online banking design preview.",
    ].join("\\n");
    const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setToast(`${title} downloaded.`);
  };

  useEffect(() => {
    if (previewMode) return;
    if (!authSession.signedIn) {
      navigate("/login", { replace: true });
      return;
    }
    if (!authSession.pinVerified && view !== "passcode") {
      setSessionLocked(true);
      go("passcode");
    }
  }, [previewMode, authSession.signedIn, authSession.pinVerified, view, navigate]);

  const toggleSearch = () => {
    const currentlyOpen = searchOpen || params.has("search");
    setSearchOpen(!currentlyOpen);
    if (currentlyOpen) {
      setQuery("");
      setActivityFilter("all");
    }
    if (params.has("search")) {
      const next = new URLSearchParams(params);
      next.delete("search");
      setParams(next, { replace: true });
    }
  };
  const openAccount = (selected: Account) =>
    go("transactions", { account: selected.id });
  const openTransaction = (transaction: Transaction) =>
    go("details", {
      transaction: transaction.id,
      account: transaction.accountId,
      from: view === "transactions" ? "transactions" : "home",
    });
  const closeSheet = () => {
    setSheet(null);
    setBillPayInitialTab(undefined);
    setShowFullAcct(false);
  };
  const handleCustomerAccountCreated = (created: ApiAccount) => {
    const accountToAdd = toDashboardAccount(created);
    setRemoteAccounts((current) => [
      ...current.filter((item) => item.id !== accountToAdd.id),
      accountToAdd,
    ]);
    setAccountsLoaded(true);
    setAccountsLoadFailed(false);
    accountsHaveSucceeded.current = true;
    setActiveAccount(accountToAdd.id);
    setStatementAcctId(accountToAdd.id);
    closeSheet();
    setToast("Account opened. A Bravera admin can now fund it.");
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setToast(`${label} copied (${value}).`);
    } catch {
      setToast(`${label}: ${value}`);
    }
  };

  // Simulated ledger adjustments:
  // - deposit -> deposit: -source, +destination
  // - deposit -> credit/loan (Pay or Transfer): -source, -destination (reduces liability balance!), posts on BOTH accounts
  // - credit -> deposit (Draw from LOC/HELOC): +source (increases credit balance!), +destination (adds cash), posts on BOTH accounts
  // - deposit -> external payee: -source
  // - deposit mobile check: +source
  const recordOperation = (operation: BankingOperation) => {
    const previousLedger = ledger;
    const previousScheduled = scheduled;
    const previousRecentTxIds = recentTxIds;
    const {
      kind,
      sourceId,
      destinationId,
      amount,
      payee,
      memo,
      frequency,
      reference,
    } = operation;
    const now = new Date().toISOString().slice(0, 10);
    const id = `txn-${crypto.randomUUID()}`;
    const src = accountMap[sourceId];
    const dest = destinationId ? accountMap[destinationId] : undefined;
    const freqSuffix = frequency === "Monthly" ? " (MONTHLY)" : frequency === "Weekly" ? " (WEEKLY)" : "";
    const memoNote = memo ? ` • ${memo}` : "";

    setLedger((current) => {
      const adjustments = { ...current.adjustments };
      const items: Transaction[] = [];
      const adjust = (accountId: string, delta: number) => {
        adjustments[accountId] =
          Math.round(((adjustments[accountId] || 0) + delta) * 100) / 100;
      };

      if (kind === "deposit") {
        adjust(sourceId, amount);
        items.push({
          id,
          accountId: sourceId,
          name: "MOBILE DEPOSIT",
          amount,
          date: now,
          description: `MOBILE CHECK DEPOSIT • BRAVERA BANK`,
          category: "Deposit",
          status: "Posted",
          method: "Mobile Check Deposit",
          reference,
        });
      } else if (kind === "transfer" && src.kind === "credit" && dest) {
        // Draw / advance from HELOC or Business LOC into a deposit account
        adjust(sourceId, amount);
        adjust(destinationId!, amount);
        items.push({
          id,
          accountId: sourceId,
          name: `ADVANCE TO ${dest.name.toUpperCase()}`,
          amount: -amount,
          date: now,
          description: `CREDIT LINE DRAW TO ${dest.name.toUpperCase()}${freqSuffix}${memoNote}`,
          category: "Credit Advance",
          status: "Posted",
          method: "Internal Advance",
          reference,
        });
        items.push({
          id: `${id}-credit`,
          accountId: destinationId!,
          name: `DRAW FROM ${src.name.toUpperCase()}`,
          amount,
          date: now,
          description: `CREDIT LINE ADVANCE FROM ${src.name.toUpperCase()}${memoNote}`,
          category: "Transfer",
          status: "Posted",
          method: "Internal Transfer",
          reference,
        });
      } else if (dest && (dest.kind === "credit" || dest.kind === "loan")) {
        // Paying down a Bravera credit card, loan, mortgage, or LOC
        adjust(sourceId, -amount);
        adjust(dest.id, -amount);
        items.push({
          id,
          accountId: sourceId,
          name: `PAYMENT TO ${dest.name.toUpperCase()}`,
          amount: -amount,
          date: now,
          description: `INTERNAL PAYMENT TO ${dest.name.toUpperCase()} X${dest.number}${freqSuffix}${memoNote}`,
          category: dest.type === "mortgages" ? "Mortgage Payment" : "Loan Payment",
          status: "Posted",
          method: "Internal Payment",
          reference,
        });
        items.push({
          id: `${id}-credit`,
          accountId: dest.id,
          name: `PAYMENT FROM ${src.name.toUpperCase()}`,
          amount,
          date: now,
          description: `PAYMENT RECEIVED FROM ${src.name.toUpperCase()} X${src.number}${memoNote}`,
          category: dest.type === "mortgages" ? "Mortgage Payment" : "Payment",
          status: "Posted",
          method: "Internal Payment",
          reference,
        });
      } else {
        // Deposit -> deposit transfer OR external bill payment
        adjust(sourceId, -amount);
        items.push({
          id,
          accountId: sourceId,
          name:
            kind === "transfer" && dest
              ? `TRANSFER TO ${dest.name.toUpperCase()}`
              : payee || "BILL PAYMENT",
          amount: -amount,
          date: now,
          description:
            kind === "transfer" && dest
              ? `INTERNAL TRANSFER TO ${dest.name.toUpperCase()}${freqSuffix}${memoNote}`
              : `BILL PAYMENT TO ${payee || "PAYEE"}${memoNote}`,
          category: kind === "transfer" ? "Transfer" : "Bill Pay",
          status: "Posted",
          method: kind === "transfer" ? "Internal Transfer" : "ACH Bill Pay",
          reference,
        });
        if (kind === "transfer" && dest) {
          adjust(dest.id, amount);
          items.push({
            id: `${id}-credit`,
            accountId: dest.id,
            name: `TRANSFER FROM ${src.name.toUpperCase()}`,
            amount,
            date: now,
            description: `INTERNAL TRANSFER FROM ${src.name.toUpperCase()}${freqSuffix}${memoNote}`,
            category: "Transfer",
            status: "Posted",
            method: "Internal Transfer",
            reference,
          });
        }
      }
      return { adjustments, transactions: [...items, ...current.transactions] };
    });
    if (frequency === "Monthly" || frequency === "Weekly") {
      setScheduled((cur) => [
        {
          id: `sched-${crypto.randomUUID()}`,
          kind: kind === "pay" ? "pay" : "transfer",
          sourceId,
          destinationId,
          payee,
          amount,
          frequency,
          startDate: now,
          memo,
          reference,
        },
        ...cur.filter((s) => s.reference !== reference),
      ]);
    }
    setRecentTxIds((prev) => [id, `${id}-credit`, ...prev].slice(0, 10));
    setTxGen((g) => g + 1);
    if (!previewMode) {
      void apiPostOperation(operation).then((remote) => {
        setLedger(withDesignTransactions(remote.ledger));
        if (remote.scheduleId) setScheduled((current) => current.map((item) => item.reference === operation.reference ? { ...item, id: remote.scheduleId! } : item));
      }).catch((error: unknown) => {
        setLedger(previousLedger);
        setScheduled(previousScheduled);
        setRecentTxIds(previousRecentTxIds);
        setTxGen((value) => value + 1);
        setToast(error instanceof Error ? error.message : "The operation could not be completed.");
      });
    }
  };

  const recordZelleSend = (payload: ZelleSendPayload) => {
    const now = new Date().toISOString().slice(0, 10);
    const id = `zelle-${crypto.randomUUID()}`;
    const memoNote = payload.memo ? ` • ${payload.memo}` : "";
    setLedger((current) => {
      const adjustments = { ...current.adjustments };
      adjustments[payload.sourceId] =
        Math.round(((adjustments[payload.sourceId] || 0) - payload.amount) * 100) /
        100;
      const tx: Transaction = {
        id,
        accountId: payload.sourceId,
        name: `ZELLE TO ${payload.recipientName.toUpperCase()}`,
        amount: -payload.amount,
        date: now,
        description: `ZELLE PAYMENT TO ${payload.recipientName.toUpperCase()} (${payload.recipientHandle})${memoNote}`,
        category: "Zelle®",
        status: payload.enrolled ? "Posted" : "Pending",
        method: "Zelle® P2P",
        reference: payload.reference,
        cancellableZelle: !payload.enrolled,
        zelleRecipient: payload.recipientHandle,
      };
      return { adjustments, transactions: [tx, ...current.transactions] };
    });
    setRecentTxIds((prev) => [id, ...prev].slice(0, 10));
    setTxGen((g) => g + 1);
  };

  const cancelPendingZelle = (txId: string) => {
    const target = ledger.transactions.find((t) => t.id === txId);
    if (!target || target.status !== "Pending" || !target.cancellableZelle) {
      return;
    }
    const refundAmount = Math.abs(target.amount);
    setLedger((current) => {
      const adjustments = { ...current.adjustments };
      adjustments[target.accountId] =
        Math.round(((adjustments[target.accountId] || 0) + refundAmount) * 100) /
        100;
      const transactions = current.transactions.map((t) =>
        t.id === txId
          ? {
              ...t,
              status: "Cancelled" as const,
              cancellableZelle: false,
              description: `${t.description} • CANCELLED & REFUNDED`,
            }
          : t,
      );
      return { adjustments, transactions };
    });
    setToast(`Cancelled pending Zelle® payment (${money(refundAmount)} refunded).`);
  };

  const createZelleRequest = (
    req: Omit<ZelleRequest, "id" | "date" | "status">,
  ) => {
    const now = new Date().toISOString().slice(0, 10);
    setZelleRequests((prev) => [
      {
        ...req,
        id: `zreq-${crypto.randomUUID()}`,
        date: now,
        status: "Requested",
      },
      ...prev,
    ]);
  };

  const markZelleRequestPaid = (reqId: string) => {
    const req = zelleRequests.find((r) => r.id === reqId);
    if (!req || req.status !== "Requested") return;
    const now = new Date().toISOString().slice(0, 10);
    const id = `zelle-in-${crypto.randomUUID()}`;
    setZelleRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: "Paid" } : r)),
    );
    setLedger((current) => {
      const adjustments = { ...current.adjustments };
      adjustments[req.accountId] =
        Math.round(((adjustments[req.accountId] || 0) + req.amount) * 100) / 100;
      const tx: Transaction = {
        id,
        accountId: req.accountId,
        name: `ZELLE FROM ${req.contactName.toUpperCase()}`,
        amount: req.amount,
        date: now,
        description: `ZELLE PAYMENT RECEIVED FROM ${req.contactName.toUpperCase()} (${req.handle})${req.memo ? ` • ${req.memo}` : ""}`,
        category: "Zelle®",
        status: "Posted",
        method: "Zelle® P2P",
        reference: `ZLP-${String(Math.floor(100000 + Math.random() * 900000))}`,
      };
      return { adjustments, transactions: [tx, ...current.transactions] };
    });
    setRecentTxIds((prev) => [id, ...prev].slice(0, 10));
    setTxGen((g) => g + 1);
    setToast(`Received ${money(req.amount)} via Zelle®.`);
  };

  const cancelZelleRequest = (reqId: string) => {
    setZelleRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: "Cancelled" } : r)),
    );
    setToast("Zelle® request cancelled.");
  };

  const zelleTransactions = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.category === "Zelle®" ||
          t.name.toUpperCase().includes("ZELLE"),
      ),
    [transactions],
  );

  /* ---- Alerts engine: settings thresholds drive real notifications ---- */
  const notifications = useMemo<BankNotification[]>(() => {
    const out: BankNotification[] = [];
    const push = (
      id: string,
      kind: BankNotification["kind"],
      title: string,
      body: string,
      date: string,
    ) => {
      if (dismissedNotifs.includes(id)) return;
      if (clearedAt && date <= clearedAt) return;
      out.push({ id, kind, title, body, date });
    };

    if (appSettings.securityAlerts) {
      for (const card of displayCustomerCards) {
        const st = cardPrefs[card.id] ?? getDefaultCardSettings(card.id);
        const active = card.active ?? st.on;
        if (st.reportedLost)
          push(`sec-lost-${card.id}`, "security", `${card.label} reported lost`,
            `Card ••${card.last4} was reported lost or stolen and locked. Order a replacement from Card Management.`, todayIso);
        else if (!active)
          push(`sec-lock-${card.id}`, "security", `${card.label} turned off`,
            `Card ••${card.last4} is currently off. New purchases and ATM withdrawals are blocked.`, todayIso);
        else if (st.travelNotices.length)
          push(`sec-travel-${card.id}`, "security", `Travel notice active on ••${card.last4}`,
            `${st.travelNotices.length} travel notice${st.travelNotices.length > 1 ? "s" : ""} on this card so it keeps working away from home.`, todayIso);
      }
    }

    if (appSettings.paymentReminders) {
      for (const a of ACCOUNTS) {
        if (!a.nextPayment && !a.minimumPayment) continue;
        const bal = balance(a.id);
        if (bal <= 0) continue;
        const amt = a.nextPayment ?? a.minimumPayment ?? 0;
        push(`pay-${a.id}`, "payment", `${a.name} payment due`,
          `${money(amt)} due ${a.dueDate ?? "soon"} on ${a.name} x${a.number}. Pay it from Bill pay & loans.`, todayIso);
      }
    }

    if (appSettings.lowBalanceAlert) {
      for (const a of ACCOUNTS) {
        if (a.kind !== "deposit") continue;
        const bal = balance(a.id);
        if (bal < appSettings.lowBalanceThreshold)
          push(`bal-${a.id}`, "balance", `Low balance in ${a.name}`,
            `${a.name} x${a.number} is at ${money(bal)}, under your ${money(appSettings.lowBalanceThreshold)} alert threshold.`, todayIso);
      }
    }

    const window = addDays(todayIso, -30);
    for (const t of transactions) {
      if (t.date < window) continue;
      if (appSettings.depositAlerts && t.amount > 0 && (t.category === "Deposit" || t.name.includes("DEPOSIT")))
        push(`dep-${t.id}`, "deposit", "Deposit received",
          `${money(t.amount)} credited to ${accountMap[t.accountId]?.name ?? "your account"} — ${t.name}.`, t.date);
      if (appSettings.largePurchaseAlert && t.amount <= -appSettings.largePurchaseThreshold)
        push(`buy-${t.id}`, "purchase", "Large purchase alert",
          `${money(Math.abs(t.amount))} at ${t.name} exceeded your ${money(appSettings.largePurchaseThreshold)} threshold.`, t.date);
      if (appSettings.txAlerts && t.category === "Zelle®" && t.amount > 0)
        push(`zelle-${t.id}`, "transfer", "Zelle® payment received",
          `${money(t.amount)} from ${t.name.replace(/^ZELLE FROM /i, "")} was deposited to your account.`, t.date);
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [appSettings, cardPrefs, displayCustomerCards, transactions, dismissedNotifs, clearedAt, todayIso]);

  const dismissNotification = (id: string) =>
    setDismissedNotifs((cur) => ({
      ids: cur.ids.includes(id) ? cur.ids : [...cur.ids, id],
      clearedAt: cur.clearedAt,
    }));
  const dismissAllNotifications = () =>
    setDismissedNotifs(() => ({
      ids: [],
      clearedAt: new Date().toISOString(),
    }));

  /* ---- Giving & Savings Center ---- */
  const createGoal = (g: Omit<SavingsGoal, "id" | "balance">) =>
    setGoals((cur) => [...cur, { ...g, id: `goal-${crypto.randomUUID()}`, balance: 0 }]);
  const updateGoal = (id: string, patch: Partial<SavingsGoal>) =>
    setGoals((cur) => cur.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const deleteGoal = (id: string) => setGoals((cur) => cur.filter((g) => g.id !== id));
  const recordDonation = (d: Omit<GivingDonation, "id" | "date" | "receipt" | "type">) => {
    const id = `give-${crypto.randomUUID()}`;
    const receipt = `GR-${String(Math.floor(100000 + Math.random() * 900000))}`;
    setDonations((cur) => [
      { ...d, id, date: todayIso, receipt, type: "donation" as const }, ...cur,
    ]);
    setLedger((current) => {
      const adjustments = { ...current.adjustments };
      adjustments[d.accountId] =
        Math.round(((adjustments[d.accountId] ?? 0) - d.amount) * 100) / 100;
      const tx: Transaction = {
        id, accountId: d.accountId,
        name: `DONATION — ${d.charityName.toUpperCase()}`, amount: -d.amount, date: todayIso,
        description: `GIVING CENTER DONATION TO ${d.charityName.toUpperCase()} (EIN ${d.charityEin})${d.anonymous ? " • ANONYMOUS" : ""}`,
        category: "Charitable Giving", status: "Posted", method: "Spiral Giving Network",
        reference: receipt,
      };
      return { adjustments, transactions: [tx, ...current.transactions] };
    });
    setRecentTxIds((prev) => [id, ...prev].slice(0, 10));
    setTxGen((g) => g + 1);
  };
  const recordRoundUp = (d: Omit<GivingDonation, "id" | "date" | "receipt" | "type">) => {
    setDonations((cur) => [
      { ...d, id: `ru-${crypto.randomUUID()}`, date: todayIso, receipt: `RU-${String(Math.floor(1000 + Math.random() * 9000))}`, type: "roundup" as const },
      ...cur,
    ]);
  };

  /* ---- Scheduler: recurring series recorded from transfers/payments ---- */
  const runScheduledNow = (item: ScheduledItem) => {
    recordOperation({
      kind: item.kind,
      sourceId: item.sourceId,
      destinationId: item.destinationId,
      amount: item.amount,
      payee: item.payee,
      memo: item.memo ? `${item.memo} (scheduled)` : "Scheduled",
      reference: item.reference,
      frequency: item.frequency,
    });
    setScheduled((cur) =>
      cur.map((s) => (s.reference === item.reference ? { ...s, startDate: nextOccurrence(item.frequency, item.startDate) } : s)),
    );
    setToast(`${money(item.amount)} ${item.kind} completed. Next: ${nextOccurrence(item.frequency, item.startDate)}.`);
  };
  const cancelScheduled = async (id: string) => {
    try {
      if (!previewMode) await apiCancelScheduled(id);
      setScheduled((cur) => cur.filter((s) => s.id !== id));
      setToast("Recurring instruction cancelled.");
    } catch (error) {
      if (error instanceof Error && error.message.includes("not found")) {
        setScheduled((cur) => cur.filter((s) => s.id !== id));
        setToast("Recurring instruction cancelled.");
      } else setToast(error instanceof Error ? error.message : "Unable to cancel this recurring instruction.");
    }
  };

  const verifyPin = async (pin: string) => {
    if (previewMode) {
      const valid = pin === "1234";
      if (valid) setAuthSession((cur) => ({ ...cur, pinVerified: true }));
      return valid;
    }
    try {
      const verified = await apiVerifyPin(pin);
      setAuthSession((current) => ({
        ...current,
        pinVerified: true,
        user: current.user ? { ...current.user, phone: verified.user.phone, address: verified.user.address } : null,
      }));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.toLowerCase().includes("incorrect")) return false;
      throw err;
    }
  };

  const lockCustomerSession = () => {
    setAuthSession((current) => ({
      ...current,
      pinVerified: false,
      user: current.user ? { ...current.user, phone: undefined, address: undefined } : null,
    }));
  };

  const unlockSession = () => {
    lastActivity.current = Date.now();
    setSessionLocked(false);
    setPinCooldownMessage("");
    setAuthSession((cur) => ({ ...cur, pinVerified: true }));
    go("home");
    setToast("Welcome back, " + firstName + ".");
  };

  /* ---- Auto-lock session timer (enforces Settings > Auto-lock) ---- */
  useEffect(() => {
    if (view === "passcode") return;
    const minutes = Number(appSettings.autoLock);
    if (!minutes) return;
    const limit = minutes * 60_000;
    const bump = () => {
      lastActivity.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const tick = window.setInterval(() => {
      if (Date.now() - lastActivity.current > limit) {
        if (!previewMode) void apiLockPin();
        lockCustomerSession();
        setSessionLocked(true);
        go("passcode");
        setToast("Locked after inactivity. Enter your passcode.");
        lastActivity.current = Date.now();
      }
    }, 5_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(tick);
    };
  }, [appSettings.autoLock, previewMode, view]);

  const lockNow = () => {
    lastActivity.current = Date.now();
    if (!previewMode) void apiLockPin();
    lockCustomerSession();
    setSessionLocked(true);
    go("passcode");
    setToast("Session locked. Enter your passcode.");
  };

  const removeProfile = () => {
    if (previewMode) {
      setToast("Profile removal is unavailable in the banking preview.");
      return;
    }
    const userId = authSession.user?.userId;
    if (userId) {
      const suffix = `:user:${encodeURIComponent(userId)}`;
      const oldKeys = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
        .filter((key): key is string => Boolean(key?.startsWith("bravera-mobile-") && key.endsWith(suffix)));
      oldKeys.forEach((key) => window.localStorage.removeItem(key));
    }
    void apiLogout();
    setAuthSession(EMPTY_SESSION);
    navigate("/login", { replace: true });
  };

  const saveContactProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const phone = contactDraft.phone.trim();
    const address = contactDraft.address.trim();
    const email = contactDraft.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setContactError("Enter a valid email address.");
      return;
    }
    const phoneDigits = phone.replace(/\D/g, "").length;
    if (phone && (phone.length > 32 || !/^\+?[0-9().\-\s]{7,32}$/.test(phone) || phoneDigits < 10 || phoneDigits > 15)) {
      setContactError("Enter a valid mobile number.");
      return;
    }
    if (address.length > 500) {
      setContactError("Mailing address must be 500 characters or fewer.");
      return;
    }
    setContactSaving(true);
    setContactError("");
    try {
      const result = await apiUpdateCustomerContact({ phone, address, email });
      const savedPhone = result.user.phone || "";
      const savedAddress = result.user.address || "";
      const savedEmail = result.user.email || email;
      setAuthSession((current) => ({
        ...current,
        user: current.user ? { ...current.user, email: savedEmail, phone: savedPhone, address: savedAddress } : null,
      }));
      setContactDraft({ phone: savedPhone, address: savedAddress, email: savedEmail });
      setEditingContact(false);
      setToast("Contact information updated.");
    } catch (error) {
      setContactError(error instanceof Error ? error.message : "Contact information could not be saved.");
    } finally {
      setContactSaving(false);
    }
  };

  const resetAccounts = async () => {
    const userId = authSession.user?.userId;
    const suffix = userId ? `:user:${encodeURIComponent(userId)}` : ":anonymous";
    try {
      const cacheKeys = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
        .filter((key): key is string => Boolean(key?.startsWith("bravera-mobile-") && key.endsWith(suffix)));
      cacheKeys.forEach((key) => window.localStorage.removeItem(key));
      window.localStorage.removeItem("bravera-mobile-messages");
    } catch {
      /* The in-memory reset still works if browser storage is unavailable. */
    }

    setLedger(EMPTY_LEDGER);
    setNotes(INITIAL_NOTES);
    setFlags({});
    setCardPrefs(DEFAULT_CARD_SETTINGS);
    setAppSettings(DEFAULT_APP_SETTINGS);
    setScheduled([]);
    setReadState({ ids: [], clearedAt: null });
    setGoals([{ id: "goal-1", name: "Emergency fund", accountId: "money-mk", target: 6000, balance: 3480.75, roundUpEnabled: true, roundUpSplitPct: 50 }]);
    setDonations([]);
    setDepositSwitch(null);
    setSwitchBills([]);
    setTaxDocs(DEFAULT_TAX_DOCS);
    setRewardsPoints(4820);
    setRedemptions([]);
    setStops(DEFAULT_STOP_PAYMENTS);
    setInstitutions(DEFAULT_INSTITUTIONS);
    setOdConsent({ optedIn: false });
    setIdTheftTier("t2");
    setPayees(DEFAULT_PAYEES);
    setBillPayments([]);
    setWireBeneficiaries(DEFAULT_WIRE_BENEFICIARIES);
    setWires([]);
    setEstmtEnrollment(DEFAULT_ESTATEMENT_ENROLLMENT);
    setZelleEnrollment(DEFAULT_ZELLE_ENROLLMENT);
    setZelleRequests([]);
    setFirstName(authSession.user?.first || "Customer");
    setHideBalances(false);
    setAttachments({});
    setConversationMessages([]);
    setConversationDraft("");
    setRecentTxIds([]);

    let refreshed = true;
    if (!previewMode) {
      const [accountData, ledgerData, scheduledData, cardData] = await Promise.all([
        apiGetAccounts(),
        apiGetLedger(),
        apiGetScheduled(),
        apiGetCustomerCards(),
      ]);
      if (accountData) {
        setRemoteAccounts(accountData.accounts.map((item) => ({ ...item, routingNumber: "084009519" })));
        setAccountsLoaded(true);
        setAccountsLoadFailed(false);
      } else {
        setAccountsLoadFailed(true);
        refreshed = false;
      }
      if (ledgerData) setLedger(withDesignTransactions({
        adjustments: ledgerData.adjustments ?? {},
        transactions: ledgerData.transactions ?? [],
      }));
      else refreshed = false;
      setScheduled(scheduledData ?? []);
      if (cardData) {
        setCustomerCards(cardData.cards);
        setCustomerCardsPersistent(cardData.persistent);
        setCustomerCardsLoaded(true);
        setCustomerCardsLoadFailed(false);
        customerCardsHaveSucceeded.current = true;
        setCardPrefs(() => {
          const next: CardPrefs = { ...DEFAULT_CARD_SETTINGS };
          for (const card of cardData.cards) {
            const defaults = getDefaultCardSettings(card.id);
            next[card.id] = { ...defaults, ...card.settings, on: card.settings?.on ?? defaults.on };
          }
          return next;
        });
      } else {
        setCustomerCardsLoadFailed(true);
        refreshed = false;
      }
    }

    closeSheet();
    setToast(previewMode
      ? "Local preview data reset to its defaults."
      : refreshed
        ? "Local cache cleared and account data refreshed."
        : "Local cache cleared, but some account data could not be refreshed.");
  };

  const applyPinCooldown = (error: unknown) => {
    if (!(error instanceof Error) || !error.message.toLowerCase().includes("15 minutes")) return;
    lockCustomerSession();
    setSessionLocked(true);
    setPinCooldownMessage(error.message);
    go("passcode");
  };

  const verifySettingsDevice = async (pin: string) => {
    if (previewMode) {
      if (pin !== "1234") throw new Error("That demo PIN is incorrect.");
      return;
    }
    try { await apiVerifyPin(pin); }
    catch (error) { applyPinCooldown(error); throw error; }
  };

  const changeSettingsPassword = async (currentPassword: string, newPassword: string) => {
    if (previewMode) throw new Error("Sign in to your own profile to change your password.");
    await apiChangePassword(currentPassword, newPassword);
  };

  const changeSettingsPin = async (currentPin: string, newPin: string) => {
    if (previewMode) throw new Error("PIN changes are unavailable in the shared preview.");
    try { await apiChangePin(currentPin, newPin); }
    catch (error) { applyPinCooldown(error); throw error; }
    setAppSettings((current) => ({ ...current, deviceVerified: false }));
    lockCustomerSession();
    setSessionLocked(true);
    go("passcode");
    setToast("PIN changed. Enter your new PIN to unlock banking.");
  };

  const sendSettingsFeedback = async (message: string) => {
    if (previewMode) {
      setConversationMessages((current) => [...current, {
        id: `preview-${crypto.randomUUID()}`, sender: "customer", body: message, createdAt: new Date().toISOString(),
      }]);
      setToast("Feedback saved for this local preview only; it was not sent to the bank.");
      return;
    }
    await apiSendCustomerMessage(message);
    setToast("Feedback sent to Bravera support.");
  };

  const sendConversationMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = conversationDraft.trim();
    if (!body || conversationSending) return;
    setConversationError("");
    setConversationSending(true);
    try {
      if (previewMode) {
        setConversationMessages((current) => [...current, {
          id: `preview-${crypto.randomUUID()}`, sender: "customer", body, createdAt: new Date().toISOString(),
        }]);
        setToast("Message saved for this local preview only; it was not sent to the bank.");
      } else {
        const result = await apiSendCustomerMessage(body);
        setConversationMessages((current) => [...current, {
          id: result.id, sender: "customer", body, createdAt: new Date().toISOString(),
        }]);
        setToast("Message sent to Bravera support.");
      }
      setConversationDraft("");
    } catch (err) {
      setConversationError(err instanceof Error ? err.message : "Your message could not be sent. Please try again.");
    } finally {
      setConversationSending(false);
    }
  };

  const matching = (item: Transaction) => {
    const textMatches =
      `${item.name} ${item.category || ""} ${notes[item.id] || ""} ${money(Math.abs(item.amount))}`
        .toLowerCase()
        .includes(query.toLowerCase());
    return (
      textMatches &&
      (activityFilter === "all" ||
        (activityFilter === "credits" ? item.amount > 0 : item.amount < 0))
    );
  };
  const history = transactions
    .filter((item) => item.accountId === account.id && matching(item))
    .sort((a, b) => b.date.localeCompare(a.date));
  const grouped = history.reduce<Record<string, Transaction[]>>(
    (groups, item) => {
      (groups[item.date] ||= []).push(item);
      return groups;
    },
    {},
  );
  const pendingTransactions = history.filter((item) => item.status === "Pending");
  const postedGrouped = history
    .filter((item) => item.status !== "Pending")
    .reduce<Record<string, Transaction[]>>((groups, item) => {
      (groups[item.date] ||= []).push(item);
      return groups;
    }, {});
  const overview = transactions
    .filter((item) => visibleAccountIds.includes(item.accountId))
    .slice(0, 6);

  const activeInspectedId =
    selectedTransaction?.id || (isDesktop && !params.has("transaction") ? history[0]?.id : undefined);

  const row = (
    item: Transaction,
    inOverview = false,
    index = 0,
  ) => (
    <TransactionRow
      key={`${txGen}-${item.id}`}
      transaction={item}
      account={accountMap[item.accountId]}
      note={notes[item.id]}
      attached={Boolean(attachments[item.id])}
      flagged={Boolean(flags[item.id])}
      overview={inOverview}
      selected={!inOverview && isDesktop && item.id === activeInspectedId}
      index={index}
      isNew={recentTxIds.includes(item.id)}
      onOpen={() => openTransaction(item)}
    />
  );

  // Statement summary calculation
  const statementAccount = accountMap[statementAcctId] || account;
  const statementTxs = transactions.filter(
    (t) =>
      t.accountId === statementAccount.id &&
      t.date.startsWith(statementPeriod),
  );
  const statementCredits = statementTxs
    .filter((t) => t.amount > 0)
    .reduce((s, t) => s + t.amount, 0);
  const statementDebits = statementTxs
    .filter((t) => t.amount < 0)
    .reduce((s, t) => s + Math.abs(t.amount), 0);
  const statementEnding = balance(statementAccount.id);
  const statementOpening =
    statementAccount.kind === "deposit"
      ? Math.max(0, statementEnding - statementCredits + statementDebits)
      : Math.max(0, statementEnding + statementCredits - statementDebits);

  const downloadStatement = () => {
    const lines = [
      `BRAVERA BANK — ACCOUNT STATEMENT`,
      `Account: ${statementAccount.name} (x${statementAccount.number})`,
      `Period: ${statementPeriod}`,
      `Opening Balance: ${money(statementOpening)}`,
      `Credits / Payments: +${money(statementCredits)}`,
      `Debits / Charges: -${money(statementDebits)}`,
      `Ending Balance: ${money(statementEnding)}`,
      ``,
      `TRANSACTIONS:`,
      ...statementTxs.map(
        (t) =>
          `${t.date}  ${t.name.padEnd(28)}  ${(t.amount > 0 ? "+" : "-") + money(Math.abs(t.amount))}`,
      ),
      ``,
      `Please retain this statement for your records.`,
    ].join("\n");
    const blob = new Blob([lines], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bravera-${statementAccount.id}-${statementPeriod}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setToast("Statement downloaded.");
  };

  const updateCard = (cardId: string, patch: Partial<CardSettings>) => {
    setCardPrefs((prev) => {
      const current = prev[cardId] || getDefaultCardSettings(cardId);
      return { ...prev, [cardId]: { ...current, ...patch } };
    });
  };
  const setCustomerCardOn = async (cardId: string, on: boolean, reportedLost = false) => {
    const card = customerCards.find((item) => item.id === cardId);
    if (customerCardsPersistent) {
      if (on && card?.active === false) {
        throw new Error("This card is locked by the bank. Contact support for assistance.");
      }
      await apiSetCustomerCardOn(cardId, on, reportedLost);
    }
    updateCard(cardId, { on, ...(reportedLost ? { reportedLost: true } : {}) });
  };
  const reorderCustomerCard = async (cardId: string) => {
    if (!customerCardsPersistent) throw new Error("Card ordering is unavailable for this demo profile. Please contact Bravera.");
    const replacement = await apiReorderCustomerCard(cardId);
    const refreshed = await apiGetCustomerCards();
    if (!refreshed) throw new Error("Your replacement was ordered, but the card list could not refresh. Please reload.");
    setCustomerCards(refreshed.cards);
    setCustomerCardsPersistent(refreshed.persistent);
    return replacement;
  };

  /* ---- Rewards: 1.5 pts per $1 on credit card purchases (Signature) ---- */
  const creditCardAccounts = displayAccounts.filter((a) => a.kind === "credit");
  const cardSpendByCard = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of creditCardAccounts) map.set(a.id, 0);
    for (const t of transactions) {
      if (t.amount < 0 && creditCardAccounts.some((a) => a.id === t.accountId))
        map.set(t.accountId, (map.get(t.accountId) ?? 0) + Math.abs(t.amount));
    }
    return map;
  }, [transactions, creditCardAccounts]);
  const redeemReward = (item: RewardItem) => {
    const pts = REWARD_CATALOG.find((r) => r.id === item.id)?.points ?? item.points;
    setRewardsPoints((cur) => cur - pts);
    setRedemptions((cur) => [
      {
        id: `rw-${crypto.randomUUID()}`,
        itemName: item.name, points: pts, value: item.value, category: item.category,
        date: todayIso, cardId: "credit-rewards",
        postingDays: item.category === "cash" ? 3 : item.category === "giftcard" ? 5 : 2,
      },
      ...cur,
    ]);
    if (item.category === "cash" && item.id === "rw-cash-50") {
      setLedger((current) => {
        const adjustments = { ...current.adjustments };
        adjustments.daily = Math.round(((adjustments.daily ?? 0) + item.value) * 100) / 100;
        const tx: Transaction = {
          id: `rwd-${crypto.randomUUID()}`, accountId: "daily",
          name: "REWARDS REDEMPTION", amount: item.value, date: todayIso,
          description: "SCORECARD REWARDS CASH BACK TO BRAVERA ACCOUNT",
          category: "Rewards", status: "Posted", method: "Scorecard Rewards", reference: "RWD-SCORECARD",
        };
        return { adjustments, transactions: [tx, ...current.transactions] };
      });
      setRecentTxIds((prev) => [`${todayIso}-rwd`, ...prev].slice(0, 10));
      setTxGen((g) => g + 1);
    }
  };

  const activeAccountObj = accountMap[activeAccount] || account;
  const infoAccount = view === "home" ? activeAccountObj : account;
  const primaryProfileAccount = displayAccounts[0];
  const cardContextAccount = view === "transactions" ? account : activeAccountObj;
  const activeCardId = cardForAccount(displayCustomerCards, cardContextAccount.id)?.id
    ?? firstAvailableCard(displayCustomerCards)?.id;
  const homeCard = cardForAccount(displayCustomerCards, activeAccountObj.id)
    ?? firstAvailableCard(displayCustomerCards);
  const manageCard = displayCustomerCards.find((card) => card.id === activeCardId)
    ?? firstAvailableCard(displayCustomerCards);
  const homeCardAccountName = homeCard
    ? (accountMap[homeCard.accountId]?.name || homeCard.accountName || homeCard.label)
    : "";
  const manageCardSubtitle = manageCard
    ? `${accountMap[manageCard.accountId]?.name || manageCard.accountName || manageCard.label} x${manageCard.last4}`
    : customerCardsLoadFailed
      ? "Card details unavailable"
      : customerCardsLoaded
        ? "No card assigned"
        : "Loading cards…";

  const renderDetailsPanel = (tx: Transaction, embedded = false) => (
    <TransactionDetails
      key={tx.id}
      transaction={tx}
      account={accountMap[tx.accountId]}
      allTransactions={transactions}
      embedded={embedded}
      onBack={() =>
        params.get("from") === "transactions"
          ? go("transactions", {
              account: tx.accountId,
            })
          : go("home")
      }
      note={notes[tx.id] || ""}
      onNote={(value) =>
        setNotes((current) => ({
          ...current,
          [tx.id]: value,
        }))
      }
      attachment={attachments[tx.id]}
      onAttachment={(value) =>
        setAttachments((current) => {
          const next = { ...current };
          if (value) next[tx.id] = value;
          else delete next[tx.id];
          return next;
        })
      }
      flagged={Boolean(flags[tx.id])}
      onToggleFlag={() =>
        setFlags((current) => ({
          ...current,
          [tx.id]: !current[tx.id],
        }))
      }
      onCancelZelle={() => cancelPendingZelle(tx.id)}
      onOpenSheet={(sh) => setSheet(sh)}
      notify={setToast}
    />
  );

  if (!previewMode && authSession.signedIn && !authSession.pinVerified) {
    return (
      <div className="bank-native bank-stage" data-online-banking>
        <div className="bank-phone">
          <PasscodeGate
            hasPin={authSession.hasPin !== false}
            onVerify={verifyPin}
            onUnlock={unlockSession}
            notice={pinCooldownMessage}
          />
        </div>
      </div>
    );
  }

  if (!accountsLoaded) return <main className="customer-loading" role="status">Loading your accounts…</main>;
  if (accountsLoadFailed) return <main className="customer-loading"><p role="alert">We couldn’t load your accounts. Check your connection and try again.</p><button onClick={() => window.location.reload()}>Try again</button></main>;
  if (remoteAccounts.length === 0) {
    return (
      <div className="bank-native bank-stage" data-online-banking>
        <div className="bank-phone">
          <div className="bank-phone-scroll">
            <section className="bank-dashboard-hero">
              <div className="bank-dashboard-topbar">
                <span className="bank-brand-title">Bravera Bank</span>
                <span className="bank-topbar-spacer" />
              </div>
              <div className="bank-greeting">
                <h1>Hi, {firstName}</h1>
                <span className="bank-avatar-initials" aria-label={customerName}>
                  {customerInitials}
                </span>
              </div>
              <div className="bank-section-heading bank-account-totals-heading">
                <h2>Account totals</h2>
              </div>
              <AccountTotalsCarousel
                accountCount={cashAccounts.length}
                totalCash={totalCash}
                hideBalances={hideBalances}
                onCashClick={() => setSheet("create-account")}
                onViewAll={() => setSheet("create-account")}
                onAddAccount={() => setSheet("create-account")}
              />
            </section>
            <div className="bank-overview-content">
              <section className="bank-card bank-empty-accounts-card">
                <div className="bank-card-heading"><h2>Start with your first account</h2></div>
                <p className="bank-card-body">Open a checking, savings, or business checking account. It will appear in your account list and in Bravera admin tools so an administrator can fund it.</p>
                <button type="button" className="bank-primary-button" onClick={() => setSheet("create-account")}>
                  <Plus size={18} /> Add account
                </button>
              </section>
            </div>
          </div>
          {sheet === "create-account" && (
            <NativeSheet title="Add an account" onClose={closeSheet}>
              <CustomerAccountOpeningForm
                previewMode={previewMode}
                onCreated={handleCustomerAccountCreated}
              />
            </NativeSheet>
          )}
          {toast && (
            <div className="bank-toast" role="status">
              <Check size={18} />
              <span>{toast}</span>
              <button type="button" aria-label="Dismiss notification" onClick={() => setToast("")}>
                <X size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bank-native ${desktopLayout ? "bank-is-desktop" : "bank-stage"}`}
      data-online-banking
    >
      {desktopLayout ? (
        <DesktopDashboard
          type={type}
          view={view}
          accountIds={visibleAccountIds}
          activeAccount={activeAccount}
          onSelectActiveAccount={setActiveAccount}
          account={account}
          firstName={firstName}
          lastName={customerLastName}
          hideBalances={hideBalances}
          onToggleHideBalances={() => setHideBalances((v) => !v)}
          balance={balance}
          txLoading={txLoading}
          onRefreshTx={triggerTxLoad}
          overview={overview}
          grouped={grouped}
          history={history}
          renderRow={row}
          query={query}
          onQueryChange={setQuery}
          searchOpen={searchOpen}
          hasSearchParam={params.has("search")}
          onToggleSearch={toggleSearch}
          activityFilter={activityFilter}
          onActivityFilterChange={(val) => {
            setActivityFilter(val);
            triggerTxLoad(220);
          }}
          onClearFilters={() => {
            setQuery("");
            setActivityFilter("all");
          }}
          selectedTransaction={selectedTransaction}
          renderDetailsInspector={(tx) => renderDetailsPanel(tx, true)}
          showFullAcct={showFullAcct}
          onToggleFullAcct={() => setShowFullAcct((v) => !v)}
          onCopyText={copyText}
          cards={displayCustomerCards}
          cardPrefs={cardPrefs}
          onToggleCardLock={(cardId, active) => { void setCustomerCardOn(cardId, active).catch((error: unknown) => setToast(error instanceof Error ? error.message : "Card status could not be updated.")); }}
          zelleEnrollment={zelleEnrollment}
          onGo={go}
          onOpenAccount={openAccount}
          onOpenSheet={(s) => {
            if (s === "profile") setNameDraft(firstName);
            if (s === "statements")
              setStatementAcctId(
                view === "transactions" ? account.id : activeAccount,
              );
            setSheet(s);
          }}
          onVerifyPin={verifyPin}
          hasPin={authSession.hasPin !== false}
          onUnlockPasscode={unlockSession}
          onLockSession={lockNow}
          notificationCount={notifications.length}
          scheduledCount={scheduled.length}
          givingCount={goals.length + donations.length}
          linkedCount={institutions.length}
          stopsCount={stops.length}
          rewardsPoints={rewardsPoints}
        />
      ) : (
      <div className="bank-phone">
        {view === "home" && (
          <div className={`bank-home-sticky-header ${scrollTop >= 20 ? "is-scrolled" : ""}`}>
            <button type="button" className="bank-circle-button" aria-label="Open menu" onClick={() => setSheet("menu")}>
              <Menu size={22} strokeWidth={2.2} />
            </button>
            <span>Bravera Bank</span>
            <span className="bank-topbar-spacer" />
          </div>
        )}
        <div
          className="bank-phone-scroll"
          ref={scroller}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          <div
            className="bank-view-enter"
            key={`${type}-${view}-${params.get("transaction") || ""}`}
          >
            {view === "home" && (
              <>
                <section className="bank-dashboard-hero">
                  <div className="bank-dashboard-topbar">
                    <button
                      type="button"
                      className="bank-circle-button"
                      aria-label="Open menu"
                      onClick={() => setSheet("menu")}
                    >
                      <Menu size={22} strokeWidth={2.2} />
                    </button>
                    <span className="bank-brand-title">Bravera Bank</span>
                    <span className="bank-topbar-spacer" />
                  </div>
                  <div className="bank-greeting">
                    <h1>Hi, {firstName}</h1>
                    <button
                      className="bank-avatar-initials"
                      onClick={() => go("profile", { from: "home" })}
                      aria-label="Open profile"
                    >
                      {customerInitials}
                    </button>
                  </div>
                  <div className="bank-section-heading bank-account-totals-heading">
                    <h2>Account totals</h2>
                    <button
                      type="button"
                      className="bank-more-button"
                      aria-label="Account options"
                      onClick={() => setSheet("options")}
                    >
                      <span /><span /><span />
                    </button>
                  </div>
                  <AccountTotalsCarousel
                    accountCount={cashAccounts.length}
                    totalCash={totalCash}
                    hideBalances={hideBalances}
                    onCashClick={() => go("accounts")}
                    onViewAll={() => go("accounts")}
                    onAddAccount={() => setSheet("create-account")}
                  />
                  <div className="bank-quick-actions">
                    {(
                      [
                        ["transfer", "Transfer", ArrowLeftRight],
                        ["pay", "Pay", ReceiptDollar],
                        ["message", "Message", MessageSquarePlus],
                        ["documents", "Documents", FileText],
                      ] as const
                    ).map(([action, title, Icon]) => (
                      <button
                        key={action}
                        onClick={() => {
                          if (action === "documents") go("documents");
                          else if (action === "pay") go("payees", { from: "home" });
                          else if (action === "message") go("conversation", { from: "home" });
                          else setSheet(action as Sheet);
                        }}
                      >
                        <Icon size={26} strokeWidth={1.6} />
                        <span>{title}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="bank-overview-content">
                  {/* Switch Kit */}
                  <section className="bank-card bank-switchkit-card">
                    <div className="bank-card-heading">
                      <h2>Switch Kit</h2>
                      <button type="button" className="bank-more-button" aria-label="Switch Kit options" onClick={() => setSheet("switchkit")}>
                        <span /><span /><span />
                      </button>
                    </div>
                    <p className="bank-card-subtitle">Move Paychecks and Auto Payments with Ease</p>
                    <p className="bank-card-body">
                      Easily transfer your direct deposit and recurring payments to one place. The Switch Kit walks you through each step—securely and on your timeline. Less juggling. More simplicity.
                    </p>
                    <button type="button" className="bank-outline-button" onClick={() => setSheet("switchkit")}>
                      Switch Now
                    </button>
                    <p className="bank-powered-by">
                      <PinwheelMark /> Powered by Pinwheel
                    </p>
                  </section>

                  {/* Bulletin */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Bulletin</h2>
                      <button type="button" className="bank-more-button" aria-label="Bulletin options">
                        <span /><span /><span />
                      </button>
                    </div>
                    <img className="bank-card-image bank-bulletin-image" src={MOBILE_ASSETS.bulletin} alt="Two people working at a laptop" />
                    <p className="bank-card-title">Skip the wait—your tax statements can now be delivered digitally!</p>
                    <p className="bank-card-body">
                      Switch to eStatements for faster access to your tax documents. Click below for step-by-step enrollment instructions.
                    </p>
                    <button type="button" className="bank-grey-button" onClick={() => setSheet("estatements")}>
                      Enroll Now
                    </button>
                  </section>

                  {/* Savings Center */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Savings Center</h2>
                      <button type="button" className="bank-more-button" aria-label="Savings Center options" onClick={() => setSheet("give")}>
                        <span /><span /><span />
                      </button>
                    </div>
                    <img className="bank-card-image bank-savings-image" src={MOBILE_ASSETS.savingsCoins} alt="Coins falling" />
                    <p className="bank-card-title">Round up and save. It's easy.</p>
                    <p className="bank-card-body">
                      Save money with every transaction, automatically. Round Up for Savings is the easiest way to grow your savings, without lifting a finger.
                    </p>
                    <button type="button" className="bank-gold-button" onClick={() => setSheet("give")}>
                      Start Rounding Up for Savings
                    </button>
                  </section>

                  {/* Transactions */}
                  <section className="bank-card" aria-busy={txLoading}>
                    <div className="bank-card-heading">
                      <h2>Transactions</h2>
                      <div className="bank-card-heading-actions">
                        <button type="button" className="bank-icon-button" aria-label="Search transactions" onClick={() => go("transactions", { account: activeAccount, search: "true" })}>
                          <Search size={20} />
                        </button>
                        <button type="button" className="bank-more-button" aria-label="Transaction options">
                          <span /><span /><span />
                        </button>
                      </div>
                    </div>
                    {txLoading ? (
                      <TransactionSkeleton rows={4} overview />
                    ) : (
                      <div className="bank-transaction-list">
                        {overview.slice(0, 5).map((item, i) => row(item, true, i))}
                      </div>
                    )}
                  </section>

                  {/* Giving Center */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Giving Center</h2>
                      <button type="button" className="bank-more-button" aria-label="Giving Center options" onClick={() => setSheet("give")}>
                        <span /><span /><span />
                      </button>
                    </div>
                    <button type="button" className="bank-giving-hero" onClick={() => setSheet("give")} aria-label="Open Giving Center">
                      <img src={MOBILE_ASSETS.givingCenter} alt="Turn the Season of Giving Into a Season of Hope — zero dollars raised" />
                    </button>
                    <div className="bank-giving-buttons">
                      <button type="button" className="bank-outline-gold-button" onClick={() => setSheet("give")}>
                        Visit Giving Center
                      </button>
                      <button type="button" className="bank-gold-button" onClick={() => setSheet("give")}>
                        Donate
                      </button>
                    </div>
                    <div className="bank-charity-icons">
                      <span className="bank-charity-icon bank-charity-green"><TreePine size={18} /></span>
                      <span className="bank-charity-icon bank-charity-orange"><Soup size={18} /></span>
                      <span className="bank-charity-icon bank-charity-blue"><Droplets size={18} /></span>
                    </div>
                    <p className="bank-charity-text">
                      Donate with every purchase.<br />
                      <button type="button" className="bank-charity-link" onClick={() => setSheet("give")}>
                        Learn how to Round Up for Charity
                      </button>
                    </p>
                  </section>

                  {/* Messages */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Messages</h2>
                      <div className="bank-card-heading-actions">
                        <button type="button" className="bank-icon-button" aria-label="New message" onClick={() => go("conversation", { from: "home" })}>
                          <MessageSquarePlus size={20} />
                        </button>
                        <button type="button" className="bank-more-button" aria-label="Messages options">
                          <span /><span /><span />
                        </button>
                      </div>
                    </div>
                    <div className="bank-message-list">
                      <button type="button" className="bank-message-row" onClick={() => go("conversation", { from: "home" })}>
                        <span className="bank-message-avatar-stack" aria-hidden="true">
                          <img src={MOBILE_ASSETS.supportJill} alt="" />
                          <img src={MOBILE_ASSETS.supportHayley} alt="" />
                        </span>
                        <span className="bank-message-main">
                          <strong>Blythe, Jenifer</strong>
                          <small>Ok thank you</small>
                        </span>
                        <time>2:08 PM</time>
                      </button>
                      <button type="button" className="bank-message-row" onClick={() => go("conversation", { from: "home" })}>
                        <span className="bank-message-icon"><ShieldAlert size={22} /></span>
                        <span className="bank-message-main">
                          <strong>Poncraduebte</strong>
                          <small>Dorem ipsum thir noctice and err uating dotennesS Copucting meath eo urime ney.</small>
                        </span>
                        <time>5:0P AM</time>
                      </button>
                      <button type="button" className="bank-message-row" onClick={() => go("conversation", { from: "home" })}>
                        <span className="bank-message-icon"><ShieldAlert size={22} /></span>
                        <span className="bank-message-main">
                          <strong>Purchase aleer</strong>
                          <small>Dorem ipsum dot ende itom pormar tendty Sepering vricin</small>
                        </span>
                        <time>Thursday</time>
                      </button>
                      <button type="button" className="bank-message-row" onClick={() => go("conversation", { from: "home" })}>
                        <span className="bank-message-icon"><FileText size={22} /></span>
                        <span className="bank-message-main">
                          <strong>Pocterr natter</strong>
                          <small>The nuny come diterted cencie lior came lineeces besh opa form.</small>
                        </span>
                        <time>26, 2024</time>
                      </button>
                    </div>
                    <button type="button" className="bank-grey-button" onClick={() => go("conversation", { from: "home" })}>
                      See more
                    </button>
                  </section>

                  {/* Transfers */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Transfers</h2>
                      <button type="button" className="bank-more-button" aria-label="Transfers options" onClick={() => go("transfers")}>
                        <span /><span /><span />
                      </button>
                    </div>
                    <button type="button" className="bank-card-action-row" onClick={() => setSheet("transfer")}>
                      <ArrowLeftRight size={22} />
                      <span>Make a transfer</span>
                    </button>
                    <div className="bank-empty-note">
                      <ArrowLeftRight size={22} />
                      <p>No transfers scheduled.</p>
                    </div>
                  </section>

                  {/* Bill pay */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Bill pay</h2>
                      <button type="button" className="bank-more-button" aria-label="Bill pay options" onClick={() => go("payees", { from: view })}>
                        <span /><span /><span />
                      </button>
                    </div>
                    <button type="button" className="bank-card-action-row" onClick={() => go("payees", { from: view })}>
                      <ReceiptDollar size={22} />
                      <span>Make a payment</span>
                    </button>
                    <div className="bank-empty-note">
                      <ReceiptDollar size={22} />
                      <p>No recent payments</p>
                    </div>
                  </section>

                  {/* Card management */}
                  <section className="bank-card">
                    <div className="bank-card-heading">
                      <h2>Card management</h2>
                      <div className="bank-card-heading-actions">
                        <img className="bank-card-management-travel-icon" src={MOBILE_ASSETS.cardManagementIcons.travelNotice} alt="" aria-hidden="true" />
                        <button type="button" className="bank-more-button" aria-label="Card management options" onClick={() => go("manage-card", { from: view })}>
                          <span /><span /><span />
                        </button>
                      </div>
                    </div>
                    <p className="bank-card-muted">
                      {homeCard
                        ? `${homeCardAccountName} x${homeCard.last4}`
                        : customerCardsLoadFailed
                          ? "Card details unavailable"
                          : customerCardsLoaded
                            ? "No card assigned"
                            : "Loading cards…"}
                    </p>
                    <button type="button" className="bank-card-holder-row" onClick={() => go("manage-card", { from: view })}>
                      <img className="bank-card-management-card-icon" src={MOBILE_ASSETS.cardManagementIcons.cardholderCard} alt="" aria-hidden="true" />
                      <span>
                        <strong>{homeCard ? homeCard.holder.toUpperCase() : "Manage your cards"}</strong>
                        <small>{homeCard ? `•••• •••• •••• ${homeCard.last4}` : "View cards linked to your accounts"}</small>
                      </span>
                    </button>
                  </section>

                  {/* Bottom logo card */}
                  <section className="bank-card bank-footer-card">
                    <img src={MOBILE_ASSETS.sidebarLogo} alt="Bravera Bank" className="bank-footer-logo" />
                    <div className="bank-footer-actions">
                      <button type="button" onClick={() => setSheet("locations")}>
                        <MapPin size={22} />
                        <span>Locations</span>
                      </button>
                      <button type="button" onClick={() => window.location.href = "tel:8774836811"}>
                        <Phone size={22} />
                        <span>Call</span>
                      </button>
                      <button type="button" onClick={() => go("conversation", { from: "home" })}>
                        <MessageSquarePlus size={22} />
                        <span>Message</span>
                      </button>
                      <button type="button" onClick={() => go("settings")}>
                        <Info size={22} />
                        <span>Info</span>
                      </button>
                    </div>
                  </section>
                  <BankNotice />
                </div>
              </>
            )}

            {view === "documents" && (
              <section className="bank-standalone-page bank-documents-page">
                <header className="bank-screen-header">
                  <button type="button" className="bank-circle-button" aria-label="Go back" onClick={() => goBack("home")}>
                    <ChevronLeft size={26} />
                  </button>
                  <h1>Documents</h1>
                  <button type="button" className="bank-circle-button" aria-label="Filter documents" onClick={() => setToast("Showing documents for 2026.")}>
                    <SlidersHorizontal size={22} />
                  </button>
                </header>
                <div className="bank-documents-content">
                  <h2>2026</h2>
                  <div className="bank-document-list">
                    {DOCUMENT_ROWS.map((doc) => (
                      <article className="bank-document-row" key={doc.title}>
                        <button type="button" className="bank-document-main" onClick={() => downloadDocument(doc.title)}>
                          <strong>{doc.title}</strong>
                          <small>{doc.type}, Daily x5944</small>
                        </button>
                        <button type="button" className="bank-document-download" aria-label={`Download ${doc.title}`} onClick={() => downloadDocument(doc.title)}>
                          <Download size={23} strokeWidth={1.7} />
                        </button>
                      </article>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {view === "payees" && (
              <section className="bank-standalone-page bank-payee-page">
                <header className="bank-screen-header">
                  <button type="button" className="bank-circle-button" aria-label="Close select payee" onClick={() => goBack("home")}>
                    <X size={24} />
                  </button>
                  <h1>Select payee</h1>
                  <div className="bank-topbar-pill-actions">
                    <button type="button" aria-label="Filter payees" onClick={() => setShowPayeeFilter((value) => !value)}>
                      <ListFilter size={20} />
                    </button>
                    <button type="button" aria-label="Add payee" onClick={() => { setBillPayInitialTab("payees"); setSheet("billpay"); }}>
                      <Plus size={25} strokeWidth={1.8} />
                    </button>
                  </div>
                </header>
                {showPayeeFilter && (
                  <div className="bank-payee-search">
                    <Search size={18} />
                    <input autoFocus aria-label="Search payees" placeholder="Search payees" value={payeeFilter} onChange={(event) => setPayeeFilter(event.target.value)} />
                    <button type="button" aria-label="Close payee search" onClick={() => { setShowPayeeFilter(false); setPayeeFilter(""); }}><X size={17} /></button>
                  </div>
                )}
                {payees.length === 0 ? (
                  <div className="bank-empty-state bank-payee-empty">
                    <UserRoundX size={52} strokeWidth={1.3} />
                    <h2>No payees</h2>
                    <p>You do not have any payees yet.</p>
                  </div>
                ) : (
                  <div className="bank-payee-list">
                    {payees.filter((payee) => `${payee.name} ${payee.nickname ?? ""}`.toLowerCase().includes(payeeFilter.toLowerCase())).map((payee) => (
                      <button type="button" key={payee.id} className="bank-payee-row" onClick={() => { setBillPayInitialTab("pay"); setSheet("billpay"); }}>
                        <span className="bank-payee-initial">{payee.name.slice(0, 1)}</span>
                        <span><strong>{payee.nickname || payee.name}</strong><small>{payee.name}</small></span>
                        <ChevronRight size={18} />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {view === "profile" && (
              <section className="bank-standalone-page bank-profile-page">
                <header className="bank-screen-header bank-profile-header">
                  <button type="button" className="bank-circle-button" aria-label="Close profile" onClick={() => goBack("home")}>
                    <X size={24} />
                  </button>
                  <h1>Profile</h1>
                  <span className="bank-header-placeholder" />
                </header>
                <div className="bank-profile-content">
                  <div className="bank-profile-identity">
                    <div className="bank-profile-initials">{customerInitials}</div>
                    <button type="button" className="bank-profile-edit" aria-label="Edit profile name" onClick={() => { setNameDraft(firstName); setEditingProfile((value) => !value); }}>
                      <Pencil size={16} />
                    </button>
                    <h2>{customerName}</h2>
                  </div>
                  {editingProfile && (
                    <form className="bank-profile-edit-form" onSubmit={(event) => { event.preventDefault(); if (nameDraft.trim()) { setFirstName(nameDraft.trim().slice(0, 20)); setEditingProfile(false); setToast("Profile updated."); } }}>
                      <label htmlFor="profile-first-name">Preferred name</label>
                      <input id="profile-first-name" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} maxLength={20} />
                      <button type="submit">Save</button>
                    </form>
                  )}
                  <div className="bank-profile-row">
                    <span>Preferred name</span><span className="bank-profile-row-value">{firstName || "Not provided"} <ChevronRight size={18} /></span>
                  </div>
                  <h3 className="bank-profile-section-label">Account details</h3>
                  <div className="bank-profile-row"><span>Primary account</span><span className="bank-profile-row-value">{primaryProfileAccount ? `${primaryProfileAccount.name} · ${primaryProfileAccount.fullNumber || formatMaskedAccountNumber(primaryProfileAccount.number)}` : "Not available"}</span></div>
                  <p className="bank-profile-note">{primaryProfileAccount?.fullNumber ? "Full account number for your primary account. Contact Bravera to change account details." : "Only the masked account number is available for this account. Account numbers are managed by Bravera."}</p>
                  <h3 className="bank-profile-section-label">
                    <span>Contact</span>
                    {!previewMode && <button type="button" className="bank-profile-section-action" aria-expanded={editingContact} onClick={() => {
                      if (!editingContact) setContactDraft({ phone: authSession.user?.phone || "", address: authSession.user?.address || "", email: authSession.user?.email || "" });
                      setContactError("");
                      setEditingContact((open) => !open);
                    }}>{editingContact ? "Cancel" : "Edit"}</button>}
                  </h3>
                  <div className="bank-profile-contact-card">
                    <div><span>Address</span><span className="bank-profile-row-value bank-profile-address-value">{authSession.user?.address?.trim() || "Not provided"}</span></div>
                    <div><span>Email</span><span className="bank-profile-row-value">{authSession.user?.email || "Not provided"}</span></div>
                    <div><span>Mobile</span><span className="bank-profile-row-value">{authSession.user?.phone?.trim() || "Not provided"}</span></div>
                  </div>
                  <p className="bank-profile-note">Add or update the mailing address and mobile number on file. These details help Bravera reach you about your accounts.</p>
                  {editingContact && !previewMode && (
                    <form className="bank-profile-contact-form" onSubmit={saveContactProfile}>
                      <label htmlFor="profile-email">Email address</label>
                      <input id="profile-email" type="email" autoComplete="email" maxLength={254} value={contactDraft.email} onChange={(event) => setContactDraft((current) => ({ ...current, email: event.target.value }))} required />
                      <label htmlFor="profile-mailing-address">Mailing address</label>
                      <textarea id="profile-mailing-address" autoComplete="street-address" maxLength={500} rows={3} value={contactDraft.address} onChange={(event) => setContactDraft((current) => ({ ...current, address: event.target.value }))} placeholder="Street, city, state, ZIP" />
                      <label htmlFor="profile-mobile-number">Mobile number</label>
                      <input id="profile-mobile-number" type="tel" autoComplete="tel" maxLength={32} value={contactDraft.phone} onChange={(event) => setContactDraft((current) => ({ ...current, phone: event.target.value }))} placeholder="10-digit mobile number" />
                      {contactError && <p className="bank-profile-contact-error" role="alert">{contactError}</p>}
                      <div className="bank-profile-contact-actions">
                        <button type="button" className="bank-profile-contact-cancel" disabled={contactSaving} onClick={() => { setEditingContact(false); setContactError(""); }}>Cancel</button>
                        <button type="submit" className="bank-profile-contact-save" disabled={contactSaving}>{contactSaving ? "Saving…" : "Save contact details"}</button>
                      </div>
                    </form>
                  )}
                </div>
              </section>
            )}

            {view === "settings" && (
              <section className="bank-standalone-page bank-settings-page">
                <header className="bank-dashboard-topbar bank-settings-topbar">
                  <button type="button" className="bank-circle-button" aria-label="Open menu" onClick={() => setSheet("menu")}>
                    <Menu size={22} strokeWidth={2.2} />
                  </button>
                  <span className="bank-page-brand-title">Settings</span>
                  <span className="bank-topbar-spacer" />
                </header>
                <SettingsPanel
                  settings={appSettings}
                  onChange={(patch) => setAppSettings((cur) => ({ ...cur, ...patch }))}
                  firstName={firstName}
                  lastName={customerLastName}
                  phone={authSession.user?.phone || ""}
                  onReset={resetAccounts}
                  onPasscode={lockNow}
                  onOpenProfile={() => go("profile", { from: "settings" })}
                  onRemoveProfile={removeProfile}
                  notify={setToast}
                  previewMode={previewMode}
                  accounts={displayAccounts}
                  cards={displayCustomerCards}
                  cardPrefs={cardPrefs}
                  onChangeCard={updateCard}
                  onOpenAccounts={() => go("accounts")}
                  onAddAccount={() => setSheet("linked")}
                  onVerifyDevice={verifySettingsDevice}
                  onChangePassword={changeSettingsPassword}
                  onChangePin={changeSettingsPin}
                  onSendFeedback={sendSettingsFeedback}
                />
              </section>
            )}

            {view === "conversation" && (
              <section className="bank-standalone-page bank-conversation-page">
                <header className="bank-screen-header bank-conversation-header">
                  <button type="button" className="bank-circle-button" aria-label="Go back" onClick={() => goBack("home")}>
                    <ChevronLeft size={26} />
                  </button>
                  <h1>New conversation</h1>
                  <button type="button" className="bank-circle-button" aria-label="Close conversation" onClick={() => goBack("home")}>
                    <X size={24} />
                  </button>
                </header>
                <div className="bank-conversation-intro">
                  <h2>Bravera Bank</h2>
                  <div className="bank-conversation-agents">
                    {([
                      ["Jill", MOBILE_ASSETS.supportJill],
                      ["Hayley", MOBILE_ASSETS.supportHayley],
                      ["Jensen", MOBILE_ASSETS.supportJensen],
                    ] as const).map(([name, image]) => (
                      <div key={name}>
                        <img src={image} alt={`${name}, Bravera support`} />
                        <span>{name}</span>
                      </div>
                    ))}
                  </div>
                  <h3>We typically reply within 1 hour</h3>
                  <p>We typically respond within 1 hour during regular business hours (Mon-Fri, 8am-5pm CST.)</p>
                </div>
                <div className="bank-conversation-messages" aria-live="polite" aria-busy={conversationLoading}>
                  {conversationLoading && <p className="bank-conversation-system-message" role="status">Loading your conversation…</p>}
                  {conversationError && <p className="bank-settings-error" role="alert">{conversationError}</p>}
                  {conversationMessages.map((message) => <p key={message.id} className={`bank-conversation-message ${message.sender === "staff" ? "from-staff" : "from-customer"}`}>{message.body}</p>)}
                </div>
                <form className="bank-conversation-compose" onSubmit={sendConversationMessage}>
                  <button type="button" aria-label="Add attachment" onClick={() => setToast("Attachments are not available in this preview.")}><Plus size={24} /></button>
                  <input aria-label="Type a message" placeholder="Type a message" value={conversationDraft} onChange={(event) => setConversationDraft(event.target.value)} maxLength={4000} />
                  <button type="submit" aria-label="Send message" disabled={!conversationDraft.trim() || conversationSending}><Send size={23} /></button>
                </form>
              </section>
            )}

            {view === "manage-card" && (
              <section className="bank-standalone-page bank-manage-card-page">
                <header className="bank-screen-header bank-manage-card-header">
                  <button type="button" className="bank-circle-button" aria-label="Go back" onClick={() => goBack("home")}>
                    <ChevronLeft size={26} />
                  </button>
                  <h1>Manage card<small>{manageCardSubtitle}</small></h1>
                  <span className="bank-header-placeholder" />
                </header>
                <CardManagement
                  cards={displayCustomerCards}
                  prefs={cardPrefs}
                  initialCardId={activeCardId || undefined}
                  onChange={updateCard}
                  onToggleActive={setCustomerCardOn}
                  onReorder={reorderCustomerCard}
                  notify={setToast}
                  loading={!customerCardsLoaded}
                  loadError={customerCardsLoadFailed}
                />
              </section>
            )}

            {view === "transactions" && (
              <section className="bank-standalone-page bank-transactions-page" aria-busy={txLoading}>
                <header className="bank-screen-header">
                  <button type="button" className="bank-circle-button" aria-label="Go back" onClick={() => go("home")}>
                    <ChevronLeft size={26} />
                  </button>
                  <h1>Transactions</h1>
                  <button type="button" className="bank-circle-button" aria-label="Filter transactions" onClick={() => setSearchOpen((open) => !open)}>
                    <ListFilter size={22} />
                  </button>
                </header>
                {searchOpen && (
                  <div className="bank-transaction-filters">
                    <label>
                      <span className="sr-only">Filter transactions</span>
                      <select value={activityFilter} onChange={(event) => setActivityFilter(event.target.value)}>
                        <option value="all">All transactions</option>
                        <option value="debits">Money out</option>
                        <option value="credits">Money in</option>
                      </select>
                    </label>
                    <button type="button" onClick={() => { setQuery(""); setActivityFilter("all"); }}>Clear filters</button>
                  </div>
                )}
                <p className="bank-transactions-interaction-hint">Select a transaction to view details, add a note, or report an issue.</p>
                <div className="bank-history-content bank-history-content-full">
                  {txLoading ? (
                    <TransactionSkeleton groups={2} />
                  ) : (
                    <>
                      {pendingTransactions.length > 0 && (
                        <section className="bank-date-group bank-pending-group">
                          <h2>Pending</h2>
                          {pendingTransactions.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="bank-pending-transaction-row"
                              onClick={() => openTransaction(item)}
                              aria-label={`View details for pending ${item.name}. ${item.amount > 0 ? "Credit" : "Debit"} of ${money(Math.abs(item.amount))} on ${dateLabel(item.date, "full")}, ${accountMap[item.accountId]?.name ?? "Daily"}.`}
                            >
                              <span className="bank-pending-transaction-name">{item.name}...</span>
                              <strong>{money(Math.abs(item.amount))}</strong>
                              <small>{accountMap[item.accountId]?.name ?? "Daily"}</small>
                              <ChevronRight className="bank-pending-transaction-chevron" size={18} aria-hidden="true" />
                            </button>
                          ))}
                        </section>
                      )}
                      {Object.entries(postedGrouped).map(([date, items], groupIndex) => (
                        <section className="bank-date-group" key={date}>
                          <h2>{new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</h2>
                          <div className="bank-history-list bank-history-list-plain">
                            {items.map((item, index) => row(item, false, groupIndex * 10 + index))}
                          </div>
                        </section>
                      ))}
                      {!pendingTransactions.length && !Object.keys(postedGrouped).length && (
                        <div className="bank-empty-state">
                          <Search size={34} />
                          <h2>No transactions found</h2>
                          <p>Try another search or filter.</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="bank-floating-search">
                  <Search size={21} />
                  <input aria-label="Search transactions" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
                  {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={18} /></button>}
                </div>
              </section>
            )}

            {view === "details" &&
              (selectedTransaction ? (
                renderDetailsPanel(selectedTransaction, false)
              ) : (
                <>
                  <NativeHeader title="Details" onBack={() => go("home")} />
                  <div className="bank-empty-state">
                    <h2>Transaction not found</h2>
                    <button
                      className="bank-primary-button"
                      onClick={() => go("home")}
                    >
                      Back to dashboard
                    </button>
                  </div>
                </>
              ))}

            {view === "accounts" && (
              <section className="bank-standalone-page bank-accounts-page">
                <div className="bank-page-topbar">
                  <button
                    type="button"
                    className="bank-circle-button"
                    aria-label="Open menu"
                    onClick={() => setSheet("menu")}
                  >
                    <Menu size={22} strokeWidth={2.2} />
                  </button>
                  <div className="bank-topbar-pill-actions">
                    <button type="button" aria-label="Filter accounts" onClick={() => setToast("Showing all accounts.")}>
                      <ListFilter size={20} />
                    </button>
                    <button type="button" aria-label="Add account" onClick={() => setSheet("options")}>
                      <Plus size={24} strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
                <div className="bank-page-content">
                  <h1 className="bank-page-title">Accounts</h1>
                  <h2 className="bank-page-section">Bravera Bank</h2>
                  <div className="bank-account-list">
                    {displayAccounts.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="bank-account-row"
                        onClick={() => navigate(`/dashboards/${type}?view=transactions&account=${item.id}`)}
                      >
                        <span className="bank-account-icon"><CircleDollarSign size={22} /></span>
                        <span className="bank-account-row-main">
                          <strong>{item.name}</strong>
                          <small>x{item.number}</small>
                        </span>
                        <span className="bank-account-row-balance">
                          {hideBalances ? "Hidden" : money(balance(item.id))}
                        </span>
                        <ChevronRight size={18} className="bank-account-row-chevron" />
                      </button>
                    ))}
                  </div>
                  <div className="bank-account-list-actions">
                    <button type="button" onClick={() => setToast("Account organization is up to date.")}>Organize</button>
                    <span className="bank-list-divider" />
                    <button type="button" onClick={() => setSheet("options")}>Add an account</button>
                  </div>
                </div>
                <div className="bank-search-bar">
                  <Search size={19} />
                  <input placeholder="Search" aria-label="Search accounts" />
                </div>
              </section>
            )}

            {view === "transfers" && (
              <section className="bank-standalone-page bank-transfers-page">
                <div className="bank-page-topbar">
                  <button
                    type="button"
                    className="bank-circle-button"
                    aria-label="Open menu"
                    onClick={() => setSheet("menu")}
                  >
                    <Menu size={22} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    className="bank-circle-button"
                    aria-label="New transfer"
                    onClick={() => setSheet("transfer")}
                  >
                    <Plus size={24} strokeWidth={1.8} />
                  </button>
                </div>
                <div className="bank-page-content bank-transfers-content">
                  <h1 className="bank-page-title">Transfers</h1>
                  <div className="bank-empty-state bank-empty-state-large">
                    <CalendarDays size={48} strokeWidth={1.4} />
                    <h2>No transfers scheduled.</h2>
                    <p>Schedule a future or recurring transfer so you don’t have to worry about it later.</p>
                  </div>
                </div>
              </section>
            )}

            {view === "passcode" && (
              <PasscodeGate
                hasPin={authSession.hasPin !== false}
                onVerify={verifyPin}
                onUnlock={unlockSession}
                notice={pinCooldownMessage}
              />
            )}
          </div>
        </div>
      </div>
      )}
      {sheet && ["transfer", "deposit", "pay", "message"].includes(sheet) && (
          <ActionSheet
            key={sheet}
            kind={sheet as ActionKind}
            accounts={displayAccounts}
            initialAccount={
              view === "transactions" ? account.id : activeAccount
            }
            balance={balance}
            depositedToday={depositedToday}
            onRecord={recordOperation}
            onOpenZelle={() => setSheet("zelle")}
            onClose={closeSheet}
          />
        )}

        {sheet === "zelle" && (
          <ZelleSheet
            initialAccount={
              view === "transactions" ? account.id : activeAccount
            }
            balance={balance}
            enrollment={zelleEnrollment}
            onUpdateEnrollment={setZelleEnrollment}
            requests={zelleRequests}
            onCreateRequest={createZelleRequest}
            onMarkRequestPaid={markZelleRequestPaid}
            onCancelRequest={cancelZelleRequest}
            zelleTransactions={zelleTransactions}
            onSendZelle={recordZelleSend}
            onCancelPendingZelle={cancelPendingZelle}
            onClose={closeSheet}
          />
        )}

        {sheet === "menu" && (
          <NativeSheet title="Menu" onClose={closeSheet} drawer>
            <div className="bank-drawer-content">
              <div className="bank-drawer-logo">
                <img src={MOBILE_ASSETS.sidebarLogo} alt="Bravera Bank" />
              </div>
              <nav className="bank-drawer-nav" aria-label="Main menu">
                <button
                  className={view === "home" ? "is-active" : ""}
                  onClick={() => { closeSheet(); go("home"); }}
                >
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.dashboard} alt="" aria-hidden="true" />
                  <span>Dashboard</span>
                </button>
                <button onClick={() => go("conversation", { from: "home" })}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.messages} alt="" aria-hidden="true" />
                  <span>Messages</span>
                  <span className="bank-drawer-badge">1</span>
                </button>
                <button
                  className={view === "accounts" ? "is-active" : ""}
                  onClick={() => { closeSheet(); go("accounts"); }}
                >
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.accounts} alt="" aria-hidden="true" />
                  <span>Accounts</span>
                </button>
                <button
                  className={view === "transfers" ? "is-active" : ""}
                  onClick={() => { closeSheet(); go("transfers"); }}
                >
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.transfers} alt="" aria-hidden="true" />
                  <span>Transfers</span>
                </button>
                <button onClick={() => go("payees", { from: view })}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.billPay} alt="" aria-hidden="true" />
                  <span>Bill pay</span>
                </button>
                <button onClick={() => setSheet("give")}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.savingsCenter} alt="" aria-hidden="true" />
                  <span>Savings Center</span>
                </button>
                <button onClick={() => setSheet("rewards")}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.rewards} alt="" aria-hidden="true" />
                  <span>Rewards</span>
                </button>
                <button onClick={() => setSheet("give")}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.givingCenter} alt="" aria-hidden="true" />
                  <span>Giving Center</span>
                </button>
                <button onClick={() => setSheet("switchkit")}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.switchKit} alt="" aria-hidden="true" />
                  <span>Switch Kit</span>
                </button>
                <button onClick={() => go("settings")}>
                  <img className="bank-drawer-nav-icon" src={MOBILE_ASSETS.menuIcons.support} alt="" aria-hidden="true" />
                  <span>Support</span>
                </button>
              </nav>
              <div className="bank-drawer-user">
                <button
                  type="button"
                  className="bank-drawer-user-main"
                  onClick={() => setMenuExpanded((v) => !v)}
                  aria-expanded={menuExpanded}
                >
                  <span className="bank-avatar-initials">{customerInitials}</span>
                  <span className="bank-drawer-user-text">
                    <strong>{customerName}</strong>
                    <small>{primaryProfileAccount ? primaryProfileAccount.fullNumber || formatMaskedAccountNumber(primaryProfileAccount.number) : "No account available"}</small>
                  </span>
                  <ChevronRight size={20} style={{ transform: menuExpanded ? "rotate(90deg)" : "rotate(-90deg)" }} />
                </button>
                {menuExpanded && (
                  <div className="bank-drawer-user-actions">
                    <button type="button" onClick={() => setSheet("options")}>
                      <img className="bank-drawer-user-icon" src={MOBILE_ASSETS.menuIcons.addAccount} alt="" aria-hidden="true" />
                      <span>Add an account</span>
                    </button>
                    <button type="button" onClick={() => go("settings")}>
                      <img className="bank-drawer-user-icon" src={MOBILE_ASSETS.menuIcons.settings} alt="" aria-hidden="true" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { closeSheet(); lockNow(); }}
                    >
                      <img className="bank-drawer-user-icon" src={MOBILE_ASSETS.menuIcons.signOut} alt="" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </NativeSheet>
        )}

        {sheet === "create-account" && (
          <NativeSheet title="Add an account" onClose={closeSheet}>
            <CustomerAccountOpeningForm
              previewMode={previewMode}
              onCreated={handleCustomerAccountCreated}
            />
          </NativeSheet>
        )}

        {sheet === "options" && (
          <NativeSheet title="Account options" onClose={closeSheet}>
            <div className="bank-option-list">
              <button
                onClick={() => {
                  closeSheet();
                  go("accounts");
                }}
              >
                <Wallet size={21} />
                View all accounts
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("zelle")}>
                <Send size={21} />
                Send money with Zelle&reg;
                <ChevronRight size={18} />
              </button>
              <button onClick={() => go("manage-card", { from: view })}>
                <CreditCard size={21} />
                Card controls
                <ChevronRight size={18} />
              </button>
              <button
                onClick={() => {
                  setStatementAcctId(activeAccount);
                  setSheet("statements");
                }}
              >
                <FileSpreadsheet size={21} />
                Statements &amp; exports
                <ChevronRight size={18} />
              </button>
              <button
                onClick={() => {
                  setHideBalances((value) => !value);
                  closeSheet();
                }}
              >
                <ShieldCheck size={21} />
                {hideBalances ? "Show balances" : "Hide balances"}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("notifications")}>
                <BellRing size={21} />
                Alerts
                {notifications.length > 0 && <span className="bank-menu-count">{notifications.length}</span>}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("scheduled")}>
                <CalendarClock size={21} />
                Scheduled &amp; recurring
                {scheduled.length > 0 && <span className="bank-menu-count">{scheduled.length}</span>}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("reports")}>
                <BarChart3 size={21} />
                Reports &amp; export
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("locations")}>
                <MapPin size={21} />
                Branch &amp; ATM locator
                <ChevronRight size={18} />
              </button>
              <button onClick={() => go("payees", { from: view })}>
                <Banknote size={21} />
                Bill pay
                {billPayments.filter((b) => b.status === "Scheduled").length > 0 && (
                  <span className="bank-menu-count">{billPayments.filter((b) => b.status === "Scheduled").length}</span>
                )}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("wires")}>
                <Repeat2 size={21} />
                Wire transfer
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("estatements")}>
                <FileText size={21} />
                eStatements
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("give")}>
                <Sparkles size={21} />
                Giving &amp; Savings Center
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("switchkit")}>
                <LinkIcon size={21} />
                Switch Kit
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("linked")}>
                <Landmark size={21} />
                Linked institutions
                {institutions.length > 0 && <span className="bank-menu-count">{institutions.length}</span>}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("taxdocs")}>
                <FileText size={21} />
                Tax documents
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("idtheft")}>
                <ShieldAlert size={21} />
                ID Theft Smart
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("stop-payments")}>
                <ScanLine size={21} />
                Stop payment
                {stops.length > 0 && <span className="bank-menu-count">{stops.length}</span>}
                <ChevronRight size={18} />
              </button>
              <button onClick={() => setSheet("overdraft")}>
                <Banknote size={21} />
                Overdraft coverage
                <ChevronRight size={18} />
              </button>
              <button onClick={() => go("settings")}>
                <Settings size={21} />
                Settings
                <ChevronRight size={18} />
              </button>
              <button onClick={resetAccounts}>
                <ArrowLeftRight size={21} />
                Reset sample data
                <ChevronRight size={18} />
              </button>
            </div>
            <BankNotice />
          </NativeSheet>
        )}

        {sheet === "account-info" && (
          <NativeSheet title="Account information" onClose={closeSheet}>
            <dl className="bank-account-information">
              <div>
                <dt>Account</dt>
                <dd>{infoAccount.name}</dd>
              </div>
              <div>
                <dt>Account number</dt>
                <dd className="bank-inline-actions">
                  <span>
                    {showFullAcct && infoAccount.fullNumber
                      ? infoAccount.fullNumber
                      : formatMaskedAccountNumber(infoAccount.number)}
                  </span>
                  {infoAccount.fullNumber && <>
                    <button
                      type="button"
                      className="bank-mini-btn"
                      aria-label={
                        showFullAcct
                          ? "Hide full account number"
                          : "Show full account number"
                      }
                      onClick={() => setShowFullAcct((v) => !v)}
                    >
                      {showFullAcct ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="bank-mini-btn"
                      aria-label="Copy account number"
                      onClick={() => copyText(infoAccount.fullNumber!, "Account number")}
                    >
                      <Copy size={14} />
                    </button>
                  </>}
                </dd>
              </div>
              {infoAccount.routingNumber && (
                <div>
                  <dt>Routing number</dt>
                  <dd className="bank-inline-actions">
                    <span>{BRAVERA_ROUTING}</span>
                    <button
                      type="button"
                      className="bank-mini-btn"
                      aria-label="Copy routing number"
                      onClick={() =>
                        copyText(BRAVERA_ROUTING, "Routing number")
                      }
                    >
                      <Copy size={14} />
                    </button>
                  </dd>
                </div>
              )}
              <div>
                <dt>{infoAccount.balanceLabel}</dt>
                <dd>
                  {hideBalances ? "Hidden" : money(balance(infoAccount.id))}
                </dd>
              </div>
              {infoAccount.isLocked && <div><dt>Account status</dt><dd>Locked · Contact your account team</dd></div>}
              {infoAccount.pendingHold ? (
                <div>
                  <dt>Current balance</dt>
                  <dd>
                    {hideBalances
                      ? "Hidden"
                      : money(balance(infoAccount.id) + infoAccount.pendingHold)}
                  </dd>
                </div>
              ) : null}
              {infoAccount.creditLimit && (
                <>
                  <div>
                    <dt>Credit limit</dt>
                    <dd>{money(infoAccount.creditLimit)}</dd>
                  </div>
                  <div>
                    <dt>Available credit</dt>
                    <dd>
                      {hideBalances
                        ? "Hidden"
                        : money(
                            Math.max(
                              0,
                              infoAccount.creditLimit - balance(infoAccount.id),
                            ),
                          )}
                    </dd>
                  </div>
                </>
              )}
              {(infoAccount.apy || infoAccount.apr) && (
                <div>
                  <dt>
                    {infoAccount.apy ? "Interest rate (APY)" : "Rate (APR)"}
                  </dt>
                  <dd>{infoAccount.apy || infoAccount.apr}</dd>
                </div>
              )}
              {(infoAccount.nextPayment || infoAccount.minimumPayment) && (
                <div>
                  <dt>
                    {infoAccount.kind === "credit"
                      ? "Minimum due"
                      : "Next payment"}
                  </dt>
                  <dd>
                    {money(
                      infoAccount.nextPayment ??
                        infoAccount.minimumPayment ??
                        0,
                    )}
                    {infoAccount.dueDate ? ` • Due ${infoAccount.dueDate}` : ""}
                  </dd>
                </div>
              )}
              {infoAccount.escrowBalance !== undefined && (
                <div>
                  <dt>Escrow balance</dt>
                  <dd>{money(infoAccount.escrowBalance)}</dd>
                </div>
              )}
              <div>
                <dt>Details</dt>
                <dd>
                  {formatAccountDetails(infoAccount, balance(infoAccount.id))}
                </dd>
              </div>
              <div>
                <dt>Account owner</dt>
                <dd>{firstName}</dd>
              </div>
            </dl>
            <div className="bank-info-cta-row">
              {(infoAccount.kind === "credit" || infoAccount.kind === "loan") && (
                <button
                  className="bank-primary-button"
                  onClick={() => setSheet("pay")}
                >
                  Make a payment
                </button>
              )}
              {infoAccount.cardId && (
                <button
                  className="bank-secondary-button"
                  onClick={() => go("manage-card", { from: view })}
                >
                  Card controls
                </button>
              )}
              <button
                className="bank-secondary-button"
                onClick={() => {
                  setStatementAcctId(infoAccount.id);
                  setSheet("statements");
                }}
              >
                View statements
              </button>
            </div>
            <BankNotice>Balances reflect your current available funds.</BankNotice>
          </NativeSheet>
        )}

        {sheet === "cards" && (
          <NativeSheet title="Card Management" onClose={closeSheet} wide>
            <CardManagement
              cards={displayCustomerCards}
              prefs={cardPrefs}
              initialCardId={activeCardId || undefined}
              onChange={updateCard}
              onToggleActive={setCustomerCardOn}
              onReorder={reorderCustomerCard}
              notify={setToast}
              loading={!customerCardsLoaded}
              loadError={customerCardsLoadFailed}
            />
          </NativeSheet>
        )}

        {sheet === "settings" && (
          <NativeSheet title="Settings" onClose={closeSheet} wide>
            <SettingsPanel
              settings={appSettings}
              onChange={(patch) => setAppSettings((cur) => ({ ...cur, ...patch }))}
              firstName={firstName}
              lastName={customerLastName}
              phone={authSession.user?.phone || ""}
              onReset={resetAccounts}
              onPasscode={() => {
                closeSheet();
                lockNow();
              }}
              onOpenProfile={() => {
                setNameDraft(firstName);
                setSheet("profile");
              }}
              onRemoveProfile={removeProfile}
              notify={setToast}
              previewMode={previewMode}
              accounts={displayAccounts}
              cards={displayCustomerCards}
              cardPrefs={cardPrefs}
              onChangeCard={updateCard}
              onOpenAccounts={() => {
                closeSheet();
                go("accounts");
              }}
              onAddAccount={() => setSheet("linked")}
              onVerifyDevice={verifySettingsDevice}
              onChangePassword={changeSettingsPassword}
              onChangePin={changeSettingsPin}
              onSendFeedback={sendSettingsFeedback}
            />
          </NativeSheet>
        )}

        {sheet === "statements" && (
          <NativeSheet title="Statements" onClose={closeSheet}>
            <div className="bank-action-form">
              <label htmlFor="stmt-account">Account</label>
              <select
                id="stmt-account"
                value={statementAcctId}
                onChange={(e) => setStatementAcctId(e.target.value)}
              >
                {ACCOUNTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} x{a.number}
                  </option>
                ))}
              </select>
              <label htmlFor="stmt-period">Statement period</label>
              <select
                id="stmt-period"
                value={statementPeriod}
                onChange={(e) => setStatementPeriod(e.target.value)}
              >
                <option value="2024-11">November 2024 (Current)</option>
                <option value="2024-10">October 2024</option>
                <option value="2024-02">February 2024</option>
              </select>
            </div>
            <dl className="bank-account-information bank-stmt-summary">
              <div>
                <dt>Opening balance</dt>
                <dd>{hideBalances ? "Hidden" : money(statementOpening)}</dd>
              </div>
              <div>
                <dt>Credits / payments</dt>
                <dd className="bank-credit">+{money(statementCredits)}</dd>
              </div>
              <div>
                <dt>Debits / charges</dt>
                <dd>&minus;{money(statementDebits)}</dd>
              </div>
              <div>
                <dt>Ending balance</dt>
                <dd>
                  <strong>
                    {hideBalances ? "Hidden" : money(statementEnding)}
                  </strong>
                </dd>
              </div>
              <div>
                <dt>Transactions in period</dt>
                <dd>{statementTxs.length}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="bank-primary-button"
              onClick={downloadStatement}
            >
              <FileDown size={16} /> Download statement (.txt)
            </button>
            <button
              type="button"
              className="bank-secondary-button"
              onClick={() => {
                closeSheet();
                setSheet("reports");
              }}
            >
              <BarChart3 size={16} /> Reports &amp; CSV export
            </button>
            <BankNotice />
          </NativeSheet>
        )}

        {sheet === "overdraft" && (
          <NativeSheet title="Overdraft coverage" onClose={closeSheet}>
            <OverdraftPanel
              consent={odConsent}
              onChange={setOdConsent}
              accounts={ACCOUNTS}
              balance={balance}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "give" && (
          <NativeSheet title="Giving and Savings Center" onClose={closeSheet} wide>
            <GivingSavingsSheet
              goals={goals}
              donations={donations}
              sourceAccounts={ACCOUNTS.filter((a) => a.kind === "deposit")}
              onCreateGoal={createGoal}
              onUpdateGoal={updateGoal}
              onDeleteGoal={deleteGoal}
              onDonate={(d) => {
                recordDonation(d);
                recordRoundUp(d);
              }}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "switchkit" && (
          <NativeSheet title="Switch Kit" onClose={closeSheet} wide>
            <SwitchKitSheet
              deposit={depositSwitch}
              bills={switchBills}
              onSaveDeposit={(d) => {
                setDepositSwitch({ ...d, status: "submitted", submittedAt: todayIso });
                setToast("Deposit Switch submitted. Check your payroll portal to confirm.");
              }}
              onAddBill={(b) => setSwitchBills((cur) => [...cur, b])}
              onSwitchBill={(id) =>
                setSwitchBills((cur) =>
                  cur.map((b) => (b.id === id ? { ...b, status: "switched" as const, switchedAt: todayIso } : b)),
                )
              }
              onRemoveBill={(id) => setSwitchBills((cur) => cur.filter((b) => b.id !== id))}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "taxdocs" && (
          <NativeSheet title="Tax documents" onClose={closeSheet} wide>
            <TaxDocumentsSheet
              docs={taxDocs}
              holder={customerName}
              onToggle={(id) =>
                setTaxDocs((cur) => cur.map((t) => (t.id === id ? { ...t, enrolled: !t.enrolled } : t)))
              }
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "rewards" && (
          <NativeSheet title="Scorecard Rewards" onClose={closeSheet} wide>
            <RewardsSheet
              cardId="credit-rewards"
              cardName="BRAVE Visa Signature®"
              points={rewardsPoints}
              redemptions={redemptions}
              cardSpend={cardSpendByCard.get("rewards-card") ?? 0}
              onRedeem={redeemReward}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "checkimages" && selectedTransaction && (
          <NativeSheet title="Check images" onClose={closeSheet}>
            <CheckImagesSheet transaction={selectedTransaction} onNotify={setToast} />
          </NativeSheet>
        )}

        {sheet === "stop-payments" && (
          <NativeSheet title="Stop payment" onClose={closeSheet} wide>
            <StopPaymentsSheet
              stops={stops}
              accounts={ACCOUNTS}
              balance={balance}
              onCreate={(s) => {
                setStops((cur) => [
                  {
                    ...s, id: `stop-${crypto.randomUUID()}`, date: todayIso,
                    fee: STOP_PAYMENT_FEE, expires: addDays(todayIso, 180),
                  },
                  ...cur,
                ]);
              }}
              onCancel={(id) => setStops((cur) => cur.filter((s) => s.id !== id))}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "linked" && (
          <NativeSheet title="Linked institutions" onClose={closeSheet} wide>
            <LinkedAccountsSheet
              institutions={institutions}
              accounts={ACCOUNTS}
              balance={balance}
              onRemove={(id) => setInstitutions((cur) => cur.filter((i) => i.id !== id))}
              onAdd={(institution) => setInstitutions((cur) => [institution, ...cur])}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "idtheft" && (
          <NativeSheet title="ID Theft Smart" onClose={closeSheet}>
            <IdTheftSmartSheet
              enrolledTier={idTheftTier}
              onChange={(t) => {
                setIdTheftTier(t);
                setToast(t ? "ID Theft Smart enrollment saved." : "Enrollment cancelled.");
              }}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "billpay" && (
          <NativeSheet title="Bill pay" onClose={closeSheet} wide>
            <BillPaySheet
              payees={payees}
              scheduled={billPayments}
              sourceAccounts={ACCOUNTS.filter((a) => a.kind === "deposit")}
              balance={balance}
              initialTab={billPayInitialTab ?? (params.get("tab") === "payees" ? "payees" : undefined)}
              onAddPayee={(p) => setPayees((cur) => [{ ...p, id: `py-${crypto.randomUUID()}`, createdAt: todayIso }, ...cur])}
              onUpdatePayee={(id, patch) => setPayees((cur) => cur.map((p) => (p.id === id ? { ...p, ...patch } : p)))}
              onDeletePayee={(id) => setPayees((cur) => cur.filter((p) => p.id !== id))}
              onSchedulePayment={(p) => {
                setBillPayments((cur) => [
                  { ...p, id: `bp-${crypto.randomUUID()}`, status: "Scheduled" as const }, ...cur,
                ]);
                setLedger((current) => current);
              }}
              onPayNow={(id) => {
                const bp = billPayments.find((x) => x.id === id);
                if (!bp) return;
                const payee = payees.find((p) => p.id === bp.payeeId);
                const txId = `bp-${crypto.randomUUID()}`;
                const conf = `BP-${String(Math.floor(100000 + Math.random() * 900000))}`;
                setBillPayments((cur) => cur.map((x) => (x.id === id ? { ...x, status: "Paid" as const, paidAt: todayIso, confirmation: conf } : x)));
                setLedger((current) => {
                  const adjustments = { ...current.adjustments };
                  adjustments[bp.sourceAccountId] =
                    Math.round(((adjustments[bp.sourceAccountId] ?? 0) - bp.amount) * 100) / 100;
                  const tx: Transaction = {
                    id: txId, accountId: bp.sourceAccountId,
                    name: (payee?.nickname || payee?.name || "BILL PAYMENT").toUpperCase(),
                    amount: -bp.amount, date: todayIso,
                    description: `BILL PAYMENT TO ${(payee?.name ?? "PAYEE").toUpperCase()}${bp.memo ? ` \u2022 ${bp.memo}` : ""}`,
                    category: "Bill Pay", status: "Posted", method: "ACH Bill Pay", reference: conf,
                  };
                  return { adjustments, transactions: [tx, ...current.transactions] };
                });
                setRecentTxIds((prev) => [txId, ...prev].slice(0, 10));
                setTxGen((g) => g + 1);
              }}
              onCancelPayment={(id) => setBillPayments((cur) => cur.map((x) => (x.id === id ? { ...x, status: "Cancelled" as const } : x)))}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "estatements" && (
          <NativeSheet title="eStatements" onClose={closeSheet} wide>
            <EstatementsSheet
              enrollment={estmtEnrollment}
              accounts={ACCOUNTS}
              transactions={transactions}
              taxDocs={taxDocs}
              holder={customerName}
              onEnroll={setEstmtEnrollment}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "wires" && (
          <NativeSheet title="Wire transfers" onClose={closeSheet} wide>
            <WireSheet
              beneficiaries={wireBeneficiaries}
              wires={wires}
              sourceAccounts={ACCOUNTS.filter((a) => a.kind === "deposit")}
              balance={balance}
              onAddBeneficiary={(b) => setWireBeneficiaries((cur) => [{ ...b, id: `wb-${crypto.randomUUID()}`, createdAt: todayIso }, ...cur])}
              onDeleteBeneficiary={(id) => setWireBeneficiaries((cur) => cur.filter((b) => b.id !== id))}
              onSubmitWire={(w) => {
                const bene = wireBeneficiaries.find((b) => b.id === w.beneficiaryId);
                const fee = bene?.domestic ? DOMESTIC_WIRE_FEE : INTERNATIONAL_WIRE_FEE;
                const needsCallback = w.amount >= WIRE_CALLBACK_THRESHOLD;
                const id = `wire-${crypto.randomUUID()}`;
                setWires((cur) => [
                  {
                    ...w, id, date: todayIso, status: needsCallback ? ("pending_callback" as const) : ("sent" as const),
                    fee,
                    callback: {
                      required: needsCallback, calledNumber: "(701) 555-0100",
                      verifiedBy: needsCallback ? "Pending" : "Not required", matched: !needsCallback,
                      verifiedAt: needsCallback ? undefined : todayIso,
                    },
                    confirmation: needsCallback ? undefined : `WT-${String(Math.floor(100000 + Math.random() * 900000))}`,
                  },
                  ...cur,
                ]);
                if (!needsCallback && bene) {
                  setLedger((current) => {
                    const adjustments = { ...current.adjustments };
                    adjustments[w.sourceAccountId] =
                      Math.round(((adjustments[w.sourceAccountId] ?? 0) - (w.amount + fee)) * 100) / 100;
                    const tx: Transaction = {
                      id, accountId: w.sourceAccountId,
                      name: `WIRE OUT — ${bene.name.toUpperCase()}`,
                      amount: -(w.amount + fee), date: todayIso,
                      description: `OUTGOING WIRE TO ${bene.name.toUpperCase()} (${bene.domestic ? "DOMESTIC" : bene.country?.toUpperCase() ?? "INTERNATIONAL"})${w.memo ? ` \u2022 ${w.memo}` : ""}`,
                      category: "Wire", status: "Posted", method: "Fedwire", reference: `WT-${String(Math.floor(100000 + Math.random() * 900000))}`,
                    };
                    return { adjustments, transactions: [tx, ...current.transactions] };
                  });
                  setRecentTxIds((prev) => [id, ...prev].slice(0, 10));
                  setTxGen((g) => g + 1);
                }
              }}
              onVerifyCallback={(id, matched) => {
                setWires((cur) => cur.map((w) => (w.id === id ? {
                  ...w,
                  status: matched ? ("sent" as const) : ("rejected" as const),
                  callback: { ...w.callback, matched, verifiedAt: todayIso, verifiedBy: matched ? "You" : "You" },
                  confirmation: matched ? `WT-${String(Math.floor(100000 + Math.random() * 900000))}` : undefined,
                } : w)));
                if (!matched) setToast("Wire rejected. Funds returned to the source account.");
              }}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "notifications" && (
          <NativeSheet title="Alerts" onClose={closeSheet}>
            <NotificationCenter
              notifications={notifications}
              onDismiss={dismissNotification}
              onDismissAll={dismissAllNotifications}
              onOpenSheets={(s) => setSheet(s)}
            />
          </NativeSheet>
        )}

        {sheet === "scheduled" && (
          <NativeSheet title="Scheduled & recurring" onClose={closeSheet}>
            <ScheduledSheet
              items={scheduled}
              balance={balance}
              onCancel={cancelScheduled}
              onRunNow={runScheduledNow}
              onOpenTransfer={() => setSheet("transfer")}
            />
          </NativeSheet>
        )}

        {sheet === "reports" && (
          <NativeSheet title="Reports & export" onClose={closeSheet} wide>
            <ReportsSheet
              account={infoAccount}
              accounts={ACCOUNTS}
              transactions={transactions}
              onNotify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "locations" && (
          <NativeSheet title="Branch & ATM locator" onClose={closeSheet} wide>
            <LocationsSheet />
          </NativeSheet>
        )}

        {sheet === "profile" && (
          <NativeSheet title="Profile" onClose={closeSheet}>
            <form
              className="bank-action-form bank-profile-editor-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (nameDraft.trim()) {
                  setFirstName(nameDraft.trim().slice(0, 20));
                  closeSheet();
                  setToast("Display name updated.");
                }
              }}
            >
              <span className="bank-profile-large bank-profile-large-initials" aria-hidden="true">
                {customerInitials}
              </span>
              <p className="bank-form-intro">
                {previewMode
                  ? "This profile is fictional. Try a different display name for your preview."
                  : "Your profile details on file with Bravera Bank."}
              </p>
              {!previewMode && <>
                <dl className="bank-profile-sheet-details">
                  <div><dt>Mailing address</dt><dd>{authSession.user?.address?.trim() || "Not provided"}</dd></div>
                  <div><dt>Email</dt><dd>{authSession.user?.email || "Not provided"}</dd></div>
                  <div><dt>Mobile</dt><dd>{authSession.user?.phone?.trim() || "Not provided"}</dd></div>
                  <div><dt>Account number</dt><dd>{primaryProfileAccount ? `${primaryProfileAccount.name} · ${primaryProfileAccount.fullNumber || formatMaskedAccountNumber(primaryProfileAccount.number)}` : "Not available"}</dd></div>
                </dl>
                <button className="bank-secondary-button" type="button" onClick={() => { closeSheet(); go("profile", { from: "settings" }); }}>Edit profile details</button>
              </>}
              <label htmlFor="display-first-name">Display name</label>
              <input
                id="display-first-name"
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                maxLength={20}
                required
              />
              <button className="bank-primary-button" type="submit">
                Save display name
              </button>
              <button
                className="bank-secondary-button"
                type="button"
                onClick={() => {
                  closeSheet();
                  lockNow();
                }}
              >
                <LockKeyhole size={16} />
                Lock session
              </button>
              <BankNotice />
            </form>
          </NativeSheet>
        )}

        {toast && (
          <div className="bank-toast" role="status">
            <Check size={18} />
            <span>{toast}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setToast("")}
            >
              <X size={17} />
            </button>
          </div>
        )}
    </div>
  );
}
