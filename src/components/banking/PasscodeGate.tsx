import { useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { MOBILE_ASSETS } from "../../data/mobileBanking";

export function PasscodeGate({
  onUnlock,
  onVerify,
  hasPin = true,
}: {
  onUnlock: () => void;
  onVerify: (pin: string) => Promise<boolean>;
  hasPin?: boolean;
}) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const unlockRef = useRef(onUnlock);
  const verifyRef = useRef(onVerify);
  unlockRef.current = onUnlock;
  verifyRef.current = onVerify;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const press = (digit: string) => {
    if (!hasPin || busy || digits.length === 4) return;
    setError("");
    const next = digits + digit;
    setDigits(next);
    if (next.length === 4) {
      timer.current = window.setTimeout(async () => {
        setBusy(true);
        try {
          const ok = await verifyRef.current(next);
          if (ok) unlockRef.current();
          else {
            setError("That PIN is incorrect. Try again.");
            setDigits("");
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : "Unable to verify PIN.");
          setDigits("");
        } finally {
          setBusy(false);
        }
      }, 180);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        press(event.key);
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        setDigits((value) => value.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [digits, busy, hasPin]);

  return (
    <section className="bank-passcode-screen" aria-label="Passcode">
      <div className="bank-passcode-top">
        <span>SECURE LOGIN</span>
      </div>
      <div className="bank-passcode-panel">
        <div className="bank-stacked-logo">
          <img src={MOBILE_ASSETS.logo} alt="Bravera Bank" />
        </div>
        <h1>Enter passcode</h1>
        <div
          className={`bank-passcode-entry ${error ? "bank-passcode-error" : ""}`}
        >
          <div
            className="bank-passcode-dots"
            aria-label={`${digits.length} of 4 digits entered`}
          >
            {[0, 1, 2, 3].map((i) => (
              <span className={i < digits.length ? "is-filled" : ""} key={i} />
            ))}
          </div>
          <button type="button" onClick={() => setHint((value) => !value)}>
            Forgot?
          </button>
        </div>
        <p className="bank-passcode-help" role="status">
          {!hasPin
            ? "A Super Admin must assign your 4-digit PIN before you can open online banking."
            : error
              ? error
              : hint
                ? "Contact the bank or a Super Admin to reset your PIN. Your PIN is never shown here."
                : busy
                  ? "Verifying PIN…"
                  : "Enter the 4-digit PIN assigned by your bank."}
        </p>
        <div className="bank-keypad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
            <button
              key={digit}
              type="button"
              aria-label={`Digit ${digit}`}
              disabled={!hasPin || busy}
              onClick={() => press(digit)}
            >
              {digit}
            </button>
          ))}
          <span />
          <button
            type="button"
            aria-label="Digit 0"
            disabled={!hasPin || busy}
            onClick={() => press("0")}
          >
            0
          </button>
          <button
            type="button"
            aria-label="Delete last digit"
            disabled={!hasPin || busy}
            onClick={() => setDigits((value) => value.slice(0, -1))}
          >
            <Delete size={23} />
          </button>
        </div>
      </div>
      <p className="bank-passcode-disclaimer">
        PIN is required after sign-in. Contact a Super Admin if you need a new PIN.
      </p>
    </section>
  );
}
