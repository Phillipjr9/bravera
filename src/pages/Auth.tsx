import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, CheckCircle2, Eye, EyeOff,
  Info, Lock, Mail, ShieldCheck, User,
} from "lucide-react";
import { IMG } from "../data/media";
import { EXT } from "../data/site";
import { apiLogin, apiRememberAccessToken, apiSignup } from "../utils/api";
import { EMPTY_SESSION, type AuthSession } from "../utils/session";
import { useLocalStore } from "../utils/useLocalStore";
import "../styles/auth.css";

/* ================================================================== */
/*  Shared shell                                                       */
/* ================================================================== */

function AuthShell({
  title, subtitle, children, onClose, mode,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  onClose: () => void;
  mode: "login" | "signup";
}) {
  return (
    <div className="auth-screen" data-auth-mode={mode}>
      <div className="auth-topbar">
        <button type="button" className="auth-back" onClick={onClose}>
          <ArrowLeft size={16} /> Back to Bravera
        </button>
        <span className="auth-status-pill">Online Banking</span>
      </div>

      <div className="auth-card">
        <div className="auth-logo">
          <img src={IMG.logoIcon} alt="" className="auth-logo-crest" />
          <span className="auth-logo-word">
            Bravera<small>Bank</small>
          </span>
        </div>
        <h1>{title}</h1>
        <p className="auth-sub">{subtitle}</p>
        {children}
      </div>

      <p className="auth-footnote">
        Keep your user ID and password private.
        Bravera will never ask for them by phone, email or text.
      </p>
    </div>
  );
}

/* ================================================================== */
/*  LOGIN                                                              */
/* ================================================================== */


export function LoginPage({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
    const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [firstLoginPin, setFirstLoginPin] = useState("");
  const [, setSession] = useLocalStore<AuthSession>("bravera-session", EMPTY_SESSION);

  /* Default credentials, shown as a hint after a failed attempt. */
  const DEFAULT_USER = "michael.anderson";
  const DEFAULT_PASS = "bravera2024";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId.trim()) return setError("Enter your user ID.");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    setError("");
    setSubmitting(true);
    try {
      const data = await apiLogin(userId.trim(), password);
      if (!/^[a-f0-9]{64}$/i.test(data.accessToken || "")) {
        throw new Error("Sign-in succeeded without a usable session. Refresh the app and try again.");
      }
      if (data.initialPin && !/^\d{4}$/.test(data.initialPin)) {
        throw new Error("The temporary PIN could not be displayed. Ask a Super Admin to reset it.");
      }
      if (!data.user.hasPin && !data.initialPin) {
        throw new Error("A temporary PIN could not be generated. Ask a Super Admin for help.");
      }
      apiRememberAccessToken(data.accessToken);
      const nextSession: AuthSession = {
        signedIn: true,
        pinVerified: false,
        hasPin: Boolean(data.user.hasPin || data.initialPin),
        accessToken: data.accessToken,
        user: {
          first: data.user.first,
          last: data.user.last,
          email: data.user.email,
          memberSince: data.user.memberSince,
          userId: data.user.userId,
        },
      };
      try {
        window.localStorage.setItem("bravera-session", JSON.stringify(nextSession));
      } catch {
        /* The server cookie remains authoritative if storage is unavailable. */
      }
      setSession(nextSession);
      if (data.initialPin) setFirstLoginPin(data.initialPin);
      else navigate("/dashboards/checking");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to sign in.";
      setError(
        message.toLowerCase().includes("failed to fetch") || message.toLowerCase().includes("network")
          ? "The sandbox sign-in service is unavailable. Refresh the page and try again; you have not been signed in."
          : message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      mode="login"
      title={firstLoginPin ? "Your temporary PIN" : "Sign in to online banking"}
      subtitle={firstLoginPin
        ? "Save this one-time PIN before continuing to the passcode screen."
        : "Use your user ID and password to open your dashboard."}
      onClose={onClose}
    >
      {firstLoginPin ? (
        <div className="auth-form">
          <div className="auth-callout auth-callout-ok">
            <CheckCircle2 size={17} />
            <div>
              <strong>First sign-in setup complete.</strong>
              <p>This account did not have a PIN yet. Use this temporary PIN now; a Super Admin can replace it later.</p>
            </div>
          </div>
          <div className="auth-initial-pin" role="group" aria-label="Your temporary PIN">
            <span>Temporary PIN</span>
            <code aria-label={`Temporary PIN ${firstLoginPin.split("").join(" ")}`}>{firstLoginPin}</code>
            <p>Save this PIN now. It is shown once.</p>
          </div>
          <button type="button" className="auth-submit" onClick={() => navigate("/dashboards/checking")}>
            Continue to PIN entry <ArrowUpRight size={16} />
          </button>
        </div>
      ) : (
      <>
      <form className="auth-form" onSubmit={submit}>
          <label id="auth-user-label" htmlFor="auth-user">User ID</label>
          <div className="auth-input-wrap">
            <User size={16} />
            <input
              id="auth-user"
              aria-labelledby="auth-user-label"
              value={userId}
              onChange={(e) => { setUserId(e.target.value); setError(""); }}
              autoComplete="username"
              placeholder="michael.anderson"
              maxLength={40}
            />
          </div>

          <label id="auth-pass-label" htmlFor="auth-pass">Password</label>
          <div className="auth-input-wrap">
            <Lock size={16} />
            <input
              id="auth-pass"
              aria-labelledby="auth-pass-label"
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              autoComplete="current-password"
              placeholder="••••••••"
              maxLength={64}
            />
            <button
              type="button"
              className="auth-eye"
              aria-pressed={showPw}
              aria-label="Reveal or conceal the sign-in field"
              onClick={() => setShowPw((v) => !v)}
            >
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}

          <div className="auth-row">
            <button
              type="button"
              role="switch"
              aria-checked={remember}
              className="auth-remember"
              onClick={() => setRemember((v) => !v)}
            >
              <span className={`auth-remember-box ${remember ? "is-on" : ""}`}>
                {remember && <CheckCircle2 size={13} />}
              </span>
              <span>Remember my user ID</span>
            </button>
            <a href={EXT.forgot} target="_blank" rel="noreferrer" className="auth-link">
              Forgot password?
            </a>
          </div>

          <button type="submit" className="auth-submit" disabled={submitting}>
            <Lock size={16} /> {submitting ? "Signing in…" : "Sign in securely"}
          </button>
          {error === "" && password.length >= 6 && userId.trim() && (
            <p className="auth-hint">
              Sign-in credentials: user ID <b>{DEFAULT_USER}</b>, password <b>{DEFAULT_PASS}</b>
            </p>
          )}
        </form>

      <div className="auth-divider">New to Bravera?</div>
      <button type="button" className="auth-alt" onClick={() => navigate("/signup")}>
        Open an account <ArrowUpRight size={15} />
      </button>

      <div className="auth-foot-links">
        <a href={EXT.enroll} target="_blank" rel="noreferrer">
          <ArrowUpRight size={14} /> Treasury login
        </a>
      </div>

      <p className="auth-security">
        <ShieldCheck size={15} />
        Bravera will never ask for your password or full account number by phone, email or text.
      </p>
      </>
      )}
    </AuthShell>
  );
}

/* ================================================================== */
/*  SIGNUP                                                             */
/* ================================================================== */

type SignupStep = 1 | 2 | 3;

export function SignupPage({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [step, setStep] = useState<SignupStep>(1);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [initialPin, setInitialPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [, setSession] = useLocalStore<AuthSession>("bravera-session", EMPTY_SESSION);
  const [f, setF] = useState({
    first: "", last: "", email: "", phone: "",
    password: "", confirm: "",
    accountType: "Personal Checking" as "Personal Checking" | "Interest Checking" | "55+ Checking",
    initialDeposit: "100",
    agreed: false,
    consentCredit: false,
  });

  const strength = useMemo(() => {
    const p = f.password;
    let score = 0;
    if (p.length >= 8) score++;
    if (p.length >= 12) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/\d/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p)) score++;
    return Math.min(4, score);
  }, [f.password]);
  const strengthLabel = ["Very weak", "Weak", "Fair", "Strong", "Very strong"][strength];

  const next = () => {
    setError("");
    if (step === 1) {
      if (!f.first.trim()) return setError("Enter your first name.");
      if (!f.last.trim()) return setError("Enter your last name.");
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email)) return setError("Enter a valid email address.");
      if (f.phone.replace(/\D/g, "").length < 10) return setError("Enter a 10-digit U.S. mobile number.");
      return setStep(2);
    }
    if (step === 2) {
      if (f.password.length < 8) return setError("Password must be at least 8 characters.");
      if (strength < 2) return setError("Choose a stronger password — mix upper and lower case, a number and a symbol.");
      if (f.password !== f.confirm) return setError("Passwords don't match.");
      return setStep(3);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.agreed) return setError("Review and accept the disclosures to continue.");
    if (!f.consentCredit) return setError("You must consent to the credit check to open an account.");
    setError("");
    setSubmitting(true);
    const localUser = {
      first: f.first.trim(),
      last: f.last.trim(),
      email: f.email.trim(),
      memberSince: new Date().getFullYear().toString(),
    };
    try {
      const data = await apiSignup({
        first: localUser.first,
        last: localUser.last,
        email: localUser.email,
        password: f.password,
      });
      if (!/^[a-f0-9]{64}$/i.test(data.accessToken || "")) {
        throw new Error("Account was created without a usable sign-in session. Refresh and sign in again.");
      }
      if (!/^\d{4}$/.test(data.initialPin)) {
        throw new Error("Account created, but the temporary PIN could not be retrieved. Contact support before signing out.");
      }
      apiRememberAccessToken(data.accessToken);
      setInitialPin(data.initialPin);
      const nextSession: AuthSession = {
        signedIn: true,
        pinVerified: false,
        hasPin: Boolean(data.user.hasPin),
        accessToken: data.accessToken,
        user: {
          first: data.user.first,
          last: data.user.last,
          email: data.user.email,
          memberSince: data.user.memberSince,
          userId: data.user.userId,
        },
      };
      try {
        window.localStorage.setItem("bravera-session", JSON.stringify(nextSession));
      } catch {
        /* The server cookie remains authoritative if storage is unavailable. */
      }
      setSession(nextSession);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create your account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      mode="signup"
      title={done ? "Application received" : "Open your account"}
      subtitle={
        done
          ? "Your account is ready. Save this one-time PIN to unlock online banking."
          : "Three quick steps. You can open an account online 24/7."
      }
      onClose={onClose}
    >
      {!done && (
        <div className="auth-steps" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={`auth-step ${step === n ? "is-active" : step > n ? "is-done" : ""}`}>
              {step > n ? <CheckCircle2 size={14} /> : n}
            </span>
          ))}
          <span className="auth-steps-label">
            {step === 1 ? "About you" : step === 2 ? "Sign-in & security" : "Account & disclosures"}
          </span>
        </div>
      )}

      {done ? (
        <div className="auth-form">
          <div className="auth-callout auth-callout-ok">
            <CheckCircle2 size={17} />
            <div>
              <strong>Welcome, {f.first}.</strong>
              <p>
                Your {f.accountType} demo account is ready with an opening balance of $
                {Number(f.initialDeposit || 0).toLocaleString()}.
              </p>
            </div>
          </div>
          <div className="auth-initial-pin" role="group" aria-label="Your temporary PIN">
            <span>Temporary PIN</span>
            <code aria-label={`Temporary PIN ${initialPin.split("").join(" ")}`}>{initialPin}</code>
            <p>Save this PIN now. It is shown once and can be changed by a Super Admin later.</p>
          </div>
          <button type="button" className="auth-submit" onClick={() => navigate("/dashboards/checking")}>
            Use my PIN <ArrowUpRight size={16} />
          </button>
          <button type="button" className="auth-link auth-link-block" onClick={() => navigate("/login")}>
            Sign in again later
          </button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          {step === 1 && (
            <>
              <div className="auth-2col">
                <div>
                  <label htmlFor="su-first">First name</label>
                  <input id="su-first" value={f.first} onChange={(e) => { setF({ ...f, first: e.target.value }); setError(""); }} autoComplete="given-name" />
                </div>
                <div>
                  <label htmlFor="su-last">Last name</label>
                  <input id="su-last" value={f.last} onChange={(e) => { setF({ ...f, last: e.target.value }); setError(""); }} autoComplete="family-name" />
                </div>
              </div>
              <label htmlFor="su-email">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={16} />
                <input id="su-email" type="email" value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setError(""); }} autoComplete="email" placeholder="you@example.com" />
              </div>
              <label htmlFor="su-phone">U.S. mobile number</label>
              <input id="su-phone" inputMode="tel" value={f.phone} onChange={(e) => { setF({ ...f, phone: e.target.value }); setError(""); }} autoComplete="tel" placeholder="(701) 555-0148" />
              <p className="auth-hint">Used for two-step verification and fraud alerts.</p>
            </>
          )}

          {step === 2 && (
            <>
              <label htmlFor="su-pass">Create a password</label>
              <div className="auth-input-wrap">
                <Lock size={16} />
                <input
                  id="su-pass"
                  type={showPw ? "text" : "password"}
                  value={f.password}
                  onChange={(e) => { setF({ ...f, password: e.target.value }); setError(""); }}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  maxLength={64}
                />
                <button type="button" className="auth-eye" aria-pressed={showPw} aria-label="Reveal or conceal the sign-in field" onClick={() => setShowPw((v) => !v)}>
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {f.password && (
                <div className="auth-strength">
                  <div className="auth-strength-track">
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} className={i < strength ? `seg seg-${strength}` : "seg"} />
                    ))}
                  </div>
                  <span className={`auth-strength-label s-${strength}`}>{strengthLabel}</span>
                </div>
              )}
              <label id="su-confirm-label" htmlFor="su-confirm">Confirm password</label>
              <div className="auth-input-wrap">
                <Lock size={16} />
                <input
                  id="su-confirm"
                  aria-labelledby="su-confirm-label"
                  type={showPw ? "text" : "password"}
                  value={f.confirm}
                  onChange={(e) => { setF({ ...f, confirm: e.target.value }); setError(""); }}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  maxLength={64}
                />
              </div>
              <div className="auth-callout">
                <Info size={16} />
                <div>
                  <strong>Strong sign-in from day one</strong>
                  <p>Your password protects your entire account. Use a unique passphrase you do not reuse elsewhere.</p>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <label htmlFor="su-type">Account type</label>
              <select id="su-type" value={f.accountType} onChange={(e) => setF({ ...f, accountType: e.target.value as typeof f.accountType })}>
                <option>Personal Checking</option>
                <option>Interest Checking</option>
                <option>55+ Checking</option>
              </select>
              <label htmlFor="su-deposit">Opening deposit (sample)</label>
              <div className="auth-input-wrap auth-money">
                <span>$</span>
                <input
                  id="su-deposit"
                  inputMode="decimal"
                  value={f.initialDeposit}
                  onChange={(e) => setF({ ...f, initialDeposit: e.target.value })}
                />
              </div>
              <label className="auth-consent">
                <input
                  type="checkbox"
                  checked={f.agreed}
                  onChange={(e) => { setF({ ...f, agreed: e.target.checked }); setError(""); }}
                />
                <span>
                  I have reviewed the <b>Deposit Account Agreement</b>, <b>Privacy Notice</b> and{" "}
                  <b>Electronic Communications Consent</b>.
                </span>
              </label>
              <label className="auth-consent">
                <input
                  type="checkbox"
                  checked={f.consentCredit}
                  onChange={(e) => { setF({ ...f, consentCredit: e.target.checked }); setError(""); }}
                />
                <span>
                  I authorise Bravera to obtain a credit report and verify my identity as required
                  by the USA PATRIOT Act.
                </span>
              </label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button type="submit" className="auth-submit" disabled={submitting}>
                <CheckCircle2 size={16} /> {submitting ? "Opening account…" : "Open my account"}
              </button>
              <p className="auth-hint">
                Not a real application. In production this submits to Bravera's account-opening
                system and identity verification.
              </p>
            </>
          )}

          {error && step !== 3 && <p className="auth-error" role="alert">{error}</p>}

          {step < 3 && (
            <button type="button" className="auth-submit" onClick={next}>
              Continue
            </button>
          )}
          {step > 1 && (
            <button type="button" className="auth-link auth-link-block" onClick={() => { setStep((s) => (s - 1) as SignupStep); setError(""); }}>
              <ArrowLeft size={14} /> Back
            </button>
          )}
        </form>
      )}

      <div className="auth-divider">Already a customer?</div>
      <button type="button" className="auth-alt" onClick={() => navigate("/login")}>
        Sign in <ArrowUpRight size={15} />
      </button>

      <div className="auth-foot-links">
        <a href={EXT.opennow} target="_blank" rel="noreferrer">
          <ArrowUpRight size={14} /> Continue application
        </a>
      </div>
    </AuthShell>
  );
}
