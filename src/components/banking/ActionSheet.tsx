import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  ReceiptText,
  Send,
  Upload,
} from "lucide-react";
import {
  ACCOUNTS,
  ACCOUNT_BY_ID,
  DAILY_MOBILE_DEPOSIT_LIMIT,
  EXTERNAL_PAYEES,
  money,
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
  rail?: "billpay" | "zelle" | "wire";
  pending?: boolean;
  zelleRecipient?: string;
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

function SupportMessages() {
  const [messages, setMessages] = useLocalStore<Message[]>(
    "bravera-mobile-messages",
    [
      {
        id: "welcome",
        text: "Hi, Michael! How can we help you today?",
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
  balance,
  depositedInWindow = 0,
  onRecord,
  onClose,
}: {
  kind: ActionKind;
  initialAccount: string;
  balance: (id: string) => number;
  depositedInWindow?: number;
  onRecord: (operation: BankingOperation) => void | Promise<void>;
  onClose: () => void;
}) {
  const depositAccounts = useMemo(
    () => ACCOUNTS.filter((account) => account.kind === "deposit"),
    [],
  );
  const creditLines = useMemo(
    () =>
      ACCOUNTS.filter(
        (account) => account.kind === "credit" && account.creditLimit && account.creditLimit >= 50000,
      ),
    [],
  );
  const internalPayableAccounts = useMemo(
    () =>
      ACCOUNTS.filter(
        (account) => account.kind === "credit" || account.kind === "loan",
      ),
    [],
  );

  const focusedAccount = ACCOUNT_BY_ID[initialAccount];
  const initialDepositSource =
    focusedAccount?.kind === "deposit" ? initialAccount : "checking";

  // For Pay: if focused account is a loan/card, pre-select it as the destination!
  const focusedIsPayable =
    focusedAccount?.kind === "loan" || focusedAccount?.kind === "credit";

  // For Transfer: allow drawing from HELOC/Business LOC if focused, else deposit-to-deposit or deposit-to-liability
  const transferSources = useMemo(
    () => [...depositAccounts, ...creditLines],
    [depositAccounts, creditLines],
  );
  const initialTransferSource =
    focusedAccount?.kind === "deposit" ||
    (focusedAccount?.kind === "credit" && (focusedAccount.creditLimit ?? 0) >= 50000)
      ? initialAccount
      : "checking";

  const [source, setSource] = useState(
    kind === "transfer" ? initialTransferSource : initialDepositSource,
  );
  const [destination, setDestination] = useState(() => {
    if (kind === "transfer") {
      if (ACCOUNT_BY_ID[initialTransferSource]?.kind === "credit") {
        return initialTransferSource === "business-credit"
          ? "business"
          : "checking";
      }
      return initialTransferSource === "savings" ? "checking" : "savings";
    }
    return "savings";
  });

  const [payTarget, setPayTarget] = useState<string>(() => {
    if (focusedIsPayable) return `acct:${focusedAccount.id}`;
    return `ext:${EXTERNAL_PAYEES[0].name}`;
  });
  const [customPayee, setCustomPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [frequency, setFrequency] = useState<"One-time" | "Weekly" | "Monthly">("One-time");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recorded, setRecorded] = useState<BankingOperation | null>(null);
  const submitTimer = useRef<number | undefined>(undefined);
  const Icon = ACTION_ICONS[kind];

  useEffect(() => () => window.clearTimeout(submitTimer.current), []);

  const finishRecording = async (operation: BankingOperation) => {
    try {
      await onRecord(operation);
      setRecorded(operation);
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : "Unable to complete this sandbox transaction.");
    } finally {
      setSubmitting(false);
    }
  };

  const sourceAcc = ACCOUNT_BY_ID[source];
  const destAcc = ACCOUNT_BY_ID[destination];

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
    ? ACCOUNT_BY_ID[payTarget.slice(5)]
    : undefined;

  const remainingDepositLimit = Math.max(
    0,
    Math.round((DAILY_MOBILE_DEPOSIT_LIMIT - depositedInWindow) * 100) / 100,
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
          `Exceeds your ${money(remainingDepositLimit)} remaining rolling 24-hour mobile deposit limit.`,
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
    const reference = `BRV-${crypto.randomUUID()}`;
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
    setSubmitting(true);
    if (reduced) {
      void finishRecording(op);
      return;
    }
    submitTimer.current = window.setTimeout(() => {
      void finishRecording(op);
    }, 380);
  };

  const parsedAmount = Number(amount);
  const hasValidPreview = Number.isFinite(parsedAmount) && parsedAmount > 0;

  return (
    <NativeSheet title={ACTION_TITLES[kind]} onClose={onClose}>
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
              ? `Added to ${ACCOUNT_BY_ID[recorded.sourceId].name}.`
              : recorded.kind === "transfer" && recorded.destinationId
                ? `From ${ACCOUNT_BY_ID[recorded.sourceId].name} to ${ACCOUNT_BY_ID[recorded.destinationId].name}.`
                : `From ${ACCOUNT_BY_ID[recorded.sourceId].name} to ${recorded.payee}.`}
          </p>
          <p className="bank-ref-code">
            Confirmation #{recorded.reference}
            {recorded.frequency === "Monthly" ? " • Monthly recurring" : ""}
          </p>
          <BankNotice>
            The sandbox ledger was updated. No real funds were moved or deposited.
          </BankNotice>
          <button className="bank-primary-button" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="bank-action-form" onSubmit={submit}>
          <div className="bank-action-intro">
            <span>
              <Icon size={24} strokeWidth={1.6} />
            </span>
            <p>
              {kind === "transfer"
                ? "Move money between your accounts, pay a card or loan, or draw on a credit line."
                : kind === "deposit"
                  ? "Use sample check images to record a demo-only deposit."
                  : "Pay a Bravera card, loan, mortgage, or utility bill."}
            </p>
          </div>
          {kind === "deposit" && (
            <BankNotice>
              Demo only: check images are not uploaded, inspected, or retained. No real check or funds are processed.
            </BankNotice>
          )}

          <label htmlFor="bank-source">
            {kind === "deposit" ? "Deposit to" : "From"}
          </label>
          <select
            id="bank-source"
            value={source}
            onChange={(event) => {
              const next = event.target.value;
              setSource(next);
              const nextSrc = ACCOUNT_BY_ID[next];
              if (kind === "transfer") {
                if (nextSrc?.kind === "credit") {
                  setDestination(
                    next === "business-credit" ? "business" : "checking",
                  );
                } else if (destination === next) {
                  setDestination(
                    depositAccounts.find((a) => a.id !== next)?.id || "savings",
                  );
                }
              }
              setError("");
            }}
          >
            {(kind === "transfer" ? transferSources : depositAccounts).map(
              (account) => (
                <option key={account.id} value={account.id}>
                  {account.name} x{account.number}
                </option>
              ),
            )}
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

          {kind === "transfer" && (
            <>
              <label htmlFor="bank-destination">To</label>
              <select
                id="bank-destination"
                value={destination}
                onChange={(event) => {
                  setDestination(event.target.value);
                  setError("");
                }}
              >
                {transferDestinations.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} x{account.number}
                    {account.kind === "credit" || account.kind === "loan"
                      ? ` (${money(balance(account.id))} bal)`
                      : ""}
                  </option>
                ))}
              </select>
            </>
          )}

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
              Rolling 24-hour mobile deposit limit remaining: {money(remainingDepositLimit)} of{" "}
              {money(DAILY_MOBILE_DEPOSIT_LIMIT)}
            </p>
          )}

          {kind === "transfer" && (
            <>
              <label htmlFor="bank-frequency">Frequency</label>
              <select
                id="bank-frequency"
                value={frequency}
                onChange={(event) =>
                  setFrequency(event.target.value as "One-time" | "Monthly")
                }
              >
                <option value="One-time">One-time (Today)</option>
                <option value="Monthly">Monthly recurring</option>
                <option value="Weekly">Weekly recurring</option>
              </select>
            </>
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
              <p>Sample check images (not uploaded)</p>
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
                {kind === "transfer"
                  ? "Authorizing transfer\u2026"
                  : kind === "deposit"
                    ? "Recording demo deposit\u2026"
                    : "Submitting payment\u2026"}
              </>
            ) : kind === "transfer" ? (
              sourceAcc?.kind === "credit" ? (
                "Submit draw"
              ) : (
                "Submit transfer"
              )
            ) : kind === "deposit" ? (
              "Record demo deposit"
            ) : (
              "Submit payment"
            )}
          </button>
          <BankNotice>
            Review the details, then submit.
          </BankNotice>
        </form>
      )}
    </NativeSheet>
  );
}
