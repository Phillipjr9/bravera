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
  BellRing,
  ArrowUpRight,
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
  MessageSquarePlus,
  MoreHorizontal,
  NotebookPen,
  PiggyBank,
  Plus,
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
  recentAccountTransactions,
  BRAVERA_ROUTING,
  DASHBOARD_TYPES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_CARD_SETTINGS,
  DEFAULT_INSTITUTIONS,
  DEFAULT_STOP_PAYMENTS,
  DEFAULT_TAX_DOCS,
  DEFAULT_ZELLE_ENROLLMENT,
  CARDS,
  MOBILE_ASSETS,
  STOP_PAYMENT_FEE,
  SAMPLE_TRANSACTIONS,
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
  type ZelleEnrollment,
  type ZelleRequest,
} from "../data/mobileBanking";
import { CardManagement } from "../components/banking/CardManagement";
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
import { apiCancelPendingZelle, apiGetCardProfiles, apiGetLedger, apiHasAccessToken, apiLockPin, apiPostOperation, apiVerifyPin, type EditableCardProfile } from "../utils/api";
import { EMPTY_SESSION, type AuthSession } from "../utils/session";
import { useLocalStore } from "../utils/useLocalStore";
import "../styles/mobile-banking.css";
import "../styles/dark-mode.css";

export { DASHBOARD_TYPES };
export type { DashboardType };

const ACCOUNT_ICONS = {
  business: BriefcaseBusiness,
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

const APP_THEME_MIGRATION_KEY = "bravera-app-theme-light-default-v1";

function normalizeAppSettings(raw: unknown): AppSettings {
  const saved = raw && typeof raw === "object" ? raw as Partial<AppSettings> : {};
  const theme = saved.theme === "light" || saved.theme === "dark" || saved.theme === "system"
    ? saved.theme
    : DEFAULT_APP_SETTINGS.theme;
  const settings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...saved, theme };
  try {
    if (window.localStorage.getItem(APP_THEME_MIGRATION_KEY) !== "1") {
      // Older installs defaulted to System, which turned the whole demo dark
      // on devices using a dark OS theme. Migrate that legacy default to Light.
      if (settings.theme === "system") settings.theme = "light";
      window.localStorage.setItem(APP_THEME_MIGRATION_KEY, "1");
    }
  } catch {
    /* Default to the light Bravera dashboard when storage is unavailable. */
  }
  return settings;
}

function normalizeLinkedInstitutions(raw: unknown): ExternalInstitution[] {
  const institutions = Array.isArray(raw) ? raw : DEFAULT_INSTITUTIONS;
  return institutions
    .filter((item): item is ExternalInstitution => Boolean(item && typeof item === "object" && typeof (item as ExternalInstitution).id === "string" && typeof (item as ExternalInstitution).name === "string"))
    .map((item) => ({
      ...item,
      maskedAccount: item.type === "card" ? "Demo card" : "Demo account",
      routingNumber: undefined,
      accountNumber: undefined,
    }));
}

function normalizeDemoPayees(raw: unknown): Payee[] {
  const payees = Array.isArray(raw) ? raw : DEFAULT_PAYEES;
  return payees
    .filter((item): item is Payee => Boolean(item && typeof item === "object" && typeof (item as Payee).id === "string" && typeof (item as Payee).name === "string"))
    .map((item) => ({ ...item, accountNumber: "DEMO", mailingAddress: undefined }));
}

function normalizeDemoWireBeneficiaries(raw: unknown): WireBeneficiary[] {
  const beneficiaries = Array.isArray(raw) ? raw : DEFAULT_WIRE_BENEFICIARIES;
  return beneficiaries
    .filter((item): item is WireBeneficiary => Boolean(item && typeof item === "object" && typeof (item as WireBeneficiary).id === "string" && typeof (item as WireBeneficiary).name === "string"))
    .map((item) => ({
      ...item,
      routingNumber: item.domestic ? "000000000" : "",
      accountNumber: "DEMO",
      beneficiaryAddress: "Demo address",
      swiftCode: item.domestic ? undefined : "DEMOUS00",
      iban: undefined,
    }));
}

type Attachment = { name: string; url: string };
type View = "home" | "accounts" | "transactions" | "details" | "passcode";
type Sheet =
  | ActionKind
  | "zelle"
  | "menu"
  | "options"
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

function AccountCarousel({
  accounts,
  balance,
  hidden,
  onOpen,
  onAddAccount,
  onChange,
}: {
  accounts: Account[];
  balance: (id: string) => number;
  hidden: boolean;
  onOpen: (account: Account) => void;
  onAddAccount: () => void;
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
            (track.current.children[0] as HTMLElement).offsetWidth + 8;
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
        {accounts.map((account) => (
          <AccountSummary
            key={account.id}
            account={account}
            balance={balance(account.id)}
            hideBalance={hidden}
            onOpen={() => onOpen(account)}
          />
        ))}
        <button type="button" className="bank-account-card bank-add-account-card" aria-label="Add a linked account" onClick={onAddAccount}>
          <Plus size={18} />
          <span>Add an account</span>
        </button>
      </div>
      <div className="bank-carousel-controls">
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
      </div>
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

export function DashboardPage({ type }: { type: DashboardType }) {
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
  const accountIds = ACCOUNT_GROUPS[type];
  const requestedAccount = ACCOUNT_BY_ID[params.get("account") || ""];
  const account =
    requestedAccount && accountIds.includes(requestedAccount.id)
      ? requestedAccount
      : ACCOUNT_BY_ID[accountIds[0]];
  const [ledger, setLedger] = useLocalStore(
    "bravera-mobile-ledger",
    EMPTY_LEDGER,
  );
  const [depositClock, setDepositClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setDepositClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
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
  const [customerCardProfiles, setCustomerCardProfiles] = useState<Record<string, EditableCardProfile>>({});
  const customerCards = useMemo(() => CARDS.map((card) => ({ ...card, ...(customerCardProfiles[card.id] || {}) })), [customerCardProfiles]);
  const [appSettings, setAppSettings] = useLocalStore<AppSettings>(
    "bravera-mobile-settings",
    DEFAULT_APP_SETTINGS,
    normalizeAppSettings,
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
  const [institutions, setInstitutions] = useLocalStore<ExternalInstitution[]>("bravera-mobile-linked", DEFAULT_INSTITUTIONS, normalizeLinkedInstitutions);
  const [odConsent, setOdConsent] = useLocalStore<OverdraftConsent>("bravera-mobile-odp", { optedIn: false });
  const [idTheftTier, setIdTheftTier] = useLocalStore<string | null>("bravera-mobile-idtheft", "t2");
  const [payees, setPayees] = useLocalStore<Payee[]>("bravera-mobile-payees", normalizeDemoPayees(DEFAULT_PAYEES), normalizeDemoPayees);
  const [billPayments, setBillPayments] = useLocalStore<ScheduledPayment[]>("bravera-mobile-billpay", []);
  const [wireBeneficiaries, setWireBeneficiaries] = useLocalStore<WireBeneficiary[]>("bravera-mobile-wire-benes", normalizeDemoWireBeneficiaries(DEFAULT_WIRE_BENEFICIARIES), normalizeDemoWireBeneficiaries);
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
    if (!authSession.signedIn || !authSession.pinVerified || !authSession.user?.userId) {
      setCustomerCardProfiles({});
      return;
    }
    let active = true;
    void apiGetCardProfiles().then((profiles) => { if (active) setCustomerCardProfiles(profiles); }).catch(() => {
      if (active) setCustomerCardProfiles({});
    });
    return () => { active = false; };
  }, [authSession.signedIn, authSession.pinVerified, authSession.user?.userId]);
  const [sessionLocked, setSessionLocked] = useState(
    () => Boolean(authSession.signedIn) && !authSession.pinVerified,
  );
  useEffect(() => {
    if (authSession.signedIn && !apiHasAccessToken()) {
      setAuthSession(EMPTY_SESSION);
      navigate("/login", { replace: true });
    }
  }, []);
  // Demo enrollment/contact handles stay in memory only; only anonymized demo entries reach the server ledger.
  const [zelleEnrollment, setZelleEnrollment] = useState<ZelleEnrollment>(DEFAULT_ZELLE_ENROLLMENT);
  const [zelleRequests, setZelleRequests] = useState<ZelleRequest[]>([]);
  const [firstName, setFirstName] = useLocalStore(
    "bravera-mobile-name",
    "Michael",
  );
  const [hideBalances, setHideBalances] = useLocalStore(
    "bravera-mobile-hidden",
    false,
  );
  const [attachments, setAttachments] = useState<Record<string, Attachment>>(
    {},
  );
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const [activeAccount, setActiveAccount] = useState(accountIds[0]);
  const [prefersDark, setPrefersDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [nameDraft, setNameDraft] = useState(firstName);
  const [showFullAcct, setShowFullAcct] = useState(false);
  const [statementAcctId, setStatementAcctId] = useState(accountIds[0]);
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
    () => [...ledger.transactions, ...SAMPLE_TRANSACTIONS],
    [ledger.transactions],
  );
  const selectedTransaction = transactions.find(
    (item) => item.id === params.get("transaction"),
  );
  const balance = (id: string) =>
    Math.max(
      0,
      Math.round(
        (ACCOUNT_BY_ID[id].balance + (ledger.adjustments[id] || 0)) * 100,
      ) / 100,
    );

  const todayIso = new Date().toISOString().slice(0, 10);
  const depositedInWindow = useMemo(() => {
    const windowStart = depositClock - 24 * 60 * 60 * 1000;
    return ledger.transactions
      .filter((transaction) => transaction.method?.startsWith("Mobile Check Deposit") && transaction.status !== "Cancelled")
      .filter((transaction) => {
        if (!transaction.createdAt) {
          const firstIncludedDate = new Date(windowStart).toISOString().slice(0, 10);
          const today = new Date(depositClock).toISOString().slice(0, 10);
          return transaction.date >= firstIncludedDate && transaction.date <= today;
        }
        const timestamp = Date.parse(transaction.createdAt);
        return Number.isFinite(timestamp) && timestamp >= windowStart && timestamp <= depositClock;
      })
      .reduce((sum, transaction) => sum + Math.max(0, transaction.amount), 0);
  }, [ledger.transactions, depositClock]);

  useEffect(() => {
    document.title = `${ACCOUNT_LABELS[type]} | Bravera Mobile Banking`;
    setActiveAccount(ACCOUNT_GROUPS[type][0]);
    setStatementAcctId(ACCOUNT_GROUPS[type][0]);
  }, [type]);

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

  // Real double-entry accounting:
  // - deposit -> deposit: -source, +destination
  // - deposit -> credit/loan (Pay or Transfer): -source, -destination (reduces liability balance!), posts on BOTH accounts
  // - credit -> deposit (Draw from LOC/HELOC): +source (increases credit balance!), +destination (adds cash), posts on BOTH accounts
  // - deposit -> external payee: -source
  // - deposit mobile check: +source
  const recordOperation = async (operation: BankingOperation) => {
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
    const createdAt = new Date().toISOString();
    const now = createdAt.slice(0, 10);
    const id = `txn-${crypto.randomUUID()}`;
    const src = ACCOUNT_BY_ID[sourceId];
    const dest = destinationId ? ACCOUNT_BY_ID[destinationId] : undefined;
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
          createdAt,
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
          method: kind === "transfer" ? "Internal Transfer" : "Simulated Bill Pay",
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
    try {
      const remote = await apiPostOperation(operation);
      if (remote) setLedger(remote);
    } catch (operationError) {
      const persisted = await apiGetLedger();
      setLedger(persisted || ledger);
      setScheduled((current) => current.filter((item) => item.reference !== reference));
      setRecentTxIds((current) => current.filter((transactionId) => transactionId !== id && transactionId !== `${id}-credit`));
      setTxGen((current) => current + 1);
      throw operationError;
    }
  };

  const recordZelleSend = (payload: ZelleSendPayload) => recordOperation({
    kind: "pay",
    sourceId: payload.sourceId,
    amount: payload.amount,
    payee: "Demo recipient",
    reference: payload.reference,
    rail: "zelle",
    pending: !payload.enrolled,
    zelleRecipient: "demo@example.invalid",
  });

  const cancelPendingZelle = async (txId: string) => {
    const target = ledger.transactions.find((t) => t.id === txId);
    if (!target || target.status !== "Pending" || !target.cancellableZelle) return;
    try {
      const updated = await apiCancelPendingZelle(txId);
      setLedger(updated);
      setToast(`Cancelled pending Zelle® payment (${money(Math.abs(target.amount))} refunded).`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not cancel this demo payment.");
    }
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

  const markZelleRequestPaid = async (reqId: string) => {
    const req = zelleRequests.find((r) => r.id === reqId);
    if (!req || req.status !== "Requested") return;
    try {
      await recordOperation({
        kind: "deposit",
        sourceId: req.accountId,
        amount: req.amount,
        payee: "Demo sender",
        zelleRecipient: "demo-sender@example.invalid",
        rail: "zelle",
        reference: `zelle-request-${req.id}`,
      });
      setZelleRequests((prev) => prev.map((item) => item.id === reqId ? { ...item, status: "Paid" } : item));
      setToast(`Received ${money(req.amount)} via simulated Zelle®.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Could not record this demo payment.");
    }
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
      for (const card of CARDS) {
        const st = cardPrefs[card.id];
        if (!st) continue;
        if (st.reportedLost)
          push(`sec-lost-${card.id}`, "security", `${card.label} reported lost`,
            `Card ••${card.last4} was reported lost or stolen and locked. Order a replacement from Card Management.`, todayIso);
        else if (!st.on)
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
          `${money(t.amount)} credited to ${ACCOUNT_BY_ID[t.accountId]?.name ?? "your account"} — ${t.name}.`, t.date);
      if (appSettings.largePurchaseAlert && t.amount <= -appSettings.largePurchaseThreshold)
        push(`buy-${t.id}`, "purchase", "Large purchase alert",
          `${money(Math.abs(t.amount))} at ${t.name} exceeded your ${money(appSettings.largePurchaseThreshold)} threshold.`, t.date);
      if (appSettings.txAlerts && t.category === "Zelle®" && t.amount > 0)
        push(`zelle-${t.id}`, "transfer", "Zelle® payment received",
          `${money(t.amount)} from ${t.name.replace(/^ZELLE FROM /i, "")} was deposited to your account.`, t.date);
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [appSettings, cardPrefs, transactions, dismissedNotifs, clearedAt, todayIso]);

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
      cur.map((s) => (s.id === item.id ? { ...s, startDate: nextOccurrence(s.frequency, s.startDate) } : s)),
    );
    setToast(`${money(item.amount)} ${item.kind} completed. Next: ${nextOccurrence(item.frequency, item.startDate)}.`);
  };
  const cancelScheduled = (id: string) => {
    setScheduled((cur) => cur.filter((s) => s.id !== id));
    setToast("Recurring series cancelled.");
  };

  const verifyPin = async (pin: string) => {
    try {
      await apiVerifyPin(pin);
      setAuthSession((cur) => ({ ...cur, pinVerified: true }));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.toLowerCase().includes("incorrect")) return false;
      if (message.toLowerCase().includes("sign in first")) {
        setAuthSession(EMPTY_SESSION);
        navigate("/login", { replace: true });
        throw new Error("Your previous sign-in session expired. Sign in once more to continue.");
      }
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
  const overview = recentAccountTransactions(transactions, activeAccount, 6);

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
      account={ACCOUNT_BY_ID[item.accountId]}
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
  const statementAccount = ACCOUNT_BY_ID[statementAcctId] || account;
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
      const current = prev[cardId] || DEFAULT_CARD_SETTINGS[cardId];
      return { ...prev, [cardId]: { ...current, on: !current.on } };
    });
  };
  const updateCard = (cardId: string, patch: Partial<CardSettings>) => {
    setCardPrefs((prev) => {
      const current = prev[cardId] || DEFAULT_CARD_SETTINGS[cardId];
      return { ...prev, [cardId]: { ...current, ...patch } };
    });
  };

  /* ---- Rewards: 1.5 pts per $1 on credit card purchases (Signature) ---- */
  const creditCardAccounts = ACCOUNTS.filter((a) => a.kind === "credit");
  const cardSpendByCard = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of creditCardAccounts) map.set(a.id, 0);
    for (const t of SAMPLE_TRANSACTIONS) {
      if (t.amount < 0 && creditCardAccounts.some((a) => a.id === t.accountId))
        map.set(t.accountId, (map.get(t.accountId) ?? 0) + Math.abs(t.amount));
    }
    return map;
  }, []);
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

  const activeAccountObj = ACCOUNT_BY_ID[activeAccount] || account;
  const focusedOverviewAccount = ACCOUNT_BY_ID[activeAccount] || account;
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
      account={ACCOUNT_BY_ID[tx.accountId]}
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
          accountIds={accountIds}
          activeAccount={activeAccount}
          onSelectActiveAccount={setActiveAccount}
          account={account}
          firstName={firstName}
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
                        className="bank-icon-button"
                        aria-label="Open account menu"
                        onClick={() => setSheet("menu")}
                      >
                        <Menu size={23} strokeWidth={2.2} />
                      </button>
                      <span className="bank-demo-pill" aria-label="Demo mode. No real payments are connected." title="No real payments are connected">Demo mode</span>
                      {sessionLocked && <span className="bank-card-alert-pill">Session locked</span>}
                      {activeCardFrozen && <span className="bank-card-alert-pill">Card locked</span>}
                    </div>
                    <div className="bank-topbar-cluster bank-topbar-tools">
                      <button
                        type="button"
                        className="bank-icon-button bank-bell"
                        aria-label={`Alerts${notifications.length ? `, ${notifications.length} unread` : ""}`}
                        onClick={() => setSheet("notifications")}
                      >
                        <BellRing size={19} strokeWidth={1.9} />
                        {notifications.length > 0 && (
                          <span className="bank-bell-badge">{notifications.length}</span>
                        )}
                      </button>
                      <button
                        className="bank-profile-button"
                        onClick={() => {
                          setNameDraft(firstName);
                          setSheet("profile");
                        }}
                        aria-label="Open profile"
                      >
                        <img src={MOBILE_ASSETS.avatar} alt="Sample profile" />
                      </button>
                    </div>
                  </div>
                  <div className="bank-greeting">
                    <h1>Hi, {firstName}</h1>
                  </div>
                  <SectionHeading
                    title="Accounts"
                    extra={
                      <>
                        <button type="button" className="bank-view-all-inline" onClick={() => go("accounts")}>
                          View all
                        </button>
                        <button type="button" className="bank-icon-button" aria-label="Account options" onClick={() => setSheet("options")}>
                          <MoreHorizontal size={20} />
                        </button>
                      </>
                    }
                  />
                  <AccountCarousel
                    key={type}
                    accounts={accountIds.map((id) => ACCOUNT_BY_ID[id])}
                    balance={balance}
                    hidden={hideBalances}
                    onOpen={openAccount}
                    onAddAccount={() => setSheet("linked")}
                    onChange={setActiveAccount}
                  />
                  <div className="bank-quick-actions">
                    {(
                      [
                        ["transfer", "Transfer", Repeat2],
                        ["deposit", "Deposit", Download],
                        ["pay", "Pay", ReceiptDollar],
                        ["message", "Message", MessageSquarePlus],
                      ] as const
                    ).map(([action, title, Icon]) => (
                      <button key={action} onClick={() => setSheet(action)}>
                        <Icon size={24} strokeWidth={1.7} />
                        <span>{title}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="bank-overview-content">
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
                            className={`bank-icon-button ${txLoading ? "is-spinning" : ""}`}
                            aria-label="Refresh transactions"
                            onClick={() => triggerTxLoad(520)}
                          >
                            <RefreshCw size={18} strokeWidth={2} />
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
                        {overview.length ? overview.map((item, i) => row(item, true, i)) : (
                          <p className="bank-form-intro" role="status">No recent activity for {ACCOUNT_BY_ID[activeAccount]?.name ?? "this account"}.</p>
                        )}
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
                    All your sample accounts, in one place.
                  </p>
                  {DASHBOARD_TYPES.map((group) => (
                    <section key={group}>
                      <h2>{ACCOUNT_LABELS[group]}</h2>
                      {ACCOUNTS.filter((item) => item.type === group).map(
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
            initialAccount={
              view === "transactions" ? account.id : activeAccount
            }
            balance={balance}
            depositedInWindow={depositedInWindow}
            onRecord={recordOperation}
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
            <div className="bank-menu-profile">
              <img src={MOBILE_ASSETS.menuLogo} alt="Bravera Bank" />
              <div>
                <img src={MOBILE_ASSETS.avatar} alt="" />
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
            <p className="bank-menu-label">ACCOUNT TYPES</p>
            <nav aria-label="Account type dashboards">
              {DASHBOARD_TYPES.map((group) => {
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
            <p className="bank-menu-label">TOOLS</p>
            <div className="bank-menu-tools">
              <button onClick={() => setSheet("zelle")}>
                <Send size={18} />
                Send money with Zelle&reg;
              </button>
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
              <Link to="/admin">
                <ShieldAlert size={18} />
                Staff console
              </Link>
              <Link to="/">
                <ArrowUpRight size={18} />
                Back to website
              </Link>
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
              <button onClick={() => setSheet("zelle")}>
                <Send size={21} />
                Send money with Zelle&reg;
                <ChevronRight size={18} />
              </button>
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
                <dd>{firstName} (sample profile)</dd>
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
            <BankNotice>Balances reflect your current available funds.</BankNotice>
          </NativeSheet>
        )}

        {sheet === "cards" && (
          <NativeSheet title="Card Management" onClose={closeSheet} wide>
            <CardManagement
              prefs={cardPrefs}
              cards={customerCards}
              initialCardId={activeCardId || undefined}
              onChange={updateCard}
              notify={setToast}
            />
          </NativeSheet>
        )}

        {sheet === "settings" && (
          <NativeSheet title="Settings" onClose={closeSheet} wide>
            <SettingsPanel
              settings={appSettings}
              onChange={(patch) => {
                if (patch.theme) {
                  try { window.localStorage.setItem(APP_THEME_MIGRATION_KEY, "1"); } catch { /* In-memory preference still applies. */ }
                }
                setAppSettings((cur) => ({ ...cur, ...patch }));
              }}
              firstName={firstName}
              onRename={setFirstName}
              hideBalances={hideBalances}
              onToggleHideBalances={() => setHideBalances((v) => !v)}
              onPasscode={() => {
                closeSheet();
                lockNow();
              }}
              notify={setToast}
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
              holder={`${firstName} Anderson`}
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
              onAdd={(linkedAccount) => {
                const { routingNumber: _routingNumber, accountNumber: _accountNumber, ...safeAccount } = linkedAccount;
                setInstitutions((current) => [
                  {
                    ...safeAccount,
                    maskedAccount: linkedAccount.type === "card" ? "Demo card" : "Demo account",
                    id: `ext-${crypto.randomUUID()}`,
                    asOf: todayIso,
                    logoColor: "#4a5d7a",
                  },
                  ...current,
                ]);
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
              sourceAccounts={ACCOUNTS.filter((a) => a.kind === "deposit")}
              balance={balance}
              initialTab={params.get("tab") === "payees" ? "payees" : undefined}
              onAddPayee={(p) => setPayees((cur) => normalizeDemoPayees([{ ...p, accountNumber: "DEMO", mailingAddress: undefined, id: `py-${crypto.randomUUID()}`, createdAt: todayIso }, ...cur]))}
              onUpdatePayee={(id, patch) => setPayees((cur) => normalizeDemoPayees(cur.map((p) => (p.id === id ? { ...p, ...patch } : p))))}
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
                if (!payee) throw new Error("The selected payee could not be found.");
                const reference = payment.confirmation || `billpay-${payment.id}`;
                await recordOperation({
                  kind: "pay",
                  sourceId: payment.sourceAccountId,
                  amount: payment.amount,
                  payee: payee.name,
                  memo: payment.memo,
                  reference,
                  rail: "billpay",
                });
                const confirmation = `DEMO-${reference.slice(-16)}`;
                setBillPayments((current) => current.map((item) => item.id === id
                  ? { ...item, status: "Paid", paidAt: todayIso, confirmation }
                  : item));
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
              holder={`${firstName} Anderson`}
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
              onAddBeneficiary={(b) => setWireBeneficiaries((cur) => normalizeDemoWireBeneficiaries([{ ...b, id: `wb-${crypto.randomUUID()}`, createdAt: todayIso }, ...cur]))}
              onDeleteBeneficiary={(id) => setWireBeneficiaries((cur) => cur.filter((b) => b.id !== id))}
              onSubmitWire={async (wire) => {
                const bene = wireBeneficiaries.find((item) => item.id === wire.beneficiaryId);
                if (!bene) throw new Error("The selected beneficiary could not be found.");
                const fee = bene.domestic ? DOMESTIC_WIRE_FEE : INTERNATIONAL_WIRE_FEE;
                const needsCallback = wire.amount >= WIRE_CALLBACK_THRESHOLD;
                const id = `wire-${crypto.randomUUID()}`;
                const base = {
                  ...wire,
                  id,
                  date: todayIso,
                  fee,
                  callback: {
                    required: needsCallback,
                    calledNumber: "Not called — demo",
                    verifiedBy: needsCallback ? "Pending" : "Not required",
                    matched: !needsCallback,
                    verifiedAt: needsCallback ? undefined : todayIso,
                  },
                };
                if (!needsCallback) {
                  await recordOperation({
                    kind: "pay",
                    sourceId: wire.sourceAccountId,
                    amount: Math.round((wire.amount + fee) * 100) / 100,
                    payee: `WIRE OUT — ${bene.name.toUpperCase()}`,
                    memo: wire.memo,
                    reference: id,
                    rail: "wire",
                  });
                }
                setWires((current) => [{
                  ...base,
                  status: needsCallback ? "pending_callback" : "sent",
                  confirmation: needsCallback ? undefined : `DEMO-${id.slice(-12)}`,
                }, ...current]);
              }}
              onVerifyCallback={async (id, matched) => {
                const wire = wires.find((item) => item.id === id);
                if (!wire || wire.status !== "pending_callback") throw new Error("This wire is no longer awaiting callback review.");
                const bene = wireBeneficiaries.find((item) => item.id === wire.beneficiaryId);
                if (matched) {
                  if (!bene) throw new Error("The beneficiary record could not be found.");
                  await recordOperation({
                    kind: "pay",
                    sourceId: wire.sourceAccountId,
                    amount: Math.round((wire.amount + wire.fee) * 100) / 100,
                    payee: `WIRE OUT — ${bene.name.toUpperCase()}`,
                    memo: wire.memo,
                    reference: id,
                    rail: "wire",
                  });
                }
                setWires((current) => current.map((item) => item.id === id ? {
                  ...item,
                  status: matched ? "sent" : "rejected",
                  callback: { ...item.callback, matched, verifiedAt: todayIso, verifiedBy: "Demo reviewer" },
                  confirmation: matched ? `DEMO-${id.slice(-12)}` : undefined,
                } : item));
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
              <img
                className="bank-profile-large"
                src={MOBILE_ASSETS.avatar}
                alt="Sample profile"
              />
              <p className="bank-form-intro">
                This profile is fictional. Try a different display name for your
                preview.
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
