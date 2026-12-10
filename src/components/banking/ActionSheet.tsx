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

function SupportMessages() {
  const [messages, setMessages] = useLocalStore<Message[]>(
    "bravera-mobile-messages",
    [
      {
        id: "welcome",
        text: "Welcome to Bravera’s automated banking guide. Choose a topic or ask a question for step-by-step help.",
        from: "support",
      },
    ],
  );
  const [message, setMessage] = useState("");

  const pushMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const query = trimmed.toLowerCase();
    let reply = "I can help with common banking tasks. Tell me whether you need help with a card, payment, account access, travel, or checks. This automated guide does not send messages to a live support agent.";
    if (/travel|trip|abroad|international/.test(query)) {
      reply = "For a travel notice, open Cards, choose your card, then select Travel notice. Add your destination and travel dates before you leave. This automated guide can’t update the notice for you.";
    } else if (/dispute|charge|transaction|fraud|unauthori[sz]ed/.test(query)) {
      reply = "To report a charge, open Transactions and choose the transaction to start a dispute. If your card may be compromised, freeze it from Cards while you review the activity. This guide can’t file the dispute for you.";
    } else if (/check|checks/.test(query)) {
      reply = "To order checks, open Services and choose Order checks. Review the delivery address and account before confirming your order. This automated guide can’t submit an order.";
    } else if (/login|log in|password|sign in|pin|access/.test(query)) {
      reply = "For sign-in trouble, use Forgot password on the login screen. If you’re signed in but the session is locked, follow the on-screen PIN prompt. Never share your password or PIN in a message.";
    } else if (/card|lost|stolen|freeze/.test(query)) {
      reply = "For card controls, open Cards to freeze or unfreeze a card and review its status. If you suspect unauthorized use, freeze the card first and start a dispute for the charge.";
    } else if (/transfer|payment|deposit|withdraw/.test(query)) {
      reply = "For a payment or transfer, open the matching activity in Transactions to check its status. Pending items may take time to post; don’t submit the same payment again until you’ve checked its status.";
    } else if (/balance|account/.test(query)) {
      reply = "Your current balances and account details are available from Accounts after you sign in and complete PIN verification. For an account-specific issue, use the secure account-team chat.";
    }
    const id = crypto.randomUUID();
    setMessages((items) => [
      ...items,
      { id, text: trimmed, from: "you" },
      { id: `${id}-reply`, text: reply, from: "support" },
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
            <small>{item.from === "you" ? "You" : "Bravera automated guide"}</small>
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
        Automated guidance only. Messages in this demo aren’t delivered to a support agent.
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
  onRecord: (operation: BankingOperation) => void;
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
    focusedAccount?.kind === "deposit" ||
    (focusedAccount?.kind === "credit" && (focusedAccount.creditLimit ?? 0) >= 50000)
      ? initialAccount
      : "checking";

  const [source, setSource] = useState(
    kind === "transfer" ? initialTransferSource : initialDepositSource,
  );
  const [destination, setDestination] = useState(() => {
    if (kind === "transfer") {
      if (accountMap[initialTransferSource]?.kind === "credit") {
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
    const reference = `BRV-${String(Math.floor(100000 + Math.random() * 900000))}`;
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
    if (reduced) {
      onRecord(op);
      setRecorded(op);
      return;
    }
    setSubmitting(true);
    submitTimer.current = window.setTimeout(() => {
      onRecord(op);
      setSubmitting(false);
      setRecorded(op);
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
                ? "Deposit complete"
                : "Payment complete"}
          </h3>
          <p className="bank-success-amount">{money(recorded.amount)}</p>
          <p>
            {recorded.kind === "deposit"
              ? `Added to ${accountMap[recorded.sourceId].name}.`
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
              const nextSrc = accountMap[next];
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
              Daily mobile deposit limit remaining: {money(remainingDepositLimit)} of{" "}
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
              <p>Sample check images</p>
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
                    ? "Verifying check\u2026"
                    : "Submitting payment\u2026"}
              </>
            ) : kind === "transfer" ? (
              sourceAcc?.kind === "credit" ? (
                "Submit draw"
              ) : (
                "Submit transfer"
              )
            ) : kind === "deposit" ? (
              "Submit deposit"
            ) : (
              "Submit payment"
            )}
          </button>
          {(kind === "transfer" || kind === "pay") && onOpenZelle && (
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
