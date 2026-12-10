import { Building2, ShieldCheck } from "lucide-react";
import "../styles/bank-loading.css";

export function BankLoading({ title = "Loading your accounts", detail = "Securely retrieving your Bravera account details.", onRetry, error = false }: { title?: string; detail?: string; onRetry?: () => void; error?: boolean }) {
  return (
    <main className="bank-loading-screen" role={error ? "alert" : "status"} aria-live="polite" aria-label={title}>
      <section className="bank-loading-card">
        <div className="bank-loading-brand">
          <span className="bank-loading-mark"><Building2 size={25} strokeWidth={1.8} /></span>
          <span>BRAVERA <small>ONLINE BANKING</small></span>
        </div>
        <div className="bank-loading-visual" aria-hidden="true">
          <div className="bank-loading-orbit bank-loading-orbit-one" />
          <div className="bank-loading-orbit bank-loading-orbit-two" />
          <div className="bank-loading-core"><Building2 size={35} strokeWidth={1.5} /></div>
          <span className="bank-loading-dot bank-loading-dot-one" />
          <span className="bank-loading-dot bank-loading-dot-two" />
          <span className="bank-loading-dot bank-loading-dot-three" />
        </div>
        <h1>{title}<span className="bank-loading-ellipsis"><i>.</i><i>.</i><i>.</i></span></h1>
        <p>{detail}</p>
        {onRetry ? <button type="button" className="bank-loading-retry" onClick={onRetry}>Try again</button> : <div className="bank-loading-progress" aria-hidden="true"><span /></div>}
        <div className="bank-loading-secure"><ShieldCheck size={15} /> Encrypted and secure</div>
      </section>
    </main>
  );
}
