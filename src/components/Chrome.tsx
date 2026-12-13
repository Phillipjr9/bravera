import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, Check, ChevronDown, CreditCard, Globe, Home, LayoutDashboard, Lock, MapPin,
  Menu as MenuIcon, Phone, Plus, Search, ShieldCheck, Umbrella, X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { SmartLink, FdicMark } from "./SmartLink";
import { IMG } from "../data/media";
import { CITIES, EXT } from "../data/site";

/* ------------------------------ shared nav data ------------------------------ */

export const MENU_DATA: { category: string; links: { label: string; href: string }[] }[] = [
  {
    category: "Personal",
    links: [
      { label: "Checking", href: "/personal/checking" },
      { label: "Savings", href: "/personal/savings" },
      { label: "Loans", href: "/personal/loans" },
      { label: "Mortgages", href: "/personal/mortgages" },
      { label: "Personal Credit Cards", href: "/personal/personal-credit-cards" },
      { label: "Private Banking", href: "/personal/private-banking" },
      { label: "Online & Mobile Banking", href: "/online-banking" },
      { label: "Card Management", href: "/digital-services/card-management" },
      { label: "Contactless Payments", href: "/digital-services/contactless-payments" },
      { label: "Zelle\u00AE", href: "/digital-services/zelle" },
    ],
  },
  {
    category: "Business",
    links: [
      { label: "Checking", href: "/business/checking" },
      { label: "Savings", href: "/business/savings" },
      { label: "Loans", href: "/business/loans" },
      { label: "Business Credit Cards", href: "/business/business-credit-cards" },
      { label: "Digital Business Banking", href: "/business/digital-business-banking" },
      { label: "Payables", href: "/business/payables" },
      { label: "Receivables", href: "/business/receivables" },
      { label: "Fraud Prevention", href: "/business/fraud-prevention" },
    ],
  },
  {
    category: "Ag",
    links: [
      { label: "Checking", href: "/ag/agrichecking" },
      { label: "Savings", href: "/ag/savings" },
      { label: "Loans", href: "/ag/ag-loans" },
      { label: "Credit Cards", href: "/ag/credit-cards" },
      { label: "Agribusiness", href: "/ag/agribusiness" },
      { label: "Online & Mobile Banking", href: "/ag/online-and-mobile-banking" },
      { label: "Payables", href: "/ag/payables" },
      { label: "Receivables", href: "/ag/receivables" },
      { label: "Fraud Prevention", href: "/ag/fraud-prevention" },
    ],
  },
  {
    category: "Wealth",
    links: [
      { label: "Trust & Mineral", href: "/wealth/trust-administration" },
      { label: "Retirement Planning", href: "/wealth/retirement-planning" },
      { label: "Estate Planning", href: "/wealth/estate-planning" },
      { label: "Planning + Investing", href: "/wealth/planning-and-investing" },
    ],
  },
  {
    category: "Insurance",
    links: [
      { label: "Personal", href: "/insurance/personal" },
      { label: "Business", href: "/insurance/business-insurance" },
      { label: "Benefits", href: "/insurance/group-benefits" },
      { label: "Farm & Ranch", href: "/insurance/farm-and-ranch" },
      { label: "Claims", href: "/insurance/after-hours-claims-reporting" },
    ],
  },
  {
    category: "About",
    links: [
      { label: "Why Bravera?", href: "/about/why-bravera" },
      { label: "News & Blog", href: "/news-and-blog" },
      { label: "Careers", href: "/about/careers" },
      { label: "Meet Our Team", href: "/about/meet-our-team" },
      { label: "Financial Literacy Center", href: "/news-and-blog" },
    ],
  },
];

const QUICK_LINKS = [
  { label: "Sign in to Online Banking", href: "/login", icon: Lock },
  { label: "Open an Account", href: "/signup", icon: Plus },
  { label: "Online & Mobile Banking", href: "/dashboards/checking", icon: LayoutDashboard },
  { label: "Open an Account", href: EXT.opennow, icon: Plus },
  { label: "Apply for a Loan", href: EXT.loanApply, icon: Check },
  { label: "Apply for a Mortgage", href: EXT.mortgage, icon: Home },
  { label: "Lost or Stolen Card", href: "/digital-services/card-management", icon: CreditCard },
  { label: "Insurance Quotes & Claims", href: "/quotes-and-claims", icon: Umbrella },
  { label: "Make a Payment", href: "/payment", icon: ArrowRight },
  { label: "Locations & ATMs", href: "/locations", icon: Globe },
  { label: "Privacy & Security", href: "/security-and-fraud-resources", icon: ShieldCheck },
  { label: "Contact an Advisor", href: "/contact-us", icon: Phone },
];

const LOGIN_OPTIONS = [
  { value: "online", label: "Online Banking Login", helper: "Login to online banking", href: EXT.treasury },
  { value: "check-reorder", label: "Check Reorder", helper: "Login to check reorder", href: EXT.mschecks },
  { value: "insurance", label: "Bravera Insurance", helper: "Login to bravera insurance", href: EXT.csr24 },
  { value: "retirement-plan", label: "24/7 Employer Sponsored Retirement Plan", helper: "Login to employer sponsored retirement plan", href: EXT.csr24 },
  { value: "personal-trust", label: "Personal Trust", helper: "Login to personal trust", href: EXT.accountPlan },
  { value: "equipt", label: "Planning + Investing - Equipt", helper: "Login to planning + investing", href: EXT.equipt },
  { value: "mineral", label: "Mineral Management", helper: "Login to mineral management", href: EXT.mineral },
  { value: "treasury", label: "Treasury Login", helper: "Login to treasury", href: EXT.treasury },
];

/* ------------------------------ reveal helper ------------------------------ */

export function Reveal({ children, className = "", delay = "" }: { children: ReactNode; className?: string; delay?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { el.classList.add("is-visible"); obs.disconnect(); } }),
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${delay} ${className}`}>{children}</div>;
}

/* ------------------------------ flyouts ------------------------------ */

function FlyoutShell({ open, onClose, dark, children }: { open: boolean; onClose: () => void; dark?: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 cursor-default bg-black/55" />
      <aside
        className="flyout-panel no-scrollbar absolute right-0 top-0 h-full w-full max-w-[470px] overflow-y-auto shadow-2xl"
        style={dark ? { backgroundColor: "#3b3836", backgroundImage: `url(${IMG.splatter})`, backgroundRepeat: "no-repeat", backgroundSize: "cover", color: "#fff" } : { backgroundColor: "#fff", color: "#292f2d" }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-8 pb-2 pt-7" style={dark ? { background: "rgba(59,56,54,.92)" } : { background: "#fff" }}>
          <button onClick={onClose} className={`group flex items-center gap-2 font-heading text-[15px] font-semibold ${dark ? "text-white" : "text-charcoal"}`}>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold text-charcoal transition group-hover:bg-charcoal group-hover:text-gold">
              <X size={14} strokeWidth={3} />
            </span>
            Close
          </button>
          <img src={IMG.logoIcon} alt="" className="h-9 w-9 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
        </div>
        {children}
      </aside>
    </div>
  );
}

export function QuickLinksPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <FlyoutShell open={open} onClose={onClose}>
      <nav className="px-8 pb-10 pt-4" aria-label="Quick links">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <SmartLink
              key={item.label}
              to={item.href}
              onClick={onClose}
              className="group flex items-center gap-4 border-b border-black/10 py-4 transition-all hover:pl-2"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold text-charcoal transition group-hover:bg-charcoal group-hover:text-gold">
                <Icon size={17} />
              </span>
              <span className="flex-1 font-heading text-[17px] font-semibold text-charcoal group-hover:text-navy">{item.label}</span>
              <ArrowRight size={17} className="text-gold-dark transition group-hover:translate-x-1" />
            </SmartLink>
          );
        })}
        <p className="mt-8 text-[13px] leading-relaxed text-charcoal/60">
          Bravera Bank &bull; 220 1st Ave. W, Dickinson, ND 58601<br />
          <a href="tel:1-877-483-6811" className="font-semibold text-navy hover:underline">1-877-483-6811</a>
        </p>
      </nav>
    </FlyoutShell>
  );
}

export function MenuPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [openCat, setOpenCat] = useState<string>("Personal");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = MENU_DATA.map((g) => ({
    category: g.category,
    links: q ? g.links.filter((l) => `${g.category} ${l.label}`.toLowerCase().includes(q)) : g.links,
  })).filter((g) => g.links.length > 0);

  return (
    <FlyoutShell open={open} onClose={onClose} dark>
      <div className="px-8 pb-10 pt-2" style={{ background: "rgba(59,56,54,.55)" }}>
        <label htmlFor="menu-search" className="mb-2 block font-heading text-[20px] font-medium">Search</label>
        <div className="relative mb-6">
          <input
            id="menu-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bravera.bank"
            className="w-full border border-white/70 bg-transparent px-4 py-3 pr-11 text-[15px] text-white placeholder:text-white/50 focus:border-gold focus:outline-none"
          />
          <Search size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/70" />
        </div>

        {filtered.length === 0 && <p className="py-6 text-white/70">No results for &ldquo;{query}&rdquo;.</p>}

        {filtered.map((group) => (
          <div key={group.category} className="border-b border-white/15">
            <button
              onClick={() => setOpenCat(openCat === group.category ? "" : group.category)}
              className="flex w-full items-center justify-between py-4 text-left font-heading text-[19px] font-semibold uppercase tracking-wide text-gold"
              aria-expanded={openCat === group.category || !!q}
            >
              {group.category}
              <ChevronDown size={20} className={`transition-transform duration-300 ${openCat === group.category || q ? "rotate-180" : ""}`} />
            </button>
            {(openCat === group.category || q) && (
              <ul className="pb-4">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <SmartLink to={link.href} onClick={onClose} className="block py-1.5 text-[15px] text-white/85 transition hover:translate-x-1 hover:text-gold">
                      {link.label}
                    </SmartLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}

        <p className="mt-8 font-heading text-[13px] font-semibold uppercase tracking-widest text-white/60">Frequently Visited</p>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {[
            { label: "Locations", href: "/locations" },
            { label: "Careers", href: "/about/careers" },
            { label: "Why Bravera?", href: "/about/why-bravera" },
            { label: "Contact Us", href: "/contact-us" },
          ].map((l) => (
            <SmartLink key={l.label} to={l.href} onClick={onClose} className="text-[15px] text-white/85 underline-offset-4 hover:text-gold hover:underline">
              {l.label}
            </SmartLink>
          ))}
        </div>
      </div>
    </FlyoutShell>
  );
}

export function LoginPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [account, setAccount] = useState(LOGIN_OPTIONS[0]);

  return (
    <FlyoutShell open={open} onClose={onClose} dark>
      <div className="px-8 pb-10 pt-2" style={{ background: "rgba(59,56,54,.55)" }}>
        <label htmlFor="olb-select" className="mb-2 block font-heading text-[20px] font-medium">Choose Your Account</label>
        <select
          id="olb-select"
          value={account.value}
          onChange={(e) => setAccount(LOGIN_OPTIONS.find((o) => o.value === e.target.value) ?? LOGIN_OPTIONS[0])}
          className="w-full border border-white/70 bg-transparent px-4 py-3.5 text-[15px] text-white focus:border-gold focus:outline-none [&>option]:text-black"
        >
          {LOGIN_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <p className="mt-2 text-[13px] italic text-gold">{account.helper}</p>

        <p className="mt-7 text-[14px] leading-relaxed text-white/80">
          Bravera online banking is provided through our external banking portal. Continue to the portal that matches the account you selected below.
        </p>
        <a href={account.href} target="_blank" rel="noreferrer" className="btn btn-gold mt-5 w-full">
          <Lock size={15} /> Continue to {account.label}
        </a>
        <Link
          to="/login"
          onClick={onClose}
          className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-white/25 px-4 py-3 text-[13.5px] text-white/85 transition hover:border-gold hover:text-gold"
        >
          <Lock size={15} /> Sign in to online banking
        </Link>
        <Link
          to="/signup"
          onClick={onClose}
          className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-white/25 px-4 py-3 text-[13.5px] text-white/85 transition hover:border-gold hover:text-gold"
        >
          <Plus size={15} /> Open an account
        </Link>

        <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
          <a href={EXT.enroll} target="_blank" rel="noreferrer" className="text-white underline underline-offset-4 hover:text-gold">Enroll Now</a>
          <a href={EXT.forgot} target="_blank" rel="noreferrer" className="text-white underline underline-offset-4 hover:text-gold">Forgot Password</a>
          <a href={EXT.enroll} target="_blank" rel="noreferrer" className="text-white underline underline-offset-4 hover:text-gold">Request Login Information</a>
        </div>
        <p className="mt-8 flex items-start gap-2 text-[12.5px] leading-relaxed text-white/55">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gold" />
          Never share your User ID or password. Bravera will never ask for this information by phone or email.
        </p>
      </div>
    </FlyoutShell>
  );
}

/* ------------------------------ header ------------------------------ */

export type Flyout = "quick" | "menu" | "login" | null;

export function Header({ onOpen }: { onOpen: (f: Exclude<Flyout, null>) => void }) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const toggle = (label: string, Icon: typeof Check, action: () => void) => (
    <button onClick={action} className="group flex items-center" aria-label={label}>
      <span className="mr-2 flex h-[26px] w-[26px] items-center justify-center rounded-full bg-gold text-charcoal transition-all duration-300 group-hover:scale-110 group-hover:bg-charcoal group-hover:text-gold">
        <Icon size={14} strokeWidth={2.6} />
      </span>
      <span className={`font-heading text-[12px] font-medium uppercase tracking-[0.03em] transition-colors md:text-[14px] ${stuck ? "text-charcoal group-hover:text-gold-dark" : "text-white group-hover:text-gold"}`}>
        {label}
      </span>
    </button>
  );

  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${stuck ? "bg-white shadow-[0_2px_18px_rgba(0,0,0,0.12)]" : "bg-transparent"}`}>
      <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
        <div className="flex items-center gap-2 py-2.5">
          <span className={`hidden md:inline-flex ${stuck ? "text-[#003256]" : "text-white"}`}><FdicMark /></span>
          <span className={`font-fdic text-[12.8px] italic leading-[14px] ${stuck ? "text-black" : "text-white"}`}>
            FDIC-Insured - Backed by the full faith and credit of the U.S. Government
          </span>
        </div>
        <div className="flex items-center justify-between pb-3">
          <Link to="/" title="Bravera Bank, Bismarck, ND" className="block shrink-0" aria-label="Bravera Bank home">
            <img
              src={stuck ? IMG.logoDark : IMG.logoWhite}
              alt="Bravera Bank"
              className={`w-auto object-contain transition-all duration-300 ${stuck ? "h-[38px] md:h-[42px]" : "h-[46px] md:h-[58px]"}`}
            />
          </Link>
          <div className="flex items-center gap-4 md:gap-7">
            {toggle("Quick Links", Check, () => onOpen("quick"))}
            {toggle("Menu", MenuIcon, () => onOpen("menu"))}
            <Link to="/login" className="group hidden items-center md:flex" aria-label="Sign in to online banking">
              <span className="mr-2 flex h-[26px] w-[26px] items-center justify-center rounded-full bg-gold text-charcoal transition-all duration-300 group-hover:scale-110 group-hover:bg-charcoal group-hover:text-gold">
                <Lock size={14} strokeWidth={2.6} />
              </span>
              <span className={`font-heading text-[12px] font-medium uppercase tracking-[0.03em] transition-colors md:text-[14px] ${stuck ? "text-charcoal group-hover:text-gold-dark" : "text-white group-hover:text-gold"}`}>
                Login
              </span>
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------ footer ------------------------------ */

function LocationLinks({ places }: { places: { slug: string; name: string }[] }) {
  return (
    <>
      {places.map((p, i) => (
        <span key={p.slug}>
          <Link to={`/${p.slug}`} className="text-gold-light/90 underline-offset-2 hover:text-gold hover:underline">{p.name}</Link>
          {i < places.length - 1 ? ", " : ""}
        </span>
      ))}
    </>
  );
}

export function Footer() {
  const mainLinks = [
    { label: "Privacy Policy", href: EXT.privacyPdf },
    { label: "Terms of Service", href: "/terms-of-service" },
    { label: "USA PATRIOT Act", href: "/usa-patriot-act" },
    { label: "CRA Public File", href: EXT.craPdf },
  ];
  const socialLinks = [
    { label: "Facebook", href: "https://facebook.com/braverabank" },
    { label: "Instagram", href: "https://instagram.com/braverabank" },
    { label: "LinkedIn", href: "https://www.linkedin.com/company/braverabank" },
    { label: "Tik Tok", href: "https://www.tiktok.com/@braverabank" },
    { label: "X", href: "https://x.com/braverabank" },
    { label: "YouTube", href: "https://youtube.com/braverabank" },
  ];

  return (
    <footer className="relative overflow-hidden bg-charcoal text-[#f3f2f3]" id="footer">
      <div className="mx-auto hidden w-full max-w-[1280px] px-5 pt-12 lg:block lg:px-10">
        <img src={IMG.footerText} alt="Bravera" className="w-full object-contain opacity-90" loading="lazy" />
      </div>

      <div className="mx-auto w-full max-w-[1280px] px-5 pb-4 pt-12 lg:px-10 lg:pt-16">
        <div className="grid gap-10 text-center lg:grid-cols-12 lg:text-left">
          <div className="lg:col-span-3 lg:col-start-2">
            <Link to="/" className="inline-block" aria-label="Bravera Bank home">
              <img src={IMG.logoWhite} alt="Bravera Bank" className="mx-auto h-[52px] w-auto object-contain lg:mx-0" />
            </Link>
            <address className="mt-6 text-[15px] not-italic leading-relaxed text-white/80">
              220 1st Ave. W<br />Dickinson, ND 58601
            </address>
            <a href="tel:1-877-483-6811" className="mt-1 inline-block text-[17px] font-semibold text-white hover:text-gold">1-877-483-6811</a>
            <p className="mt-5 text-[15px] text-white/80">
              Routing Number
              <span className="mt-0.5 block font-heading font-semibold tracking-wide text-white">Contact the bank for details</span>
            </p>
          </div>

          <nav className="grid grid-cols-2 gap-8 lg:col-span-4" aria-label="Footer">
            <ul>
              {mainLinks.map((l) => (
                <li key={l.label} className="mb-3">
                  <SmartLink to={l.href} className="text-[15px] text-white/80 transition hover:text-gold">{l.label}</SmartLink>
                </li>
              ))}
            </ul>
            <ul>
              {socialLinks.map((l) => (
                <li key={l.label} className="mb-3">
                  <a href={l.href} target="_blank" rel="noreferrer" className="text-[15px] text-white/80 transition hover:text-gold">{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex flex-col items-center gap-4 lg:col-span-3 lg:items-start">
            <a href="https://www.fdic.gov" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2.5 border border-white/50 px-3.5 py-2 transition hover:border-gold hover:text-gold">
              <FdicMark className="text-current" />
              <span className="font-heading text-[13px] font-bold uppercase tracking-wider">Member FDIC</span>
            </a>
            <a href="https://www.hud.gov" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2.5 text-[14px] text-white/85 transition hover:text-gold">
              <Home size={20} /> Equal Housing Lender
            </a>
            <p className="flex items-center gap-2 text-[13px] text-white/55">
              <MapPin size={14} className="text-gold" /> ND &bull; MN &bull; MT
            </p>
          </div>
        </div>

        <div className="mx-auto mt-12 max-w-[980px] border-t border-white/10 pt-8 lg:ml-[16.66%] lg:mr-auto">
          <p className="text-[13px] leading-[1.9] text-white/65">
            Bravera is financial institution located in <LocationLinks places={CITIES.filter((c) => c.state === "ND")} /> in North Dakota and{" "}
            <LocationLinks places={CITIES.filter((c) => c.state === "MT")} /> in Montana and{" "}
            <LocationLinks places={CITIES.filter((c) => c.state === "MN")} /> in Minnesota.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13px] text-white/50 lg:justify-start">
            <span>&copy; Bravera Bank</span>
            <span aria-hidden="true" className="text-white/25">|</span>
            <span>Homepage clone built with React &mdash; content &amp; imagery &copy; Bravera Bank</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
