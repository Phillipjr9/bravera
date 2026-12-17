import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  Loader2,
  MessageSquarePlus,
  ReceiptText,
  Send,
  Upload,
  X,
} from "lucide-react";
import {
  ACCOUNTS,
  DAILY_MOBILE_DEPOSIT_LIMIT,
  EXTERNAL_PAYEES,
  money,
  type Account,
} from "../../data/mobileBanking";
import { useLocalStore } from "../../utils/useLocalStore";
import { BankNotice, NativeSheet } from "./NativeUi";

export type ActionKind = "transfer" | "deposit" | "pay" | "message";
export type BankingOperation = {
  kind: Exclude<ActionKind, "message">;
  sourceId: string;
  destinationId?: string;
  amount: number;
  payee?: string;
  memo?: string;
  frequency?: "One-time" | "Weekly" | "Monthly";
  reference: string;
};

const ACTION_TITLES: Record<ActionKind, string> = {
  transfer: "Transfer",
  deposit: "Deposit",
  pay: "Pay",
  message: "Message",
};
const ACTION_ICONS = {
  transfer: ArrowLeftRight,
  deposit: ArrowDownToLine,
  pay: ReceiptText,
  message: MessageSquarePlus,
};
type Message = { id: string; text: string; from: "you" | "support" };

function localDateIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function SupportMessages() {
  const [messages, setMessages] = useLocalStore<Message[]>(
    "bravera-mobile-messages",
    [
      {
        id: "welcome",
        text: "Welcome to Bravera support. How can we help you today?",
        from: "support",
      },
    ],
  );
  const [message, setMessage] = useState("");

  const pushMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const id = crypto.randomUUID();
    setMessages((items) => [
      ...items,
      { id, text: trimmed, from: "you" },
      {
        id: `${id}-reply`,
        text: "Message received. For account support, call 1-877-483-6811 or use secure.bravera.bank.",
        from: "support",
      },
    ]);
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!message.trim()) return;
    pushMessage(message);
    setMessage("");
  };

  return (
    <>
      <p className="bank-form-intro">
        Secure message. Please do not share account numbers, passwords, or
        personal information.
      </p>
      <div className="bank-chip-row" aria-label="Sample topics">
        {["Travel notice", "Dispute a charge", "Order checks"].map((topic) => (
          <button
            key={topic}
            type="button"
            className="bank-chip"
            onClick={() => pushMessage(topic)}
          >
            {topic}
          </button>
        ))}
      </div>
      <div className="bank-message-thread" aria-live="polite">
        {messages.slice(-6).map((item) => (
          <div
            className={`bank-message bank-message-${item.from}`}
            key={item.id}
          >
            <small>{item.from === "you" ? "You" : "Bravera support"}</small>
            <p>{item.text}</p>
          </div>
        ))}
      </div>
      <form className="bank-message-compose" onSubmit={send}>
        <label htmlFor="bank-message" className="sr-only">
          Write a message
        </label>
        <textarea
          id="bank-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Write a message..."
          rows={2}
          maxLength={1000}
          required
        />
        <button
          className="bank-send-button"
          type="submit"
          aria-label="Send message"
          disabled={!message.trim()}
        >
          <Send size={20} />
        </button>
      </form>
      <BankNotice>
        Messages are sent to Bravera support.
      </BankNotice>
    </>
  );
}

export function ActionSheet({
  kind,
  initialAccount,
  accounts = ACCOUNTS,
  balance,
  depositedToday = 0,
  onRecord,
  onOpenZelle,
  onClose,
}: {
  kind: ActionKind;
  initialAccount: string;
  accounts?: Account[];
  balance: (id: string) => number;
  depositedToday?: number;
  onRecord: (operation: BankingOperation) => void | Promise<void>;
  onOpenZelle?: () => void;
  onClose: () => void;
}) {
  const accountMap = useMemo(() => Object.fromEntries(accounts.map((account) => [account.id, account])), [accounts]);
  const depositAccounts = useMemo(
    () => accounts.filter((account) => account.kind === "deposit"),
    [accounts],
  );
  const creditLines = useMemo(
    () => accounts.filter((account) => account.kind === "credit" && account.creditLimit && account.creditLimit >= 50000),
    [accounts],
  );
  const internalPayableAccounts = useMemo(
    () => accounts.filter((account) => account.kind === "credit" || account.kind === "loan"),
    [accounts],
  );

  const focusedAccount = accountMap[initialAccount];
  const initialDepositSource =
    focusedAccount?.kind === "deposit" ? initialAccount : (depositAccounts[0]?.id || "");

  // For Pay: if focused account is a loan/card, pre-select it as the destination!
  const focusedIsPayable =
    focusedAccount?.kind === "loan" || focusedAccount?.kind === "credit";

  // For Transfer: allow drawing from HELOC/Business LOC if focused, else deposit-to-deposit or deposit-to-liability
  const transferSources = useMemo(
    () => [...depositAccounts, ...creditLines],
    [depositAccounts, creditLines],
  );
  const initialTransferSource =
    transferSources.some((item) => item.id === initialAccount)
      ? initialAccount
      : (depositAccounts[0]?.id ?? transferSources[0]?.id ?? "");

  const [source, setSource] = useState(
    kind === "transfer" ? initialTransferSource : initialDepositSource,
  );
  const [destination, setDestination] = useState(() => {
    if (kind === "transfer") {
      return (
        depositAccounts.find((item) => item.id !== initialTransferSource)?.id ??
        depositAccounts[0]?.id ??
        ""
      );
    }
    return depositAccounts.find((item) => item.id !== initialDepositSource)?.id ?? "";
  });

  const [payTarget, setPayTarget] = useState<string>(() => {
    if (focusedIsPayable) return `acct:${focusedAccount.id}`;
    return `ext:${EXTERNAL_PAYEES[0].name}`;
  });
  const [customPayee, setCustomPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const frequency = "One-time" as const;
  const [transferDate, setTransferDate] = useState("");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recorded, setRecorded] = useState<BankingOperation | null>(null);
  const submitTimer = useRef<number | undefined>(undefined);
  const requestReference = useRef<string | null>(null);
  const requestFingerprint = useRef<string | null>(null);
  const Icon = ACTION_ICONS[kind];
  const today = localDateIso();
  const transferDateLabel = transferDate
    ? transferDate === today
      ? "Today"
      : new Date(`${transferDate}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "Soonest available";

  useEffect(() => () => window.clearTimeout(submitTimer.current), []);

  const sourceAcc = accountMap[source];
  const destAcc = accountMap[destination];

  const sourceAvailable = useMemo(() => {
    if (!sourceAcc) return 0;
    if (sourceAcc.kind === "credit" && sourceAcc.creditLimit) {
      return Math.max(0, sourceAcc.creditLimit - balance(sourceAcc.id));
    }
    return balance(sourceAcc.id);
  }, [sourceAcc, balance]);

  const transferDestinations = useMemo(() => {
    if (sourceAcc?.kind === "credit") {
      return depositAccounts;
    }
    return [...depositAccounts, ...internalPayableAccounts].filter(
      (account) => account.id !== source,
    );
  }, [sourceAcc, depositAccounts, internalPayableAccounts, source]);

  const payTargetAccount = payTarget.startsWith("acct:")
    ? accountMap[payTarget.slice(5)]
    : undefined;

  const remainingDepositLimit = Math.max(
    0,
    Math.round((DAILY_MOBILE_DEPOSIT_LIMIT - depositedToday) * 100) / 100,
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount greater than $0.00.");
      return;
    }

    if (kind === "deposit") {
      if (value > remainingDepositLimit) {
        setError(
          `Exceeds your ${money(remainingDepositLimit)} remaining daily mobile deposit limit.`,
        );
        return;
      }
      if (!front || !back) {
        setError(
          "Add both sides of a sample check, or use the sample check button.",
        );
        return;
      }
    } else {
      if (value > sourceAvailable) {
        setError(
          sourceAcc.kind === "credit"
            ? "The amount exceeds this line's available credit."
            : "The amount exceeds this account's available balance.",
        );
        return;
      }
    }

    if (kind === "transfer") {
      if (transferDate && transferDate > today) {
        setError("Future-dated transfers are not available here. Choose the soonest available date.");
        return;
      }
      if (source === destination) {
        setError("Choose two different accounts.");
        return;
      }
      if (
        (destAcc?.kind === "credit" || destAcc?.kind === "loan") &&
        value > balance(destAcc.id)
      ) {
        setError(
          `Payment cannot exceed the current ${destAcc.name} balance of ${money(balance(destAcc.id))}.`,
        );
        return;
      }
    }

    let resolvedDestinationId: string | undefined =
      kind === "transfer" ? destination : undefined;
    let resolvedPayee: string | undefined;

    if (kind === "pay") {
      if (payTargetAccount) {
        const targetBal = balance(payTargetAccount.id);
        if (targetBal <= 0) {
          setError(`${payTargetAccount.name} currently has a $0.00 balance.`);
          return;
        }
        if (value > targetBal) {
          setError(
            `Payment cannot exceed the current ${payTargetAccount.name} balance of ${money(targetBal)}.`,
          );
          return;
        }
        resolvedDestinationId = payTargetAccount.id;
        resolvedPayee = `${payTargetAccount.name} x${payTargetAccount.number}`;
      } else if (payTarget === "ext:custom") {
        if (!customPayee.trim()) {
          setError("Enter a payee name.");
          return;
        }
        resolvedPayee = customPayee.trim().toUpperCase();
      } else {
        resolvedPayee = payTarget.slice(4);
      }
    }

    if (kind === "message") return;

    if (submitting) return;
    const operationFingerprint = JSON.stringify({
      kind, source, destination: resolvedDestinationId || "", cents: Math.round(value * 100),
      payee: resolvedPayee || "", memo: memo.trim(), frequency: kind === "transfer" ? frequency : "One-time",
    });
    if (requestFingerprint.current !== operationFingerprint) {
      requestFingerprint.current = operationFingerprint;
      requestReference.current = `BRV-${crypto.randomUUID()}`;
    }
    const reference = requestReference.current || `BRV-${crypto.randomUUID()}`;
    requestReference.current = reference;
    const op: BankingOperation = {
      kind,
      sourceId: source,
      destinationId: resolvedDestinationId,
      amount: value,
      payee: resolvedPayee,
      memo: memo.trim() || undefined,
      frequency: kind === "transfer" ? frequency : undefined,
      reference,
    };
    setError("");
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const record = async () => {
      try {
        await onRecord(op);
        requestReference.current = null;
        requestFingerprint.current = null;
        setRecorded(op);
      } catch (recordError) {
        setError(recordError instanceof Error ? recordError.message : "The operation could not be confirmed. Retry without changing its details.");
      } finally {
        setSubmitting(false);
      }
    };
    if (reduced) {
      setSubmitting(true);
      void record();
      return;
    }
    setSubmitting(true);
    submitTimer.current = window.setTimeout(() => void record(), 380);
  };

  const parsedAmount = Number(amount);
  const hasValidPreview = Number.isFinite(parsedAmount) && parsedAmount > 0;

  return (
    <NativeSheet
      title={ACTION_TITLES[kind]}
      onClose={onClose}
      fullScreen={kind === "transfer"}
      hideHandle={kind === "transfer"}
      className={kind === "transfer" ? "bank-transfer-native-sheet" : ""}
      headerLeft={kind === "transfer" ? (
        <button type="button" className="bank-circle-button bank-transfer-close" aria-label="Close transfer" onClick={onClose}>
          <X size={22} />
        </button>
      ) : undefined}
      headerRight={kind === "transfer" ? (recorded ? (
        <span className="bank-transfer-header-spacer" />
      ) : (
        <button
          type="submit"
          form="bank-action-form"
          className="bank-transfer-submit"
          aria-label="Submit transfer"
          disabled={!hasValidPreview || submitting}
        >
          {submitting ? <Loader2 size={22} className="bank-spin" /> : <ArrowUp size={24} />}
        </button>
      )) : undefined}
    >
      {kind === "message" ? (
        <SupportMessages />
      ) : recorded ? (
        <div className="bank-action-success" role="status">
          <CheckCircle2 size={46} strokeWidth={1.5} />
          <h3>
            {recorded.kind === "transfer"
              ? "Transfer complete"
              : recorded.kind === "deposit"
                ? "Demo deposit recorded"
                : "Payment complete"}
          </h3>
          <p className="bank-success-amount">{money(recorded.amount)}</p>
          <p>
            {recorded.kind === "deposit"
              ? `Demo only: the displayed sample balance was updated for ${accountMap[recorded.sourceId].name}. No check image was uploaded and no real funds were moved.`
              : recorded.kind === "transfer" && recorded.destinationId
                ? `From ${accountMap[recorded.sourceId].name} to ${accountMap[recorded.destinationId].name}.`
                : `From ${accountMap[recorded.sourceId].name} to ${recorded.payee}.`}
          </p>
          <p className="bank-ref-code">
            Confirmation #{recorded.reference}
            {recorded.frequency === "Monthly" ? " • Monthly recurring" : ""}
          </p>
          <BankNotice>
            Your balance has been updated.
          </BankNotice>
          <button className="bank-primary-button" onClick={onClose}>
            Done
          </button>
        </div>
      ) : kind === "transfer" ? (
        <form id="bank-action-form" className="bank-transfer-form" onSubmit={submit}>
          <section className="bank-transfer-route-card" aria-label="Transfer accounts and amount">
            <div className="bank-transfer-account-row">
              <label htmlFor="bank-source">From</label>
              <div className="bank-transfer-account-value">
                <select
                  id="bank-source"
                  value={source}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSource(next);
                    if (accountMap[next]?.kind === "credit") {
                      setDestination(depositAccounts[0]?.id ?? "");
                    } else if (next === destination) {
                      setDestination(depositAccounts.find((item) => item.id !== next)?.id ?? "");
                    }
                    setError("");
                  }}
                >
                  {transferSources.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
                <small>{money(sourceAvailable)}</small>
              </div>
              <ChevronRight size={18} aria-hidden="true" />
            </div>
            <div className="bank-transfer-swap-row">
              <span />
              <button
                type="button"
                aria-label="Swap transfer accounts"
                onClick={() => {
                  if (!destination || !transferSources.some((item) => item.id === destination)) return;
                  setSource(destination);
                  setDestination(source);
                  setError("");
                }}
              >
                <ArrowLeftRight size={22} />
              </button>
              <span />
            </div>
            <div className="bank-transfer-account-row">
              <label htmlFor="bank-destination">To</label>
              <div className="bank-transfer-account-value">
                <select
                  id="bank-destination"
                  value={destination}
                  onChange={(event) => { setDestination(event.target.value); setError(""); }}
                >
                  {transferDestinations.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
                <small>{destAcc ? money(balance(destAcc.id)) : money(0)}</small>
              </div>
              <ChevronRight size={18} aria-hidden="true" />
            </div>
            <div className="bank-transfer-amount-row">
              <label htmlFor="bank-amount">Amount</label>
              <div className="bank-transfer-amount-field">
                <span>$</span>
                <input
                  id="bank-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max="10000000"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => { setAmount(event.target.value); setError(""); }}
                  required
                />
              </div>
            </div>
          </section>

          <section className="bank-transfer-options-card" aria-label="Transfer timing and memo">
            <div className="bank-transfer-option-row" aria-label="Transfer frequency">
              <span>Frequency</span>
              <span className="bank-transfer-option-value">Once</span>
            </div>
            <p className="bank-field-help">Recurring transfers are temporarily unavailable.</p>
            <label className="bank-transfer-option-row bank-transfer-date-row">
              <span>Date</span>
              <span className="bank-transfer-option-value">{transferDateLabel} <ChevronRight size={17} /></span>
              <input
                id="bank-transfer-date"
                type="date"
                aria-label="Date"
                min={today}
                value={transferDate}
                onChange={(event) => { setTransferDate(event.target.value); setError(""); }}
              />
            </label>
            <label className="bank-transfer-memo-row" htmlFor="bank-memo">
              <span className="sr-only">Memo</span>
              <input
                id="bank-memo"
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
                maxLength={60}
                placeholder="Memo"
              />
            </label>
          </section>
          <p className="bank-transfer-footnote">For immediate, internal transfers only</p>
          {error && <p className="bank-form-error" role="alert">{error}</p>}
        </form>
      ) : (
        <form className="bank-action-form" onSubmit={submit}>
          <div className="bank-action-intro">
            <span>
              <Icon size={24} strokeWidth={1.6} />
            </span>
            <p>
              {kind === "deposit"
                ? "Endorse the back: For mobile deposit only at Bravera Bank."
                : "Pay a Bravera card, loan, mortgage, or utility bill."}
            </p>
          </div>

          <label htmlFor="bank-source">
            {kind === "deposit" ? "Deposit to" : "From"}
          </label>
          <select
            id="bank-source"
            value={source}
            onChange={(event) => {
              const next = event.target.value;
              setSource(next);
              setError("");
            }}
          >
            {depositAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} x{account.number}
              </option>
            ))}
          </select>
          <p className="bank-field-help">
            {money(sourceAvailable)}{" "}
            {sourceAcc?.kind === "credit" ? "available credit" : "available"}
            {hasValidPreview && kind !== "deposit" && sourceAcc?.kind === "deposit"
              ? ` • After: ${money(Math.max(0, sourceAvailable - parsedAmount))}`
              : ""}
            {hasValidPreview && kind === "deposit"
              ? ` • After: ${money(sourceAvailable + parsedAmount)}`
              : ""}
          </p>

          {kind === "pay" && (
            <>
              <label htmlFor="bank-payee">Payee</label>
              <select
                id="bank-payee"
                value={payTarget}
                onChange={(event) => {
                  setPayTarget(event.target.value);
                  setError("");
                }}
              >
                <optgroup label="Bravera Loans & Credit Cards">
                  {internalPayableAccounts.map((acct) => (
                    <option key={acct.id} value={`acct:${acct.id}`}>
                      {acct.name} x{acct.number} ({money(balance(acct.id))})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Bills & Utilities">
                  {EXTERNAL_PAYEES.map((p) => (
                    <option key={p.id} value={`ext:${p.name}`}>
                      {p.name}
                    </option>
                  ))}
                  <option value="ext:custom">+ Custom payee</option>
                </optgroup>
              </select>

              {payTarget === "ext:custom" && (
                <>
                  <label htmlFor="bank-custom-payee">Payee name</label>
                  <input
                    id="bank-custom-payee"
                    value={customPayee}
                    onChange={(event) => {
                      setCustomPayee(event.target.value);
                      setError("");
                    }}
                    maxLength={40}
                    placeholder="e.g. City Water Department"
                  />
                </>
              )}

              {payTargetAccount && (
                <div className="bank-chip-row" aria-label="Quick payment amounts">
                  {(payTargetAccount.minimumPayment ||
                    payTargetAccount.nextPayment) && (
                    <button
                      type="button"
                      className="bank-chip"
                      onClick={() => {
                        const due = Math.min(
                          balance(payTargetAccount.id),
                          payTargetAccount.minimumPayment ??
                            payTargetAccount.nextPayment ??
                            0,
                        );
                        setAmount(due.toFixed(2));
                        setError("");
                      }}
                    >
                      {payTargetAccount.kind === "credit" ? "Min due" : "Next due"}{" "}
                      {money(
                        Math.min(
                          balance(payTargetAccount.id),
                          payTargetAccount.minimumPayment ??
                            payTargetAccount.nextPayment ??
                            0,
                        ),
                      )}
                    </button>
                  )}
                  {payTargetAccount.statementBalance && (
                    <button
                      type="button"
                      className="bank-chip"
                      onClick={() => {
                        setAmount(
                          Math.min(
                            balance(payTargetAccount.id),
                            payTargetAccount.statementBalance!,
                          ).toFixed(2),
                        );
                        setError("");
                      }}
                    >
                      Statement {money(payTargetAccount.statementBalance)}
                    </button>
                  )}
                  <button
                    type="button"
                    className="bank-chip"
                    onClick={() => {
                      setAmount(balance(payTargetAccount.id).toFixed(2));
                      setError("");
                    }}
                  >
                    Full {money(balance(payTargetAccount.id))}
                  </button>
                </div>
              )}
            </>
          )}

          <label htmlFor="bank-amount">Amount</label>
          <div className="bank-amount-field">
            <span>$</span>
            <input
              id="bank-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              max="10000000"
              placeholder="0.00"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setError("");
              }}
              required
            />
          </div>
          {kind === "deposit" && (
            <p className="bank-field-help">
              Daily mobile deposit limit remaining: {money(remainingDepositLimit)} of{" "}
              {money(DAILY_MOBILE_DEPOSIT_LIMIT)}
            </p>
          )}

          {kind !== "deposit" && (
            <>
              <label htmlFor="bank-memo">Memo (optional)</label>
              <input
                id="bank-memo"
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
                maxLength={60}
                placeholder="e.g. December payment"
              />
            </>
          )}

          {kind === "deposit" && (
            <div className="bank-check-upload">
              <p>Demo check placeholders — images are not uploaded</p>
              <div>
                {[
                  ["front", front],
                  ["back", back],
                ].map(([side, name]) => (
                  <label key={side} className={name ? "has-file" : ""}>
                    <Upload size={20} />
                    <span>
                      {name
                        ? `${side === "front" ? "Front" : "Back"} ready`
                        : `Check ${side}`}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label={`Sample check ${side}`}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file && file.size > 3 * 1024 * 1024) {
                          setError("Choose a sample image smaller than 3 MB.");
                          return;
                        }
                        if (file)
                          (side === "front" ? setFront : setBack)(file.name);
                      }}
                    />
                  </label>
                ))}
              </div>
              <button
                className="bank-text-button"
                type="button"
                onClick={() => {
                  setFront("Sample front");
                  setBack("Sample back");
                  setError("");
                }}
              >
                Use a sample check instead
              </button>
            </div>
          )}

          {error && (
            <p className="bank-form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="bank-primary-button"
            type="submit"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <Loader2 size={17} className="bank-spin" />
                {kind === "deposit" ? "Verifying check…" : "Submitting payment…"}
              </>
            ) : kind === "deposit" ? (
              "Submit deposit"
            ) : (
              "Submit payment"
            )}
          </button>
          {kind === "pay" && onOpenZelle && (
            <button
              type="button"
              className="bank-secondary-button"
              onClick={onOpenZelle}
            >
              <Send size={15} /> Send money with Zelle&reg;
            </button>
          )}
          <BankNotice>
            Review the details, then submit.
          </BankNotice>
        </form>
      )}
    </NativeSheet>
  );
}
