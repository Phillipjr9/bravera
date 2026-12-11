import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  ACCOUNTS,
  ACCOUNT_BY_ID,
  ZELLE_CONTACTS,
  dateLabel,
  money,
  type Transaction,
  type ZelleContact,
  type ZelleEnrollment,
  type ZelleRequest,
} from "../../data/mobileBanking";
import { BankNotice, NativeSheet } from "./NativeUi";
import { apiFindTransferRecipient, apiSendInternalTransfer } from "../../utils/api";

export type ZelleTab = "send" | "request" | "activity" | "settings" | "internal";

export type ZelleSendPayload = {
  sourceId: string;
  recipientName: string;
  recipientHandle: string;
  enrolled: boolean;
  amount: number;
  memo?: string;
  reference: string;
};

export function ZelleSheet({
  initialAccount,
  balance,
  enrollment,
  onUpdateEnrollment,
  requests,
  onCreateRequest,
  onMarkRequestPaid,
  onCancelRequest,
  zelleTransactions,
  onSendZelle,
  onCancelPendingZelle,
  onClose,
}: {
  initialAccount: string;
  balance: (id: string) => number;
  enrollment: ZelleEnrollment;
  onUpdateEnrollment: (next: ZelleEnrollment) => void;
  requests: ZelleRequest[];
  onCreateRequest: (req: Omit<ZelleRequest, "id" | "date" | "status">) => void;
  onMarkRequestPaid: (reqId: string) => void;
  onCancelRequest: (reqId: string) => void;
  zelleTransactions: Transaction[];
  onSendZelle: (payload: ZelleSendPayload) => void;
  onCancelPendingZelle: (txId: string) => void;
  onClose: () => void;
}) {
  const eligibleAccounts = useMemo(
    () =>
      ACCOUNTS.filter(
        (a) =>
          a.kind === "deposit" &&
          (a.type === "checking" ||
            a.type === "savings" ||
            a.type === "business" ||
            a.type === "private-banking"),
      ),
    [],
  );

  const defaultSource = eligibleAccounts.some((a) => a.id === initialAccount)
    ? initialAccount
    : enrollment.receiveAccountId || "checking";

  const [tab, setTab] = useState<ZelleTab>(
    enrollment.enrolled ? "send" : "settings",
  );
  const [sourceId, setSourceId] = useState(defaultSource);
  const [contactId, setContactId] = useState<string>(ZELLE_CONTACTS[0].id);
  const [customName, setCustomName] = useState("");
  const [customHandle, setCustomHandle] = useState("");
  const [customEnrolled, setCustomEnrolled] = useState(true);
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ZelleSendPayload | null>(null);
  const [requestConfirmation, setRequestConfirmation] = useState<{
    name: string;
    handle: string;
    amount: number;
  } | null>(null);

  // Enrollment draft state
  const [emailDraft, setEmailDraft] = useState(enrollment.email);
  const [phoneDraft, setPhoneDraft] = useState(enrollment.phone);
  const [receiveAcctDraft, setReceiveAcctDraft] = useState(
    enrollment.receiveAccountId,
  );
  const [enrollSavedMsg, setEnrollSavedMsg] = useState("");
  const [internalIdentifier, setInternalIdentifier] = useState("");
  const [internalAmount, setInternalAmount] = useState("");
  const [internalRecipient, setInternalRecipient] = useState<{ userId: string; first: string; lastInitial: string } | null>(null);
  const [internalMessage, setInternalMessage] = useState("");
  const [internalBusy, setInternalBusy] = useState(false);

  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const selectedContact: ZelleContact | undefined =
    contactId === "custom"
      ? undefined
      : ZELLE_CONTACTS.find((c) => c.id === contactId);

  const resolveRecipient = () => {
    if (selectedContact) {
      return {
        name: selectedContact.name,
        handle: selectedContact.handle,
        enrolled: selectedContact.enrolled,
      };
    }
    const handle = customHandle.trim();
    const name = customName.trim() || handle;
    return { name, handle, enrolled: customEnrolled };
  };

  const handleSendSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!enrollment.enrolled) {
      setError("Enroll your U.S. mobile number or email in Zelle® first.");
      return;
    }
    const recipient = resolveRecipient();
    if (!recipient.handle) {
      setError("Enter a recipient email address or U.S. mobile number.");
      return;
    }
    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount greater than $0.00.");
      return;
    }
    if (value > balance(sourceId)) {
      setError("The amount exceeds this account's available balance.");
      return;
    }
    if (submitting) return;

    const payload: ZelleSendPayload = {
      sourceId,
      recipientName: recipient.name,
      recipientHandle: recipient.handle,
      enrolled: recipient.enrolled,
      amount: value,
      memo: memo.trim() || undefined,
      reference: `ZLP-${String(Math.floor(100000 + Math.random() * 900000))}`,
    };

    setError("");
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      onSendZelle(payload);
      setReceipt(payload);
      return;
    }
    setSubmitting(true);
    timer.current = window.setTimeout(() => {
      onSendZelle(payload);
      setSubmitting(false);
      setReceipt(payload);
    }, 380);
  };

  const handleRequestSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!enrollment.enrolled) {
      setError("Enroll your U.S. mobile number or email in Zelle® first.");
      return;
    }
    const recipient = resolveRecipient();
    if (!recipient.handle) {
      setError("Enter a recipient email address or U.S. mobile number.");
      return;
    }
    // Bravera rule #2: Payment requests to persons not already enrolled with Zelle® must be sent to an email address.
    if (!recipient.enrolled && !recipient.handle.includes("@")) {
      setError(
        "Payment requests to someone not yet enrolled with Zelle® must use an email address.",
      );
      return;
    }
    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount greater than $0.00.");
      return;
    }
    setError("");
    onCreateRequest({
      contactName: recipient.name,
      handle: recipient.handle,
      amount: value,
      accountId: enrollment.receiveAccountId,
      memo: memo.trim() || undefined,
    });
    setRequestConfirmation({
      name: recipient.name,
      handle: recipient.handle,
      amount: value,
    });
  };

  const handleEnrollmentSave = (event: FormEvent) => {
    event.preventDefault();
    if (!emailDraft.includes("@") || phoneDraft.trim().length < 7) {
      setError("Enter a valid email address and U.S. mobile phone number.");
      return;
    }
    setError("");
    onUpdateEnrollment({
      enrolled: true,
      email: emailDraft.trim(),
      phone: phoneDraft.trim(),
      receiveAccountId: receiveAcctDraft,
    });
    setEnrollSavedMsg("Zelle® enrollment saved.");
    setTab("send");
  };

  const findInternalRecipient = async (event: FormEvent) => {
    event.preventDefault(); setInternalBusy(true); setInternalMessage(""); setInternalRecipient(null);
    try { const result = await apiFindTransferRecipient(internalIdentifier); setInternalRecipient(result.recipient); }
    catch (error) { setInternalMessage(error instanceof Error ? error.message : "Could not find that customer."); }
    finally { setInternalBusy(false); }
  };
  const sendInternalTransfer = async (event: FormEvent) => {
    event.preventDefault(); if (!internalRecipient) return;
    setInternalBusy(true); setInternalMessage("");
    try { const result = await apiSendInternalTransfer({ recipientId: internalRecipient.userId, amount: Number(internalAmount) }); setInternalMessage(result.message); setInternalRecipient(null); setInternalAmount(""); }
    catch (error) { setInternalMessage(error instanceof Error ? error.message : "Transfer could not be completed."); }
    finally { setInternalBusy(false); }
  };

  const resetFormState = (nextTab: ZelleTab) => {
    setTab(nextTab);
    setError("");
    setReceipt(null);
    setRequestConfirmation(null);
    setAmount("");
    setMemo("");
  };

  return (
    <NativeSheet title="Send money with Zelle®" onClose={onClose}>
      <div className="bank-zelle-tabs" role="tablist" aria-label="Zelle options">
        {(
          [
            ["send", "Send"],
            ["request", "Request"],
            ["activity", "Activity"],
            ["settings", "Settings"],
            ["internal", "Bravera customer"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`bank-zelle-tab ${tab === id ? "is-active" : ""}`}
            onClick={() => resetFormState(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {!enrollment.enrolled && tab !== "settings" && tab !== "internal" && (
        <div className="bank-zelle-warn">
          <AlertTriangle size={17} />
          <div>
            <strong>Enrollment required</strong>
            <p>
              Enroll your U.S. mobile number or email in Settings to send and
              receive with Zelle®.
            </p>
            <button
              type="button"
              className="bank-text-button"
              onClick={() => resetFormState("settings")}
            >
              Enroll now
            </button>
          </div>
        </div>
      )}

      {(tab === "send" || tab === "request") && receipt && (
        <div className="bank-action-success" role="status">
          <CheckCircle2 size={46} strokeWidth={1.5} />
          <h3>
            {receipt.enrolled
              ? "Zelle® payment sent"
              : "Zelle® invite sent (Pending)"}
          </h3>
          <p className="bank-success-amount">{money(receipt.amount)}</p>
          <p>
            To <strong>{receipt.recipientName}</strong> ({receipt.recipientHandle})
            from {ACCOUNT_BY_ID[receipt.sourceId].name}.
          </p>
          <p className="bank-ref-code">
            Confirmation #{receipt.reference}
            {receipt.enrolled
              ? " • Typically arrives in minutes"
              : " • Recipient not enrolled yet; cancellable while pending"}
          </p>
          <BankNotice>
            Your sample balance has been updated. No real Zelle® payment was sent.
          </BankNotice>
          <button
            type="button"
            className="bank-primary-button"
            onClick={() => resetFormState("activity")}
          >
            View Zelle® activity
          </button>
          <button
            type="button"
            className="bank-secondary-button"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      )}

      {tab === "request" && requestConfirmation && (
        <div className="bank-action-success" role="status">
          <CheckCircle2 size={46} strokeWidth={1.5} />
          <h3>Zelle® request sent</h3>
          <p className="bank-success-amount">
            {money(requestConfirmation.amount)}
          </p>
          <p>
            Requested from <strong>{requestConfirmation.name}</strong> (
            {requestConfirmation.handle}) into{" "}
            {ACCOUNT_BY_ID[enrollment.receiveAccountId]?.name}.
          </p>
          <BankNotice>
            You can mark this payment as received from the Activity tab.
          </BankNotice>
          <button
            type="button"
            className="bank-primary-button"
            onClick={() => resetFormState("activity")}
          >
            Open Activity
          </button>
        </div>
      )}

      {(tab === "send" || tab === "request") &&
        !receipt &&
        !requestConfirmation && (
          <form
            className="bank-action-form"
            onSubmit={tab === "send" ? handleSendSubmit : handleRequestSubmit}
          >
            <div className="bank-zelle-trust">
              <ShieldCheck size={17} />
              <span>
                Only send money to people and small businesses you trust.
                Neither Bravera Bank nor Zelle® offers a protection program for
                authorized payments.
              </span>
            </div>

            <label htmlFor="zelle-contact">
              {tab === "send" ? "Recipient" : "Request from"}
            </label>
            <select
              id="zelle-contact"
              value={contactId}
              onChange={(e) => {
                setContactId(e.target.value);
                setError("");
              }}
            >
              {ZELLE_CONTACTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.handle}){c.enrolled ? "" : " — Not enrolled"}
                </option>
              ))}
              <option value="custom">+ Enter new email or U.S. mobile</option>
            </select>
            {selectedContact?.note && (
              <p className="bank-field-help">{selectedContact.note}</p>
            )}

            {contactId === "custom" && (
              <>
                <label htmlFor="zelle-custom-name">Recipient name</label>
                <input
                  id="zelle-custom-name"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Jordan Lee"
                  maxLength={40}
                />
                <label htmlFor="zelle-custom-handle">
                  Email or U.S. mobile number
                </label>
                <input
                  id="zelle-custom-handle"
                  value={customHandle}
                  onChange={(e) => {
                    setCustomHandle(e.target.value);
                    setError("");
                  }}
                  placeholder="name@example.com or (701) 555-0100"
                  maxLength={60}
                  required
                />
                <label className="bank-checkbox-row">
                  <input
                    type="checkbox"
                    checked={customEnrolled}
                    onChange={(e) => setCustomEnrolled(e.target.checked)}
                  />
                  <span>Recipient is already enrolled with Zelle®</span>
                </label>
              </>
            )}

            {tab === "send" ? (
              <>
                <label htmlFor="zelle-source">From account</label>
                <select
                  id="zelle-source"
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    setError("");
                  }}
                >
                  {eligibleAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} x{a.number}
                    </option>
                  ))}
                </select>
                <p className="bank-field-help">
                  {money(balance(sourceId))} available
                </p>
              </>
            ) : (
              <p className="bank-field-help bank-mt-sm">
                Funds will be deposited into{" "}
                <strong>
                  {ACCOUNT_BY_ID[enrollment.receiveAccountId]?.name} x
                  {ACCOUNT_BY_ID[enrollment.receiveAccountId]?.number}
                </strong>
                .
              </p>
            )}

            <label htmlFor="zelle-amount">Amount</label>
            <div className="bank-amount-field">
              <span>$</span>
              <input
                id="zelle-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max="5000"
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError("");
                }}
                required
              />
            </div>

            <label htmlFor="zelle-memo">Note (optional)</label>
            <input
              id="zelle-memo"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              maxLength={80}
              placeholder="e.g. Dinner split"
            />

            {error && (
              <p className="bank-form-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="bank-primary-button"
              disabled={submitting || !enrollment.enrolled}
            >
              {submitting ? (
                <>
                  <Loader2 size={17} className="bank-spin" />
                  Sending via Zelle®…
                </>
              ) : tab === "send" ? (
                <>
                  <Send size={16} /> Send with Zelle®
                </>
              ) : (
                <>
                  <UserPlus size={16} /> Request with Zelle®
                </>
              )}
            </button>
            <BankNotice>
              Zelle® and the Zelle® related marks are wholly owned by Early
              Warning Services, LLC.
            </BankNotice>
          </form>
        )}

      {tab === "internal" && (
        <section className="bank-zelle-section">
          <div className="bank-zelle-warn"><AlertTriangle size={17} /><div><strong>Bravera account transfer only</strong><p>This internal app transfer does not use Zelle®, a bank network, or move real-world funds.</p></div></div>
          <form onSubmit={findInternalRecipient}>
            <label htmlFor="internal-recipient">Recipient email, phone, or Bravera handle</label>
            <input id="internal-recipient" value={internalIdentifier} onChange={(event) => setInternalIdentifier(event.target.value)} autoComplete="off" required />
            <button type="submit" className="bank-primary-button" disabled={internalBusy}>{internalBusy ? "Searching…" : "Find customer"}</button>
          </form>
          {internalRecipient && <form onSubmit={sendInternalTransfer}>
            <p>Recipient: {internalRecipient.first} {internalRecipient.lastInitial}.</p>
            <label htmlFor="internal-amount">Amount (USD)</label>
            <input id="internal-amount" type="number" min="0.01" step="0.01" value={internalAmount} onChange={(event) => setInternalAmount(event.target.value)} required />
            <button type="submit" className="bank-primary-button" disabled={internalBusy}>{internalBusy ? "Processing…" : "Complete internal transfer"}</button>
          </form>}
          {internalMessage && <p role="status">{internalMessage}</p>}
        </section>
      )}

      {tab === "activity" && (
        <div className="bank-zelle-activity">
          {requests.length > 0 && (
            <div className="bank-zelle-section">
              <p className="bank-zelle-section-title">Requests</p>
              {requests.map((req) => (
                <div className="bank-zelle-item" key={req.id}>
                  <div className="bank-zelle-item-top">
                    <span className="bank-zelle-item-name">
                      <ArrowDownLeft size={15} className="bank-credit" />
                      {req.contactName}
                    </span>
                    <strong className="bank-credit">
                      +{money(req.amount)}
                    </strong>
                  </div>
                  <p className="bank-zelle-item-meta">
                    {req.handle} • {dateLabel(req.date)} • {req.status}
                  </p>
                  {req.status === "Requested" && (
                    <div className="bank-chip-row">
                      <button
                        type="button"
                        className="bank-chip"
                        onClick={() => onMarkRequestPaid(req.id)}
                      >
                        Mark as received
                      </button>
                      <button
                        type="button"
                        className="bank-chip"
                        onClick={() => onCancelRequest(req.id)}
                      >
                        Cancel request
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="bank-zelle-section">
            <p className="bank-zelle-section-title">Sent &amp; Received</p>
            {zelleTransactions.length === 0 ? (
              <p className="bank-no-similar">
                No Zelle® payments yet. Send money to a trusted contact to see
                it here.
              </p>
            ) : (
              zelleTransactions.map((tx) => (
                <div className="bank-zelle-item" key={tx.id}>
                  <div className="bank-zelle-item-top">
                    <span className="bank-zelle-item-name">
                      {tx.amount > 0 ? (
                        <ArrowDownLeft size={15} className="bank-credit" />
                      ) : (
                        <ArrowUpRight size={15} />
                      )}
                      {tx.name}
                      {tx.status === "Pending" && (
                        <span className="bank-pending-pill">Pending</span>
                      )}
                      {tx.status === "Cancelled" && (
                        <span className="bank-cancelled-pill">Cancelled</span>
                      )}
                    </span>
                    <strong className={tx.amount > 0 ? "bank-credit" : ""}>
                      {tx.amount > 0 ? "+" : ""}
                      {money(Math.abs(tx.amount))}
                    </strong>
                  </div>
                  <p className="bank-zelle-item-meta">
                    {dateLabel(tx.date)} •{" "}
                    {ACCOUNT_BY_ID[tx.accountId]?.name || "Checking"}
                    {tx.reference ? ` • ${tx.reference}` : ""}
                  </p>
                  {tx.cancellableZelle && tx.status === "Pending" && (
                    <button
                      type="button"
                      className="bank-zelle-cancel-btn"
                      onClick={() => onCancelPendingZelle(tx.id)}
                    >
                      <XCircle size={14} /> Cancel This Payment
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
          <BankNotice />
        </div>
      )}

      {tab === "settings" && (
        <form className="bank-action-form" onSubmit={handleEnrollmentSave}>
          <p className="bank-form-intro">
            Enroll your U.S. mobile number or email address with Bravera Bank to
            send and receive money with Zelle®. No account numbers are shared.
          </p>
          <label htmlFor="zelle-enroll-phone">U.S. mobile number</label>
          <input
            id="zelle-enroll-phone"
            value={phoneDraft}
            onChange={(e) => {
              setPhoneDraft(e.target.value);
              setEnrollSavedMsg("");
            }}
            placeholder="(701) 555-0148"
            required
          />
          <label htmlFor="zelle-enroll-email">Email address</label>
          <input
            id="zelle-enroll-email"
            type="email"
            value={emailDraft}
            onChange={(e) => {
              setEmailDraft(e.target.value);
              setEnrollSavedMsg("");
            }}
            placeholder="you@example.com"
            required
          />
          <label htmlFor="zelle-receive-acct">
            Default receiving account
          </label>
          <select
            id="zelle-receive-acct"
            value={receiveAcctDraft}
            onChange={(e) => setReceiveAcctDraft(e.target.value)}
          >
            {eligibleAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} x{a.number}
              </option>
            ))}
          </select>

          {error && (
            <p className="bank-form-error" role="alert">
              {error}
            </p>
          )}
          {enrollSavedMsg && (
            <p className="bank-saved-note" style={{ marginLeft: 0, marginTop: 10 }}>
              {enrollSavedMsg}
            </p>
          )}

          <button type="submit" className="bank-primary-button">
            {enrollment.enrolled ? "Save Zelle® settings" : "Enroll in Zelle®"}
          </button>

          {enrollment.enrolled && (
            <button
              type="button"
              className="bank-secondary-button"
              onClick={() => {
                onUpdateEnrollment({ ...enrollment, enrolled: false });
                setEnrollSavedMsg("Zelle® enrollment paused.");
              }}
            >
              Pause Zelle® enrollment
            </button>
          )}
          <BankNotice />
        </form>
      )}
    </NativeSheet>
  );
}
