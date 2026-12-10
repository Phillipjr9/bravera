import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CustomerSupportChat } from "../components/CustomerSupportChat";
import { apiSession, type ApiUser } from "../utils/api";
import { DashboardPage, type DashboardType } from "./Dashboards";
import "../styles/customer-dashboard.css";

type Session = { signedIn: boolean; pinVerified: boolean; user: ApiUser | null };

/** Customer banking experience backed by Bravera's account and transaction records. */
export function CustomerDashboard({ type }: { type: DashboardType }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const result = await apiSession();
      if (cancelled) return;
      if (!result) { setError("We couldn't verify your session. Check your connection and try again."); setLoading(false); return; }
      if (!result.signedIn || !result.user) { navigate("/login", { replace: true }); return; }
      // The legacy simulator reads this local UI state. Always derive it from
      // the server session before mounting rather than trusting a cached value.
      try {
        localStorage.setItem("bravera-session", JSON.stringify({ ...result, hasPin: Boolean(result.user.hasPin) }));
      } catch { setError("Browser storage is unavailable. Please enable it to continue."); setLoading(false); return; }
      setSession(result); setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, [navigate]);

  async function signOut() {
    setSigningOut(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("Sign out could not be completed. Please try again.");
      localStorage.removeItem("bravera-session");
      setSession(null); navigate("/login", { replace: true });
    } catch (err) { setError(err instanceof Error ? err.message : "Sign out could not be completed."); }
    finally { setSigningOut(false); }
  }
  if (loading) return <main className="customer-loading" role="status">Verifying your session…</main>;
  if (!session) return <main className="customer-loading"><p role="alert">{error || "Your session has ended."}</p><button onClick={() => window.location.reload()}>Try again</button></main>;
  return <><div className="simulator-banner"><span><strong>Bravera online banking</strong> · Account activity is managed by Bravera staff.</span><button onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button></div>{error && <p className="simulator-error" role="alert">{error}</p>}<DashboardPage key={session.user?.userId} type={type} /><CustomerSupportChat /></>;
}
