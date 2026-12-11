import { useState, type FormEvent } from "react";
import { Send, ShieldCheck } from "lucide-react";
import type { Account } from "../../data/mobileBanking";
import { BankNotice, NativeSheet } from "./NativeUi";
import { money } from "../../data/mobileBanking";

export type ZellePayment = { sourceId: string; recipient: string; amount: number; memo?: string };

export function ZelleSheet({
  accounts,
  initialAccount,
  balance,
  onSend,
  onClose,
}: {
  accounts: Account[];
  initialAccount: string;
  balance: (id: string) => number;
  onSend: (payment: ZellePayment) => Promise<string>;
  onClose: () => void;
}) {
  const [sourceId, setSourceId] = useState(initialAccount);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const source = accounts.find((account) => account.id === sourceId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = Math.round(Number(amount) * 100) / 100;
    if (!recipient.trim()) return setError("Enter a recipient email or mobile number.");
    if (!source) return setError("Choose a checking account.");
    if (!Number.isFinite(value) || value <= 0) return setError("Enter an amount greater than $0.00.");
    if (value > balance(sourceId)) return setError("Insufficient available balance.");
    setBusy(true); setError("");
    try {
      const ref = await onSend({ sourceId, recipient: recipient.trim(), amount: value, memo: memo.trim() || undefined });
      setConfirmation(ref);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The payment could not be completed.");
    } finally { setBusy(false); }
  }

  return (
    <NativeSheet title="Send money with Zelle®" onClose={onClose}>
      {confirmation ? (
        <div className="bank-action-success" role="status">
          <div className="bank-success-icon"><ShieldCheck size={28} /></div>
          <h2>Payment sent</h2>
          <p className="bank-success-amount">{money(Number(amount))}</p>
          <p>To {recipient} from {source?.name}.</p>
          {memo && <p>Memo: {memo}</p>}
          <p className="bank-ref-code">Confirmation #{confirmation}</p>
          <button className="bank-primary-button" onClick={onClose}>Done</button>
        </div>
      ) : (
        <form className="bank-action-form" onSubmit={submit}>
          <div className="bank-action-intro"><span><Send size={22} /></span><p>Send money to an email address or U.S. mobile number.</p></div>
          <label htmlFor="zelle-recipient">Recipient</label>
          <input id="zelle-recipient" autoComplete="off" value={recipient} onChange={(event) => setRecipient(event.target.value)} maxLength={120} placeholder="Email or mobile number" required />
          <label htmlFor="zelle-source">From account</label>
          <select id="zelle-source" value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            {accounts.filter((account) => account.kind === "deposit" && account.canSpend !== false).map((account) => <option key={account.id} value={account.id}>{account.name} · {money(balance(account.id))} available</option>)}
          </select>
          <label htmlFor="zelle-amount">Amount</label>
          <input id="zelle-amount" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required />
          <label htmlFor="zelle-memo">Memo (optional)</label>
          <input id="zelle-memo" value={memo} onChange={(event) => setMemo(event.target.value)} maxLength={120} placeholder="What’s this for?" />
          {error && <p className="bank-form-error" role="alert">{error}</p>}
          <button className="bank-primary-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Send money"}</button>
          <BankNotice>Review the recipient and amount before sending.</BankNotice>
        </form>
      )}
    </NativeSheet>
  );
}
