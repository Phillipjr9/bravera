import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeftRight,
  BellRing,
  BriefcaseBusiness,
  Banknote,
  BarChart3,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  FileSpreadsheet,
  Flag,
  House,
  Landmark,
  Link as LinkIcon,
  LayoutDashboard,
  LockKeyhole,
  Lock,
  MapPin,
  Menu,
  MoreHorizontal,
  MessageSquarePlus,
  NotebookPen,
  PiggyBank,
  ScanLine,
  ShieldAlert as ShieldAlertIcon,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Wallet,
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
  MOBILE_ASSETS,
  STOP_PAYMENT_FEE,
  addDays,
  nextOccurrence,
  type BankNotification,
  type ScheduledItem,
  dateLabel,
  formatAccountDetails,
  money,
  normalizeCardSettings,
  REWARD_CATALOG,
  type AppSettings,
  type CardSettings,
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
} from "../data/mobileBanking";
import { CardManagement } from "../components/banking/CardManagement";
import { AccountPreferences } from "../components/banking/AccountPreferences";
import { ProfileAvatar } from "../components/banking/ProfileAvatar";
import { BankLoading } from "../components/BankLoading";
import { SettingsPanel } from "../components/banking/SettingsPanel";
import {
  AccountSummary,
  BankNotice,
  NativeHeader,
  NativeSheet,
  ReceiptDollar,
  SectionHeading,
  TransactionRow,
  TransactionSkeleton,
} from "../components/banking/NativeUi";
import {
  ActionSheet,
  type ActionKind,
  type BankingOperation,
} from "../components/banking/ActionSheet";
import { ZelleSheet } from "../components/banking/ZelleSheet";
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
import { apiChangePassword, apiGetAccounts, apiGetAccountPreferences, apiSetAccountPreferences, apiGetCustomerCards, apiSetCustomerCardStatus, apiReissueCustomerCard, apiGetExternalAccounts, apiLinkExternalAccount, apiUnlinkExternalAccount, apiTransferExternal, apiGetLedger, apiGetScheduled, apiCancelScheduled, apiLockPin, apiPostOperation, apiResetLedger, apiVerifyPin, type ApiAccount, type ApiCustomerCard } from "../utils/api";
import { EMPTY_SESSION, type AuthSession } from "../utils/session";
import { useLocalStore } from "../utils/useLocalStore";
import { loadImageAttachments, saveImageAttachments } from "../utils/imageAttachmentStore";
import "../styles/mobile-banking.css";

export { DASHBOARD_TYPES };
export type { DashboardType };

const ACCOUNT_ICONS = {
  "business-checking": BriefcaseBusiness,
  "business-savings": PiggyBank,
  checking: Wallet,
  savings: PiggyBank,
  loans: Landmark,
  mortgages: House,
  "credit-cards": CreditCard,
  "private-banking": ShieldCheck,
};
const EMPTY_LEDGER = {
  adjustments: {} as Record<string, number>,
  transactions: [] as Transaction[],
};
const INITIAL_NOTES: Record<string, string> = {
  utilities: "Need to call to dispute overage.",
};
type CardPrefs = Record<string, CardSettings>;

type Attachment = { name: string; url: string }
type View = "home" | "accounts" | "transactions" | "details" | "passcode";
type Sheet =
  | ActionKind
  | "zelle"
  | "menu"
  | "options"
  | "account-info"
  | "account-settings"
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

function AccountCarousel({
  accounts,
  balance,
  hidden,
  onOpen,
  onViewAll,
  onChange,
}: {
  accounts: Account[];
  balance: (id: string) => number;
  hidden: boolean;
  onOpen: (account: Account) => void;
  onViewAll: () => void;
  onChange: (id: string) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const go = (next: number) => {
    const card = track.current?.children[next] as HTMLElement | undefined;
    if (!card || !track.current) return;
    track.current.scrollTo({
      left:
        card.offsetLeft - (track.current.children[0] as HTMLElement).offsetLeft,
      behavior: "smooth",
    });
    setIndex(next);
    onChange(accounts[next].id);
  };

  return (
    <>
      <div
        className="bank-account-carousel"
        ref={track}
        onScroll={() => {
          if (!track.current) return;
          const width =
            (track.current.children[0] as HTMLElement).offsetWidth + 9;
          const next = Math.min(
            accounts.length - 1,
            Math.round(track.current.scrollLeft / width),
          );
          if (next !== index) {
            setIndex(next);
            onChange(accounts[next].id);
          }
        }}
        aria-label="Account carousel"
      >
        {accounts.length === 1 ? (
          <button className="bank-account-card bank-account-total-card" onClick={() => onOpen(accounts[0])} aria-label={`View ${accounts[0].name} account`}>
            <span className="bank-account-name">{accounts[0].kind === "deposit" ? "Cash" : accounts[0].kind === "credit" ? "Credit" : accounts[0].name}</span>
            <span className="bank-account-balance">{hidden ? "••••" : money(balance(accounts[0].id))}</span>
            <span className="bank-account-number">1 Account</span>
            <span className="bank-account-available">{accounts[0].balanceLabel === "Available" ? "Balance" : accounts[0].balanceLabel}</span>
          </button>
        ) : accounts.map((account) => (
          <AccountSummary
            key={account.id}
            account={account}
            balance={balance(account.id)}
            hideBalance={hidden}
            onOpen={() => onOpen(account)}
          />
        ))}
      </div>
      {accounts.length > 1 && <div className="bank-carousel-controls">
        <div className="bank-carousel-pagination">
          <button
            onClick={() => go(index - 1)}
            disabled={index === 0}
            aria-label="Previous account"
          >
            <ChevronLeft size={21} />
          </button>
          <div>
            {accounts.map((account, i) => (
              <button
                key={account.id}
                className={`bank-carousel-dot ${i === index ? "is-active" : ""}`}
                aria-label={`Show ${account.name}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <button
            onClick={() => go(index + 1)}
            disabled={index === accounts.length - 1}
            aria-label="Next account"
          >
            <ChevronRight size={21} />
          </button>
        </div>
        <button className="bank-view-all" onClick={onViewAll}>
          View all
        </button>
      </div>}
    </>
  );
}

function TransactionDetails({
  transaction,
  account,
  onBack,
  allTransactions,
  note,
  onNote,
  attachment,
  onAttachment,
  onRemoveAttachment,
  flagged,
  onToggleFlag,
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
  attachment?: Attachment[];
  onAttachment: (value: Attachment) => void;
  onRemoveAttachment: (index: number) => void;
  flagged: boolean;
  onToggleFlag: () => void;
  onOpenSheet?: (s: "checkimages" | "stop-payments" | "message") => void;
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
      notify("Image attached in this app only. Nothing was uploaded.");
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
        <NativeHeader title="Transaction details" onBack={onBack} />
      )}
      <div className="bank-detail-hero">
        <div className="bank-detail-coins" aria-hidden="true">
          <CircleDollarSign size={148} strokeWidth={1} />
          <CircleDollarSign size={102} strokeWidth={1.1} />
        </div>
        <div className="bank-detail-summary">
          <h2>{transaction.name}{transaction.status === "Pending" && <small>Pending transaction</small>}</h2>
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
        <div className="bank-transaction-images">
          <h3><Camera size={18} /> Images</h3>
          <div className="bank-transaction-image-grid">
            {attachment?.map((image, index) => <figure className="bank-transaction-image-tile" key={`${image.name}-${index}`}><img src={image.url} alt={`Attachment: ${image.name}`} /><button className="bank-transaction-image-remove" aria-label={`Remove ${image.name}`} onClick={() => onRemoveAttachment(index)}><Trash2 size={16} /></button><span>{image.name}</span></figure>)}
            <button type="button" className="bank-transaction-image-add" onClick={() => upload.current?.click()}><strong>+</strong><span>Add</span></button>
          </div>
        </div>
        <button
          className="bank-detail-action bank-attach-conversation-action"
          onClick={() => onOpenSheet?.("message")}
        >
          <MessageSquarePlus size={23} strokeWidth={1.6} />
          <span>Attach to a conversation</span>
          <ChevronRight size={17} />
        </button>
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
        <h2>Details</h2>
        <div className="bank-detail-description">
          <span>Bravera Bank - {account.name}</span>
          <p>{transaction.name}</p>
          {transaction.description && <p>{transaction.description}</p>}
          <p>Transaction category information is automatically generated.</p>
        </div>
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
        <h3 className="bank-similar-heading">Similar transactions</h3>
        {similar.length ? (
          <div className="bank-similar-list">
            {similar.map((item) => <div key={item.id}><span>{dateLabel(item.date, "full")}</span><span>{money(Math.abs(item.amount))}</span></div>)}
          </div>
        ) : <p className="bank-no-similar">No additional merchant activity is available.</p>}
        <BankNotice>
          Notes and attached images are saved privately on this device.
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

export function DashboardPage({ type, onSignOut, signingOut, signOutError }: { type: DashboardType; onSignOut: () => void; signingOut: boolean; signOutError?: string }) {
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
  ].includes(requestedView)
    ? (requestedView as View)
    : "home";
  const [remoteAccounts, setRemoteAccounts] = useState<Account[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accountsLoadFailed, setAccountsLoadFailed] = useState(false);
  const [remoteCards, setRemoteCards] = useState<ApiCustomerCard[]>([]);
  const [accountPreferences, setAccountPreferences] = useLocalStore<Record<string, { name: string; visible: boolean; activity: boolean; alertsEnabled: boolean; lowBalanceThreshold: number }>>("bravera-mobile-account-preferences", {});
  useEffect(() => {
    let cancelled = false;
    void apiGetAccountPreferences().then(({ preferences }) => {
      if (!cancelled) setAccountPreferences((current) => ({ ...current, ...preferences }));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [setAccountPreferences]);
  useEffect(() => { let cancelled = false; void apiGetCustomerCards().then((result) => { if (!cancelled && result) setRemoteCards(result.cards); }); return () => { cancelled = true; }; }, []);
  useEffect(() => { let cancelled = false; void apiGetScheduled().then((items) => { if (!cancelled && items) setScheduled(items); }); return () => { cancelled = true; }; }, []);
  const allAccounts = accountsLoaded ? remoteAccounts : ACCOUNTS;
  const accountMap = useMemo(() => ({ ...ACCOUNT_BY_ID, ...Object.fromEntries(allAccounts.map((a) => [a.id, { ...a, name: accountPreferences[a.id]?.name || a.name }])) }), [allAccounts, accountPreferences]);
  const displayAccounts = allAccounts.filter((item) => accountPreferences[item.id]?.visible !== false).map((item) => ({ ...item, name: accountPreferences[item.id]?.name || item.name }));
  const availableDashboardTypes = accountsLoaded
    ? DASHBOARD_TYPES.filter((dashboardType) => remoteAccounts.some((item) => item.type === dashboardType))
    : [type];
  const visibleAccountIds = displayAccounts.filter((item) => item.type === type).map((item) => item.id);
  const account = accountMap[params.get("account") || ""] || accountMap[visibleAccountIds[0]] || remoteAccounts[0] || ACCOUNTS[0];
  useEffect(() => {
    if (!accountsLoaded || !remoteAccounts.length || availableDashboardTypes.includes(type)) return;
    const nextType = availableDashboardTypes[0];
    if (nextType) navigate(`/dashboards/${nextType}`, { replace: true });
  }, [accountsLoaded, availableDashboardTypes, navigate, remoteAccounts.length, type]);
  const [ledger, setLedger] = useLocalStore(
    "bravera-mobile-ledger",
    EMPTY_LEDGER,
  );
  useEffect(() => {
    let cancelled = false;
    void apiGetLedger().then((remote) => {
      if (!cancelled && remote) setLedger(remote);
    });
    return () => {
      cancelled = true;
    };
  }, [setLedger]);
  const [notes, setNotes] = useLocalStore<Record<string, string>>(
    "bravera-mobile-notes",
    INITIAL_NOTES,
  );
  const [flags, setFlags] = useLocalStore<Record<string, boolean>>(
    "bravera-mobile-flags",
    {},
  );
  const [cardPrefs, setCardPrefs] = useLocalStore<CardPrefs>(
    "bravera-mobile-cards",
    DEFAULT_CARD_SETTINGS,
    normalizeCardSettings,
  );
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
    { id: "goal-1", name: "Emergency fund", accountId: "savings", target: 6000, balance: 3480.75, roundUpEnabled: true, roundUpSplitPct: 50 },
  ]);
  const [donations, setDonations] = useLocalStore<GivingDonation[]>("bravera-mobile-giving", []);
  const [depositSwitch, setDepositSwitch] = useLocalStore<DepositSwitch | null>("bravera-mobile-switch-deposit", null);
  const [switchBills, setSwitchBills] = useLocalStore<BillSwitchItem[]>("bravera-mobile-switch-bills", []);
  const [taxDocs, setTaxDocs] = useLocalStore<TaxDoc[]>("bravera-mobile-taxdocs", DEFAULT_TAX_DOCS);
  const [rewardsPoints, setRewardsPoints] = useLocalStore("bravera-mobile-points", 4820);
  const [redemptions, setRedemptions] = useLocalStore<RewardRedemption[]>("bravera-mobile-redemptions", []);
  const [stops, setStops] = useLocalStore<StopPayment[]>("bravera-mobile-stops", DEFAULT_STOP_PAYMENTS);
  const [institutions, setInstitutions] = useState<ExternalInstitution[]>(DEFAULT_INSTITUTIONS);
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
  const [authSession, setAuthSession] = useLocalStore<AuthSession>(
    "bravera-session",
    EMPTY_SESSION,
  );
  useEffect(() => {
    if (!authSession.signedIn || !authSession.pinVerified) return;
    let cancelled = false;
    void apiGetExternalAccounts().then(({ accounts }) => {
      if (!cancelled) setInstitutions(accounts);
    }).catch(() => {
      if (!cancelled) setInstitutions([]);
    });
    return () => { cancelled = true; };
  }, [authSession.signedIn, authSession.pinVerified]);
  useEffect(() => {
    // Customer account APIs require a PIN-verified session. Defer this request
    // until the PIN gate is passed; otherwise the expected 403 looks like an outage.
    if (!authSession.signedIn || !authSession.pinVerified) return;
    let cancelled = false;
    setAccountsLoaded(false);
    setAccountsLoadFailed(false);
    void apiGetAccounts().then((result) => {
      if (cancelled) return;
      if (result) {
        setRemoteAccounts(result.accounts.map((a: ApiAccount) => ({
          ...a,
          type: (a.type === "business" ? "business-checking" : a.type) as Account["type"],
          routingNumber: "084009519",
        })));
      } else {
        setAccountsLoadFailed(true);
      }
      setAccountsLoaded(true);
    });
    return () => { cancelled = true; };
  }, [authSession.signedIn, authSession.pinVerified]);
  const [sessionLocked, setSessionLocked] = useState(
    () => Boolean(authSession.signedIn) && !authSession.pinVerified,
  );
  const [firstName, setFirstName] = useLocalStore(
    "bravera-mobile-name",
    authSession.user?.first || "Customer",
  );
  const [profilePhoto, setProfilePhoto] = useLocalStore<string | null>("bravera-mobile-profile-photo", null);
  const profileFullName = [firstName, authSession.user?.last].filter(Boolean).join(" ") || firstName;
  const [hideBalances, setHideBalances] = useLocalStore(
    "bravera-mobile-hidden",
    false,
  );
  const [attachments, setAttachments] = useState<Record<string, Attachment[]>>({});
  const [attachmentsLoaded, setAttachmentsLoaded] = useState(false);
  const attachmentOwner = authSession.user?.userId || authSession.user?.email || "anonymous";
  useEffect(() => {
    let cancelled = false;
    setAttachmentsLoaded(false);
    void loadImageAttachments(attachmentOwner).then((saved) => {
      if (!cancelled) setAttachments(saved);
    }).catch(() => {
      if (!cancelled) setAttachments({});
    }).finally(() => {
      if (!cancelled) setAttachmentsLoaded(true);
    });
    return () => { cancelled = true; };
  }, [attachmentOwner]);
  useEffect(() => {
    if (attachmentsLoaded) void saveImageAttachments(attachmentOwner, attachments).catch(() => {});
  }, [attachments, attachmentsLoaded, attachmentOwner]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const [activeAccount, setActiveAccount] = useState(visibleAccountIds[0]);
  const [prefersDark, setPrefersDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [nameDraft, setNameDraft] = useState(firstName);
  const [showFullAcct, setShowFullAcct] = useState(false);
  const [statementAcctId, setStatementAcctId] = useState(visibleAccountIds[0]);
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

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setPrefersDark(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const transactions = useMemo(
    () => ledger.transactions.filter((item) => accountPreferences[item.accountId]?.activity !== false),
    [ledger.transactions, accountPreferences],
  );
  const selectedTransaction = transactions.find(
    (item) => item.id === params.get("transaction"),
  );
  const balance = (id: string) =>
    Math.max(
      0,
      Math.round(
        (accountMap[id].balance + (ledger.adjustments[id] || 0)) * 100,
      ) / 100,
    );

  const todayIso = new Date().toISOString().slice(0, 10);
  const depositedToday = useMemo(
    () =>
      ledger.transactions
        .filter((t) => t.name === "MOBILE DEPOSIT" && t.date === todayIso)
        .reduce((sum, t) => sum + Math.max(0, t.amount), 0),
    [ledger.transactions, todayIso],
  );

  useEffect(() => {
    document.title = `${ACCOUNT_LABELS[type]} | Bravera Mobile Banking`;
    const firstAccountId = remoteAccounts?.find((item) => item.type === type)?.id || ACCOUNT_GROUPS[type][0];
    setActiveAccount(firstAccountId);
    setStatementAcctId(firstAccountId);
  }, [type, remoteAccounts]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: "instant" });
    const requestedSheet = params.get("sheet");
    setSheet(
      requestedSheet &&
        [
          "zelle", "cards", "settings", "notifications", "scheduled", "reports", "locations",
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

  const go = (next: View, extra: Record<string, string> = {}) => {
    setParams(next === "home" ? {} : { view: next, ...extra });
  };

  useEffect(() => {
    if (!authSession.signedIn) {
      navigate("/login", { replace: true });
      return;
    }
    if (!authSession.pinVerified && view !== "passcode") {
      setSessionLocked(true);
      go("passcode");
    }
  }, [authSession.signedIn, authSession.pinVerified, view, navigate]);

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
    setShowFullAcct(false);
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
  const recordOperation = async (operation: BankingOperation) => {
    try {
      const remote = await apiPostOperation(operation);
      setLedger(remote.ledger);
      setTxGen((generation) => generation + 1);
      setRecentTxIds(
        remote.ledger.transactions
          .filter((transaction) => transaction.reference === operation.reference)
          .map((transaction) => transaction.id)
          .slice(0, 10),
      );
      if (remote.scheduleId) {
        setScheduled((current) => [
          {
            id: remote.scheduleId!,
            kind: operation.kind === "pay" ? "pay" : "transfer",
            sourceId: operation.sourceId,
            destinationId: operation.destinationId,
            payee: operation.payee,
            amount: operation.amount,
            frequency: operation.frequency === "Weekly" ? "Weekly" : "Monthly",
            startDate: todayIso,
            memo: operation.memo,
            reference: operation.reference,
          },
          ...current.filter((item) => item.reference !== operation.reference),
        ]);
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : "The operation could not be completed.");
      throw error;
    }
  };

  /* ---- Alerts engine: settings thresholds drive real notifications ---- */
  const notifications = useMemo<BankNotification[]>(() => {
    const out: BankNotification[] = [];
    if (!accountsLoaded) return out;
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
      for (const card of remoteCards.filter((item) => remoteAccounts.some((accountItem) => accountItem.id === item.accountId))) {
        const st = cardPrefs[card.id];
        if (st?.reportedLost)
          push(`sec-lost-${card.id}`, "security", `${card.label} reported lost`,
            `Card ••${card.last4} was reported lost or stolen and locked. Order a replacement from Card Management.`, todayIso);
        else if (card.active === false || (st && !st.on))
          push(`sec-lock-${card.id}`, "security", `${card.label} turned off`,
            `Card ••${card.last4} is currently off. New purchases and ATM withdrawals are blocked.`, todayIso);
        else if (st?.travelNotices.length)
          push(`sec-travel-${card.id}`, "security", `Travel notice active on ••${card.last4}`,
            `${st.travelNotices.length} travel notice${st.travelNotices.length > 1 ? "s" : ""} on this card so it keeps working away from home.`, todayIso);
      }
    }

    if (appSettings.paymentReminders) {
      for (const a of remoteAccounts) {
        if (!a.nextPayment && !a.minimumPayment) continue;
        const bal = balance(a.id);
        if (bal <= 0) continue;
        const amt = a.nextPayment ?? a.minimumPayment ?? 0;
        push(`pay-${a.id}`, "payment", `${a.name} payment due`,
          `${money(amt)} due ${a.dueDate ?? "soon"} on ${a.name} x${a.number}. Pay it from Bill pay & loans.`, todayIso);
      }
    }

    if (appSettings.lowBalanceAlert) {
      for (const a of remoteAccounts) {
        if (a.kind !== "deposit") continue;
        const bal = balance(a.id);
        if (bal < appSettings.lowBalanceThreshold)
          push(`bal-${a.id}`, "balance", `Low balance in ${a.name}`,
            `${a.name} x${a.number} is at ${money(bal)}, under your ${money(appSettings.lowBalanceThreshold)} alert threshold.`, todayIso);
      }
    }
    for (const a of remoteAccounts) {
      const pref = accountPreferences[a.id];
      if (a.kind !== "deposit" || !pref?.alertsEnabled || !(pref.lowBalanceThreshold > 0)) continue;
      const bal = balance(a.id);
      if (bal < pref.lowBalanceThreshold) push(`acct-bal-${a.id}`, "balance", `Low balance in ${pref.name || a.name}`,
        `${pref.name || a.name} x${a.number} is at ${money(bal)}, under your ${money(pref.lowBalanceThreshold)} account alert threshold.`, todayIso);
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
  }, [appSettings, accountPreferences, cardPrefs, transactions, dismissedNotifs, clearedAt, todayIso, accountsLoaded, remoteCards, remoteAccounts, accountMap, ledger.adjustments]);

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
      await apiCancelScheduled(id);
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
    try {
      await apiVerifyPin(pin);
      setAuthSession((cur) => ({ ...cur, pinVerified: true }));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.toLowerCase().includes("incorrect")) return false;
      throw err;
    }
  };

  const unlockSession = () => {
    lastActivity.current = Date.now();
    setSessionLocked(false);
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
        void apiLockPin();
        setAuthSession((cur) => ({ ...cur, pinVerified: false }));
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
  }, [appSettings.autoLock, view]);

  const lockNow = () => {
    lastActivity.current = Date.now();
    void apiLockPin();
    setAuthSession((cur) => ({ ...cur, pinVerified: false }));
    setSessionLocked(true);
    go("passcode");
    setToast("Session locked. Enter your passcode.");
  };

  const resetAccounts = () => {
    setLedger(EMPTY_LEDGER);
    void apiResetLedger();
    setNotes(INITIAL_NOTES);
    setFlags({});
    setCardPrefs(DEFAULT_CARD_SETTINGS);
    setAppSettings(DEFAULT_APP_SETTINGS);
    setScheduled([]);
    setReadState({ ids: [], clearedAt: null });
    setFirstName(authSession.user?.first || "Customer");
    setHideBalances(false);
    setAttachments({});
    try {
      window.localStorage.removeItem("bravera-mobile-messages");
    } catch {
      /* Memory-only mode. */
    }
    closeSheet();
    setToast("Displayed account data has been reset in this app.");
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
      attached={Boolean(attachments[item.id]?.length)}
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

  const toggleCardPref = (cardId: string) => {
    setCardPrefs((prev) => {
      const current = prev[cardId] || DEFAULT_CARD_SETTINGS[cardId] || DEFAULT_CARD_SETTINGS["debit-checking"];
      return { ...prev, [cardId]: { ...current, on: !current.on } };
    });
  };
  const updateCard = (cardId: string, patch: Partial<CardSettings>) => {
    setCardPrefs((prev) => {
      const current = prev[cardId] || DEFAULT_CARD_SETTINGS[cardId] || DEFAULT_CARD_SETTINGS["debit-checking"];
      return { ...prev, [cardId]: { ...current, ...patch } };
    });
    if (typeof patch.on === "boolean" && remoteCards.some((item) => item.id === cardId)) {
      void apiSetCustomerCardStatus(cardId, patch.on).then(() => {
        setRemoteCards((current) => current.map((item) => item.id === cardId ? { ...item, active: patch.on! } : item));
      }).catch((error) => setToast(error instanceof Error ? error.message : "Card status could not be updated."));
    }
  };
  const reissueCustomerCard = async (cardId: string) => {
    const result = await apiReissueCustomerCard(cardId);
    setRemoteCards((current) => [
      ...current.map((item) => item.id === cardId ? { ...item, active: false } : item),
      result.card,
    ]);
    setCardPrefs((current) => ({ ...current, [result.card.id]: { ...DEFAULT_CARD_SETTINGS["debit-checking"], on: true, reportedLost: false } }));
    return result.card.id;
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
        adjustments.checking = Math.round(((adjustments.checking ?? 0) + item.value) * 100) / 100;
        const tx: Transaction = {
          id: `rwd-${crypto.randomUUID()}`, accountId: "checking",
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
  const focusedOverviewAccount = accountMap[activeAccount] || account;
  const infoAccount = view === "home" ? activeAccountObj : account;
  const activeCardId =
    view === "transactions" ? account.cardId : activeAccountObj.cardId;
  const activeCardFrozen = activeCardId
    ? Boolean(cardPrefs[activeCardId]) && !cardPrefs[activeCardId].on
    : false;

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
      attachment={attachments[tx.id] || []}
      onAttachment={(value) =>
        setAttachments((current) => ({
          ...current,
          [tx.id]: [...(current[tx.id] || []), value],
        }))
      }
      onRemoveAttachment={(index) =>
        setAttachments((current) => {
          const remaining = (current[tx.id] || []).filter((_, i) => i !== index);
          const next = { ...current };
          if (remaining.length) next[tx.id] = remaining;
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
      onOpenSheet={(sh) => setSheet(sh)}
      notify={setToast}
    />
  );

  // Before PIN verification, the account request is intentionally deferred;
  // render the PIN gate now instead of waiting forever for accountsLoaded.
  if (!authSession.pinVerified) {
    return (
      <main className="customer-loading">
        <PasscodeGate
          hasPin={authSession.hasPin !== false}
          onVerify={verifyPin}
          onUnlock={unlockSession}
        />
      </main>
    );
  }
  if (!accountsLoaded) return <BankLoading title="Loading your accounts" detail="Retrieving the accounts opened for your profile." />;
  if (accountsLoadFailed) return <BankLoading title="Accounts unavailable" detail="We couldn’t load your account information. Check your connection and retry." onRetry={() => window.location.reload()} error />;
  if (remoteAccounts.length === 0) {
    return <main className="customer-loading"><h1>Welcome, {authSession.user?.first || "Customer"}</h1><p>Your customer profile is ready, but no accounts have been set up yet. Contact Bravera for assistance.</p></main>;
  }

  return (
    <div
      className={`bank-native ${isDesktop ? "bank-is-desktop" : "bank-stage"} ${
        appSettings.theme === "dark" ||
        (appSettings.theme === "system" &&
          prefersDark &&
          appSettings.theme === "system")
          ? "bank-dark"
          : ""
      }`}
      data-online-banking
    >
      {isDesktop ? (
        <DesktopDashboard
          type={type}
          view={view}
          accountIds={visibleAccountIds}
          dashboardTypes={availableDashboardTypes}
          activeAccount={activeAccount}
          onSelectActiveAccount={setActiveAccount}
          account={account}
          firstName={firstName}
          profilePhoto={profilePhoto}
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
          cardPrefs={cardPrefs}
          onToggleCardLock={(cardId) => toggleCardPref(cardId)}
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
        <div className="bank-phone-scroll" ref={scroller}>
          <div
            className="bank-view-enter"
            key={`${type}-${view}-${params.get("transaction") || ""}`}
          >
            {view === "home" && (
              <>
                <section className="bank-dashboard-hero">
                  <div className="bank-dashboard-topbar">
                    <div className="bank-topbar-cluster">
                      <button
                        type="button"
                        className="bank-icon-button bank-bell"
                        aria-label={`Alerts${notifications.length ? `, ${notifications.length} unread` : ""}`}
                        onClick={() => setSheet("notifications")}
                      >
                        <BellRing size={21} strokeWidth={2.1} />
                        {notifications.length > 0 && (
                          <span className="bank-bell-badge">{notifications.length}</span>
                        )}
                      </button>
                      <button
                        className="bank-icon-button"
                        aria-label="Open account menu"
                        onClick={() => setSheet("menu")}
                      >
                        <Menu size={23} strokeWidth={2.5} />
                      </button>
                    </div>
                    <span className="bank-status-label">
                      {sessionLocked ? "Session locked • " : ""}{activeCardFrozen ? "Card frozen • " : ""}Online banking
                    </span>
                  </div>
                  <div className="bank-greeting">
                    <h1>Hi, {firstName}</h1>
                    <button
                      onClick={() => {
                        setNameDraft(firstName);
                        setSheet("profile");
                      }}
                      aria-label="Open profile"
                    >
                      <ProfileAvatar photo={profilePhoto} name={profileFullName} />
                    </button>
                  </div>
                  <SectionHeading
                    title="Account totals"
                    onMore={() => setSheet("options")}
                    label="Account options"
                  />
                  <AccountCarousel
                    key={type}
                    accounts={visibleAccountIds.map((id) => accountMap[id]).filter(Boolean)}
                    balance={balance}
                    hidden={hideBalances}
                    onOpen={openAccount}
                    onViewAll={() => go("accounts")}
                    onChange={setActiveAccount}
                  />
                  <div className="bank-quick-actions">
                    {(
                      [
                        ["transfer", "Transfer", Repeat2],
                        ["deposit", "Deposit", Download],
                        ["pay", "Pay", ReceiptDollar],
                        ["message", "Message", MessageSquarePlus],
                        ["menu", "More", MoreHorizontal],
                      ] as const
                    ).map(([action, title, Icon]) => (
                      <button key={action} onClick={() => setSheet(action)}>
                        <Icon size={31} strokeWidth={1.7} />
                        <span>{title}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="bank-overview-content">


                  <section className="bank-dashboard-promo bank-switchkit-card" aria-labelledby="switch-kit-card-title">
                    <div className="bank-dashboard-card-heading">
                      <h2 id="switch-kit-card-title">Switch Kit</h2>
                      <button type="button" className="bank-icon-button" aria-label="Open Switch Kit" onClick={() => setSheet("switchkit")}><MoreHorizontal size={20} /></button>
                    </div>
                    <h3>Move Paychecks and Auto Payments with Ease</h3>
                    <p>Easily organize direct deposit and recurring payments in one place. The Switch Kit guides you through each step—securely and on your timeline. Less juggling. More simplicity.</p>
                    <button type="button" className="bank-dashboard-promo-button" onClick={() => setSheet("switchkit")}>Switch Now</button>
                    <span className="bank-dashboard-card-footnote"><Repeat2 size={15} /> Bravera Switch Kit</span>
                  </section>

                  <section className="bank-dashboard-promo bank-bulletin-card" aria-labelledby="bulletin-card-title">
                    <div className="bank-dashboard-card-heading">
                      <h2 id="bulletin-card-title">Bulletin</h2>
                      <button type="button" className="bank-icon-button" aria-label="Bulletin information" onClick={() => setToast("Bravera Bulletin — helpful ideas for your financial journey.")}><MoreHorizontal size={20} /></button>
                    </div>
                    <img className="bank-bulletin-image" src="/images/mobile/hiker-landscape.jpg" alt="A hiker taking in a mountain view" loading="lazy" />
                    <div className="bank-bulletin-copy">
                      <h3>Take the next step with confidence</h3>
                      <p>Simple financial habits can help you move toward the goals that matter to you.</p>
                    </div>
                  </section>

                  <section
                    className="bank-transactions-panel"
                    aria-busy={txLoading}
                  >
                    <SectionHeading
                      title="Transactions"
                      extra={
                        <div className="bank-section-actions">
                          {focusedOverviewAccount?.kind === "credit" && (
                            <button
                              type="button"
                              className="bank-chip"
                              aria-label="Open rewards redemption"
                              onClick={() => setSheet("rewards")}
                            >
                              <Sparkles size={14} /> {rewardsPoints.toLocaleString()} pts
                            </button>
                          )}
                          <button
                            type="button"
                            className="bank-icon-button"
                            aria-label="Search transactions"
                            onClick={() => go("transactions", { account: activeAccount, search: "true" })}
                          >
                            <Search size={19} strokeWidth={1.9} />
                          </button>
                        </div>
                      }
                      onMore={() => {
                        go("transactions", {
                          account: activeAccount,
                          search: "true",
                        });
                      }}
                      label="Transaction options"
                    />
                    {txLoading ? (
                      <TransactionSkeleton rows={6} overview />
                    ) : (
                      <div className="bank-transaction-list">
                        {overview.map((item, i) => row(item, true, i))}
                      </div>
                    )}
                    <button
                      className="bank-see-more"
                      onClick={() =>
                        go("transactions", { account: activeAccount })
                      }
                    >
                      See more
                    </button>
                  </section>


                  <BankNotice />
                </div>
              </>
            )}

            {view === "transactions" && (
              <>
                <NativeHeader
                  title="Transactions"
                  onBack={() => go("home")}
                  right={
                    <div className="bank-header-actions">
                      <button
                        type="button"
                        className={`bank-icon-button ${txLoading ? "is-spinning" : ""}`}
                        aria-label="Refresh transactions"
                        onClick={() => triggerTxLoad(520)}
                      >
                        <RefreshCw size={19} strokeWidth={1.9} />
                      </button>
                      <button
                        className="bank-icon-button"
                        aria-label="Search transactions"
                        onClick={toggleSearch}
                      >
                        <Search size={23} strokeWidth={1.8} />
                      </button>
                    </div>
                  }
                />
                <div className="bank-history-content" aria-busy={txLoading}>
                  <AccountSummary
                    account={account}
                    balance={balance(account.id)}
                    detailed
                    hideBalance={hideBalances}
                    onInfo={() => setSheet("account-info")}
                  />
                  {(searchOpen || params.get("search")) && (
                    <div className="bank-search-tools">
                      <div>
                        <Search size={17} />
                        <input
                          aria-label="Search transactions"
                          placeholder="Search transactions"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          autoFocus
                        />
                        <button
                          className="bank-icon-button"
                          aria-label="Clear transaction search"
                          onClick={() => setQuery("")}
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <label>
                        <SlidersHorizontal size={16} />
                        <select
                          aria-label="Filter transactions"
                          value={activityFilter}
                          onChange={(event) => {
                            setActivityFilter(event.target.value);
                            triggerTxLoad(220);
                          }}
                        >
                          <option value="all">All transactions</option>
                          <option value="debits">Money out</option>
                          <option value="credits">Money in</option>
                        </select>
                      </label>
                    </div>
                  )}
                  {txLoading ? (
                    <TransactionSkeleton groups={2} />
                  ) : (
                    <>
                      {Object.entries(grouped).map(([date, items], groupIdx) => (
                        <section className="bank-date-group" key={date}>
                          <h2>{dateLabel(date, "group")}</h2>
                          <div className="bank-history-list">
                            {items.map((item, i) =>
                              row(item, false, groupIdx * 3 + i),
                            )}
                          </div>
                        </section>
                      ))}
                      {!history.length && (
                        <div className="bank-empty-state">
                          <Search size={30} />
                          <h2>No transactions found</h2>
                          <p>Try a different search or transaction filter.</p>
                          <button
                            className="bank-text-button"
                            onClick={() => {
                              setQuery("");
                              setActivityFilter("all");
                            }}
                          >
                            Clear filters
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <BankNotice />
                </div>
              </>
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
              <>
                <NativeHeader title="Accounts" onBack={() => go("home")} />
                <div className="bank-accounts-content">
                  <p className="bank-accounts-intro">
                    Your accounts, in one place.
                  </p>
                  {availableDashboardTypes.map((group) => (
                    <section key={group}>
                      <h2>{ACCOUNT_LABELS[group]}</h2>
                      {displayAccounts.filter((item) => item.type === group).map(
                        (item) => (
                          <AccountSummary
                            key={item.id}
                            account={item}
                            balance={balance(item.id)}
                            hideBalance={hideBalances}
                            onOpen={() =>
                              navigate(
                                `/dashboards/${group}?view=transactions&account=${item.id}`,
                              )
                            }
                          />
                        ),
                      )}
                    </section>
                  ))}
                  <BankNotice />
                </div>
              </>
            )}

            {view === "passcode" && (
              <PasscodeGate
                hasPin={authSession.hasPin !== false}
                onVerify={verifyPin}
                onUnlock={unlockSession}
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
            accounts={displayAccounts.filter((item) => item.kind === "deposit" && item.canSpend !== false)}
            initialAccount={account.id}
            balance={balance}
            onSend={async (payment) => {
              const reference = `ZL-${String(Math.floor(100000 + Math.random() * 900000))}`;
              const remote = await apiPostOperation({
                kind: "zelle",
                sourceId: payment.sourceId,
                amount: payment.amount,
                payee: payment.recipient,
                memo: payment.memo,
                reference,
              });
              setLedger(remote.ledger);
              setTxGen((generation) => generation + 1);
              setRecentTxIds(remote.ledger.transactions.filter((transaction) => transaction.reference === reference).map((transaction) => transaction.id).slice(0, 10));
              return reference;
            }}
            onClose={closeSheet}
          />
        )}

        {sheet === "menu" && (
          <NativeSheet title="Menu" onClose={closeSheet} drawer>
            <div className="bank-menu-profile">
              <img src={MOBILE_ASSETS.menuLogo} alt="Bravera Bank" />
              <div>
                <ProfileAvatar photo={profilePhoto} name={profileFullName} />
                <span>
                  {firstName}'s accounts<small>Your accounts</small>
                </span>
              </div>
            </div>
            <button
              className="bank-menu-home"
              onClick={() => {
                closeSheet();
                go("home");
              }}
            >
              <LayoutDashboard size={19} />
              Dashboard
            </button>
            <p className="bank-menu-label">BANKING</p>
            <nav className="bank-menu-primary" aria-label="Banking navigation">
              <button onClick={() => { closeSheet(); go("home"); }}><LayoutDashboard size={19} />Dashboard</button>
              <button onClick={() => { closeSheet(); go("accounts"); }}><Wallet size={19} />Accounts</button>
              <button onClick={() => setSheet("message")}><MessageSquarePlus size={19} />Messages</button>
              <button onClick={() => setSheet("transfer")}><Repeat2 size={19} />Transfers</button>
              <button onClick={() => setSheet("deposit")}><Download size={19} />Deposit checks</button>
              <button onClick={() => setSheet("billpay")}><Banknote size={19} />Bill pay</button>
              <button onClick={() => setSheet("zelle")}><CircleDollarSign size={19} />Send money with Zelle®</button>
              <button onClick={() => setSheet("give")}><PiggyBank size={19} />Savings Center</button>
              <button onClick={() => setSheet("give")}><Sparkles size={19} />Giving Center</button>
              <button onClick={() => setSheet("switchkit")}><Repeat2 size={19} />Switch Kit</button>
              <button onClick={() => setSheet("locations")}><ShieldAlertIcon size={19} />Support</button>
            </nav>
            <p className="bank-menu-label bank-menu-secondary-label">ACCOUNT TYPES</p>
            <nav className="bank-menu-secondary-nav" aria-label="Account type dashboards">
              {availableDashboardTypes.map((group) => {
                const Icon = ACCOUNT_ICONS[group];
                return (
                  <Link
                    key={group}
                    to={`/dashboards/${group}`}
                    onClick={closeSheet}
                    className={group === type ? "is-active" : ""}
                    aria-current={group === type ? "page" : undefined}
                  >
                    <Icon size={19} />
                    <span>{ACCOUNT_LABELS[group]}</span>
                    {group === type && <Check size={17} />}
                  </Link>
                );
              })}
            </nav>
            <p className="bank-menu-label bank-menu-tools-label">TOOLS</p>
            <div className="bank-menu-tools bank-menu-tools-list">
              <button onClick={() => setSheet("zelle")}><Send size={18} />Send money with Zelle&reg;</button>

              <button onClick={() => setSheet("cards")}>
                <CreditCard size={18} />
                Card controls
              </button>
              <button onClick={() => setSheet("statements")}>
                <FileSpreadsheet size={18} />
                Statements
              </button>
              <button onClick={() => setSheet("scheduled")}>
                <CalendarClock size={18} />
                Scheduled &amp; recurring
                {scheduled.length > 0 && <span className="bank-menu-count">{scheduled.length}</span>}
              </button>
              <button onClick={() => setSheet("billpay")}>
                <Banknote size={18} />
                Bill pay
                {billPayments.filter((b) => b.status === "Scheduled").length > 0 && (
                  <span className="bank-menu-count">{billPayments.filter((b) => b.status === "Scheduled").length}</span>
                )}
              </button>
              <button onClick={() => setSheet("wires")}>
                <LinkIcon size={18} />
                Wire transfer
                {wires.filter((w) => w.status === "pending_callback").length > 0 && (
                  <span className="bank-menu-count">{wires.filter((w) => w.status === "pending_callback").length}</span>
                )}
              </button>
              <button onClick={() => setSheet("estatements")}>
                <FileText size={18} />
                eStatements
                {estmtEnrollment.accountIds.length > 0 && <span className="bank-menu-count">{estmtEnrollment.accountIds.length}</span>}
              </button>
              <button onClick={() => setSheet("reports")}>
                <BarChart3 size={18} />
                Reports &amp; export
              </button>
              <button onClick={() => setSheet("give")}>
                <Sparkles size={18} />
                Giving &amp; Savings Center
              </button>
              <button onClick={() => setSheet("switchkit")}>
                <Repeat2 size={18} />
                Switch Kit
                {(depositSwitch?.status === "submitted" ? 1 : 0) + switchBills.length > 0 && (
                  <span className="bank-menu-count">
                    {(depositSwitch?.status === "submitted" ? 1 : 0) + switchBills.length}
                  </span>
                )}
              </button>
              <button onClick={() => setSheet("linked")}>
                <Landmark size={18} />
                Linked institutions
                {institutions.length > 0 && <span className="bank-menu-count">{institutions.length}</span>}
              </button>
              <button onClick={() => setSheet("taxdocs")}>
                <FileText size={18} />
                Tax documents
              </button>
              <button onClick={() => setSheet("idtheft")}>
                <ShieldAlertIcon size={18} />
                ID Theft Smart
              </button>
              <button onClick={() => setSheet("stop-payments")}>
                <ScanLine size={18} />
                Stop payment
              </button>
              <button onClick={() => setSheet("overdraft")}>
                <Banknote size={18} />
                Overdraft coverage
              </button>
              <button onClick={() => setSheet("locations")}>
                <MapPin size={18} />
                Branch &amp; ATM locator
              </button>
              <button onClick={() => setSheet("settings")}>
                <Settings size={18} />
                Settings
              </button>
            </div>
            <div className="bank-menu-bottom">
              <div className="bank-menu-user-footer">
                <ProfileAvatar photo={profilePhoto} name={profileFullName} />
                <strong>{profileFullName}</strong>
                <ChevronRight size={18} />
              </div>
              <button
                onClick={() => {
                  closeSheet();
                  lockNow();
                }}
              >
                <LockKeyhole size={18} />
                Lock session
              </button>
              <button onClick={() => { closeSheet(); lockNow(); }}>
                <Lock size={18} />
                Lock now
              </button>
              <BankNotice>
                Mobile banking for your Bravera accounts.
              </BankNotice>
            </div>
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

              <button onClick={() => setSheet("zelle")}><Send size={21} />Send money with Zelle&reg;<ChevronRight size={18} /></button>
              <button onClick={() => setSheet("cards")}>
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
              <button onClick={() => setSheet("billpay")}>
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
              <button onClick={() => setSheet("settings")}>
                <Settings size={21} />
                Settings
                <ChevronRight size={18} />
              </button>
              <button onClick={resetAccounts}>
                <ArrowLeftRight size={21} />
                Reset app data
                <ChevronRight size={18} />
              </button>
            </div>
            <BankNotice />
          </NativeSheet>
        )}

        {sheet === "account-info" && (
          <NativeSheet title="Details" onClose={closeSheet} wide fullScreen>
            <nav className="bank-account-service-list" aria-label="Account services">
              <button onClick={() => { closeSheet(); go("transactions", { account: infoAccount.id }); }}><FileText size={21} />Transactions</button>
              <button onClick={() => setSheet("zelle")}><CircleDollarSign size={21} />Send money with Zelle®</button>
              <button onClick={() => setSheet("deposit")}><Download size={21} />Deposit checks</button>
              <button onClick={() => { setStatementAcctId(infoAccount.id); setSheet("statements"); }}><FileSpreadsheet size={21} />Documents</button>
              <button onClick={() => setSheet("stop-payments")}><ScanLine size={21} />Stop payments</button>
              {infoAccount.cardId && <button onClick={() => setSheet("cards")}><CreditCard size={21} />Card management</button>}
              <button onClick={() => setSheet("notifications")}><BellRing size={21} />Alert preferences</button>
              <button onClick={() => setSheet("account-settings")}><Settings size={21} />Settings</button>
              <button onClick={() => setSheet("message")}><MessageSquarePlus size={21} />Attach to a conversation</button>
            </nav>
            <h3 className="bank-account-info-heading">Details</h3>
            <dl className="bank-account-information">
              <div>
                <dt>Account</dt>
                <dd>{infoAccount.name}</dd>
              </div>
              <div>
                <dt>Account number</dt>
                <dd className="bank-inline-actions">
                  <span>
                    {showFullAcct
                      ? infoAccount.fullNumber
                      : `••••••${infoAccount.number}`}
                  </span>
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
                    onClick={() =>
                      copyText(infoAccount.fullNumber, "Account number")
                    }
                  >
                    <Copy size={14} />
                  </button>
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
                  onClick={() => setSheet("cards")}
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
            <div className="bank-info-cta-row">
              <button className="bank-primary-button" onClick={() => setSheet("account-settings")}>Account settings</button>
            </div>
            <BankNotice>Balances reflect your current available funds.</BankNotice>
          </NativeSheet>
        )}

        {sheet === "account-settings" && (
          <NativeSheet title="Account settings" onClose={closeSheet} wide>
            <AccountPreferences account={infoAccount} preferences={accountPreferences[infoAccount.id]} onSave={(patch) => { const saved = { name: patch.name || infoAccount.name, visible: patch.visible, activity: patch.activity, alertsEnabled: patch.alertsEnabled, lowBalanceThreshold: patch.lowBalanceThreshold }; setAccountPreferences((current) => ({ ...current, [infoAccount.id]: saved })); void apiSetAccountPreferences(infoAccount.id, saved).catch(() => setToast("Saved on this device only; server sync is unavailable.")); }} notify={setToast} onDocuments={() => { setStatementAcctId(infoAccount.id); setSheet("statements"); }} onAdvanced={() => setSheet("settings")} />
          </NativeSheet>
        )}

        {sheet === "cards" && (
          <NativeSheet title="Manage card" onClose={closeSheet} wide>
            {remoteCards.filter((cardItem) => remoteAccounts.some((accountItem) => accountItem.id === cardItem.accountId)).length ? <CardManagement
              cards={remoteCards.filter((cardItem) => remoteAccounts.some((accountItem) => accountItem.id === cardItem.accountId))}
              accounts={remoteAccounts}
              holderName={profileFullName}
              prefs={cardPrefs}
              initialCardId={activeCardId || undefined}
              onChange={updateCard}
              onReorder={reissueCustomerCard}
              notify={setToast}
            /> : <p className="bank-empty-state">No cards are associated with your open accounts.</p>}
          </NativeSheet>
        )}

        {sheet === "settings" && (
          <NativeSheet title="Settings" onClose={closeSheet} wide>
            <SettingsPanel
              settings={appSettings}
              onChange={(patch) => setAppSettings((cur) => ({ ...cur, ...patch }))}
              firstName={firstName}
              profilePhoto={profilePhoto}
              accounts={displayAccounts}
              onRename={setFirstName}
              hideBalances={hideBalances}
              onToggleHideBalances={() => setHideBalances((v) => !v)}
              onReset={resetAccounts}
              onPasscode={() => {
                closeSheet();
                lockNow();
              }}
              notify={setToast}
              onChangePassword={async (currentPassword, newPassword) => {
                await apiChangePassword(currentPassword, newPassword);
              }}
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
              sourceAccounts={displayAccounts.filter((a) => a.kind === "deposit" && a.canSpend !== false && a.isLocked !== true)}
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
              holder={profileFullName}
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
              accounts={displayAccounts}
              balance={balance}
              onRemove={async (id) => {
                await apiUnlinkExternalAccount(id);
                setInstitutions((cur) => cur.filter((i) => i.id !== id));
              }}
              onAdd={async (input) => {
                const { account } = await apiLinkExternalAccount(input);
                setInstitutions((cur) => [account, ...cur]);
                return account;
              }}
              onTransfer={async (input) => {
                const { account } = await apiTransferExternal(input);
                setInstitutions((cur) => cur.map((item) => item.id === account.id ? account : item));
                const [accountResult, ledgerResult] = await Promise.all([apiGetAccounts(), apiGetLedger()]);
                if (accountResult) setRemoteAccounts(accountResult.accounts.map((item) => ({ ...item, type: (item.type === "business" ? "business-checking" : item.type) as Account["type"], routingNumber: item.routingNumber || "084009519" })));
                if (ledgerResult) setLedger(ledgerResult);
                return account;
              }}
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
              sourceAccounts={displayAccounts.filter((a) => a.kind === "deposit" && a.canSpend !== false && a.isLocked !== true)}
              balance={balance}
              initialTab={params.get("tab") === "payees" ? "payees" : undefined}
              onAddPayee={(p) => setPayees((cur) => [{ ...p, id: `py-${crypto.randomUUID()}`, createdAt: todayIso }, ...cur])}
              onUpdatePayee={(id, patch) => setPayees((cur) => cur.map((p) => (p.id === id ? { ...p, ...patch } : p)))}
              onDeletePayee={(id) => setPayees((cur) => cur.filter((p) => p.id !== id))}
              onSchedulePayment={(p) => {
                setBillPayments((cur) => [
                  { ...p, id: `bp-${crypto.randomUUID()}`, status: "Scheduled" as const }, ...cur,
                ]);
                setLedger((current) => current);
              }}
              onPayNow={async (id) => {
                const payment = billPayments.find((item) => item.id === id);
                if (!payment || payment.status !== "Scheduled") throw new Error("This payment is no longer scheduled.");
                const payee = payees.find((item) => item.id === payment.payeeId);
                if (!payee) throw new Error("The saved payee could not be found.");
                const confirmation = `BP-${String(Math.floor(100000 + Math.random() * 900000))}`;
                await recordOperation({
                  kind: "pay",
                  sourceId: payment.sourceAccountId,
                  amount: payment.amount,
                  payee: payee.name,
                  memo: payment.memo,
                  reference: confirmation,
                });
                setBillPayments((current) => current.map((item) => item.id === id ? { ...item, status: "Paid", paidAt: todayIso, confirmation } : item));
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
              holder={profileFullName}
              onEnroll={(next) => { setEstmtEnrollment(next); setToast("eStatements enrollment saved."); }}
              onToggleAccount={(accountId) =>
                setEstmtEnrollment((cur) => ({
                  ...cur,
                  accountIds: cur.accountIds.includes(accountId)
                    ? cur.accountIds.filter((x) => x !== accountId)
                    : [...cur.accountIds, accountId],
                }))
              }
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
              onSubmitWire={async (w) => {
                const bene = wireBeneficiaries.find((item) => item.id === w.beneficiaryId);
                if (!bene) throw new Error("Choose a saved wire beneficiary.");
                const fee = bene.domestic ? DOMESTIC_WIRE_FEE : INTERNATIONAL_WIRE_FEE;
                const needsCallback = w.amount >= WIRE_CALLBACK_THRESHOLD;
                const id = `wire-${crypto.randomUUID()}`;
                const confirmation = needsCallback ? undefined : `WT-${String(Math.floor(100000 + Math.random() * 900000))}`;
                if (!needsCallback) {
                  await recordOperation({
                    kind: "wire",
                    sourceId: w.sourceAccountId,
                    amount: Math.round((w.amount + fee) * 100) / 100,
                    payee: bene.name,
                    memo: [w.memo, `Wire amount ${money(w.amount)}; fee ${money(fee)}`].filter(Boolean).join(" · "),
                    reference: confirmation!,
                  });
                }
                setWires((current) => [{
                  ...w, id, date: todayIso,
                  status: needsCallback ? "pending_callback" : "sent",
                  fee,
                  callback: {
                    required: needsCallback, calledNumber: "(701) 555-0100",
                    verifiedBy: needsCallback ? "Pending" : "Not required", matched: !needsCallback,
                    verifiedAt: needsCallback ? undefined : todayIso,
                  },
                  confirmation,
                }, ...current]);
              }}
              onVerifyCallback={async (id, matched) => {
                const pending = wires.find((wire) => wire.id === id);
                if (!pending || pending.status !== "pending_callback") throw new Error("This wire is no longer awaiting verification.");
                const bene = wireBeneficiaries.find((item) => item.id === pending.beneficiaryId);
                if (matched && !bene) throw new Error("The beneficiary could not be found.");
                const confirmation = matched ? `WT-${String(Math.floor(100000 + Math.random() * 900000))}` : undefined;
                if (matched && bene) {
                  await recordOperation({
                    kind: "wire",
                    sourceId: pending.sourceAccountId,
                    amount: Math.round((pending.amount + pending.fee) * 100) / 100,
                    payee: bene.name,
                    memo: [pending.memo, `Wire amount ${money(pending.amount)}; fee ${money(pending.fee)}`].filter(Boolean).join(" · "),
                    reference: confirmation!,
                  });
                }
                setWires((current) => current.map((wire) => wire.id === id ? {
                  ...wire,
                  status: matched ? "sent" : "rejected",
                  callback: { ...wire.callback, matched, verifiedAt: todayIso, verifiedBy: "You" },
                  confirmation,
                } : wire));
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
              className="bank-action-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (nameDraft.trim()) {
                  setFirstName(nameDraft.trim().slice(0, 20));
                  closeSheet();
                  setToast("Display name updated.");
                }
              }}
            >
              <ProfileAvatar photo={profilePhoto} name={profileFullName} className="bank-profile-large bank-profile-initials" />
              <label htmlFor="profile-photo-upload">Upload a profile photo</label>
              <input id="profile-photo-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
                  setToast("Choose a JPG, PNG, or WebP image under 10 MB."); input.value = ""; return;
                }
                try {
                  const bitmap = await createImageBitmap(file);
                  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
                  const canvas = document.createElement("canvas");
                  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
                  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
                  const context = canvas.getContext("2d");
                  if (!context) throw new Error("Image conversion is unavailable.");
                  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                  bitmap.close();
                  const compressed = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image conversion failed.")), "image/jpeg", 0.82));
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === "string") {
                      try { setProfilePhoto(reader.result); setToast("Profile photo updated."); }
                      catch { setToast("That image could not be saved. Try a smaller photo."); }
                    }
                  };
                  reader.onerror = () => setToast("Could not read that image. Please try another.");
                  reader.readAsDataURL(compressed);
                } catch {
                  setToast("Could not process that photo. Please choose another image.");
                } finally { input.value = ""; }
              }} />
              {profilePhoto && <button type="button" className="bank-secondary-button" onClick={() => setProfilePhoto(null)}>Remove profile photo</button>}
              <p className="bank-form-intro">
                Choose the display name shown in your Bravera profile.
              </p>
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
              {signOutError && <p className="bank-form-error" role="alert">{signOutError}</p>}
              <button className="bank-secondary-button" type="button" onClick={onSignOut} disabled={signingOut}>
                {signingOut ? "Signing out…" : "Sign out"}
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
