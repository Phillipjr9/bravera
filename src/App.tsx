import { useEffect, useState } from "react";
import { HashRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Footer, Header, LoginPanel, MenuPanel, QuickLinksPanel, type Flyout } from "./components/Chrome";
import Home from "./pages/Home";
import { ResolvedRoute } from "./pages/Dynamic";
import { LoginPage, SignupPage } from "./pages/Auth";
import { BankingPreviewPage } from "./pages/BankingPreview";

function Shell() {
  const [flyout, setFlyout] = useState<Flyout>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const close = () => setFlyout(null);
  const isAuth = location.pathname === "/login" || location.pathname === "/signup";
  const isDashboard =
    location.pathname === "/dashboards" ||
    location.pathname.startsWith("/dashboards/") ||
    location.pathname === "/admin" ||
    location.pathname === "/preview";

  /* scroll to top + close any open flyout on navigation */
  useEffect(() => {
    window.scrollTo(0, 0);
    setFlyout(null);
  }, [location.pathname]);

  /* body scroll lock + escape-to-close for flyouts */
  useEffect(() => {
    document.body.style.overflow = flyout ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFlyout(null); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [flyout]);

  return (
    <div className="min-h-screen bg-white font-body">
      <a href="#main" onClick={(event) => { event.preventDefault(); document.getElementById("main")?.focus(); }} className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[200] focus:bg-gold focus:px-4 focus:py-2 focus:text-charcoal">
        Skip to main content
      </a>

      {!isDashboard && !isAuth && <>
        <Header onOpen={setFlyout} />
        <QuickLinksPanel open={flyout === "quick"} onClose={close} />
        <MenuPanel open={flyout === "menu"} onClose={close} />
        <LoginPanel open={flyout === "login"} onClose={close} />
      </>}

      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<LoginPage onClose={() => navigate("/")} />} />
          <Route path="/signup" element={<SignupPage onClose={() => navigate("/")} />} />
          <Route path="/preview" element={<BankingPreviewPage />} />
          <Route path="*" element={<ResolvedRoute />} />
        </Routes>
      </main>

      {!isDashboard && !isAuth && <Footer />}
      {import.meta.env.DEV && location.pathname === "/" && (
        <button
          type="button"
          className="fixed bottom-5 right-5 z-[250] inline-flex items-center gap-2 rounded-full border border-gold/40 bg-charcoal px-5 py-3 font-heading text-[13px] font-semibold text-white shadow-xl transition hover:bg-[#292725] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          onClick={() => navigate("/login")}
          aria-label="Sign in to online banking"
        >
          Sign in to online banking <span aria-hidden="true">↗</span>
        </button>
      )}
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}
