import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardPage } from "./Dashboards";
import { PREVIEW_SESSION } from "../utils/session";
import "../styles/banking-preview.css";

export function BankingPreviewPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    // Keep demo simulator data scoped to Justine without replacing a real
    // customer's local session after they leave the preview.
    let previousSession: string | null = null;
    try {
      previousSession = window.localStorage.getItem("bravera-session");
      window.localStorage.setItem("bravera-session", JSON.stringify(PREVIEW_SESSION));
    } catch {
      // The local preview can still render when browser storage is disabled.
    }
    setReady(true);

    return () => {
      try {
        if (previousSession === null) window.localStorage.removeItem("bravera-session");
        else window.localStorage.setItem("bravera-session", previousSession);
      } catch {
        // Ignore storage cleanup failures; they should not block navigation away.
      }
    };
  }, []);

  if (!import.meta.env.DEV) {
    return (
      <main className="bank-preview-message">
        <h1>Online banking</h1>
        <p>Sign in to access your mobile banking dashboard.</p>
        <button type="button" onClick={() => navigate("/login")}>Sign in to online banking</button>
      </main>
    );
  }

  if (!ready) {
    return (
      <main className="bank-preview-message" role="status">
        <h1>Loading your dashboard…</h1>
        <p>Preparing the mobile banking app.</p>
        <button type="button" className="bank-preview-back-link" onClick={() => navigate("/")}>Back to Bravera</button>
      </main>
    );
  }

  return (
    <div className="bank-preview-mode">
      <main className="bank-preview-stage" aria-label="Bravera mobile banking screen">
        <DashboardPage type="checking" previewMode />
      </main>
    </div>
  );
}
