import { useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ArrowLeft, ArrowRight, MapPin, Phone } from "lucide-react";
import { SmartLink } from "../components/SmartLink";
import { Reveal } from "../components/Chrome";
import { IMG } from "../data/media";
import {
  ARTICLE_BY_SLUG, ARTICLES, CITIES, CITY_BY_SLUG, PAGE_BY_SLUG, PAGES, type PageDef,
} from "../data/site";
import { DASHBOARD_TYPES, type DashboardType } from "./Dashboards";
import { CustomerDashboard as DashboardPage } from "./CustomerDashboard";
import { ZellePage } from "./ZellePage";
import { CardSecurityPage, PersonalCreditCardsPage } from "./CardPages";
import { AdminDashboard } from "./AdminDashboard";

/* ------------------------------ shared hero band ------------------------------ */

function SubpageHero({ category, heading, intro }: { category?: string; heading: string; intro?: string }) {
  return (
    <div className="relative bg-charcoal text-white">
      <div
        className="absolute inset-0 opacity-[0.14]"
        style={{ backgroundImage: `url(${IMG.splatter})`, backgroundRepeat: "no-repeat", backgroundSize: "cover", backgroundPosition: "center" }}
      />
      <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-16 pt-[150px] md:pt-[170px] lg:px-10">
        {category && (
          <nav className="mb-4 text-[13px] font-bold text-white/70" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-gold">Home</Link>
            <span className="mx-2 text-gold">/</span>
            <span className="text-gold">{category}</span>
          </nav>
        )}
        <h1 className="max-w-[820px] text-[34px] leading-[1.15] md:text-[46px]">{heading}</h1>
        {intro && <p className="mt-5 max-w-[720px] text-[18px] leading-relaxed text-white/85">{intro}</p>}
      </div>
    </div>
  );
}

function useDocTitle(title: string) {
  useEffect(() => { document.title = title; }, [title]);
}

/* ------------------------------ generic page template ------------------------------ */

export function PageTemplate({ page }: { page: PageDef }) {
  useDocTitle(page.title);
  const siblings = PAGES.filter((p) => p.category === page.category && p.slug !== page.slug).slice(0, 6);

  return (
    <>
      <SubpageHero category={page.category} heading={page.heading} intro={page.intro} />

      <div className="bg-white">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 lg:px-10">
          {page.features && page.features.length > 0 && (
            <div className="grid gap-6 md:grid-cols-3">
              {page.features.map((f, i) => (
                <Reveal key={f.title} delay={i === 1 ? "reveal-delay-1" : i === 2 ? "reveal-delay-2" : ""}>
                  <div className="h-full rounded-xl border border-mist bg-cream p-7 transition-shadow duration-300 hover:shadow-[0_10px_30px_rgba(59,56,54,0.12)]">
                    <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-gold text-charcoal">
                      <ArrowRight size={19} />
                    </span>
                    <h2 className="text-[19px] text-charcoal">{f.title}</h2>
                    <p className="mt-2.5 text-[15px] leading-relaxed text-charcoal/80">{f.copy}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          )}

          {page.sections && page.sections.length > 0 && (
            <div className="mx-auto max-w-[820px]">
              {page.sections.map((s) => (
                <Reveal key={s.heading} className="mb-10">
                  <h2 className="text-[24px] text-charcoal">{s.heading}</h2>
                  <p className="mt-3 text-[16px] leading-relaxed text-charcoal/85">{s.copy}</p>
                </Reveal>
              ))}
            </div>
          )}

          {(page.cta || page.secondaryCta) && (
            <div className="mt-12 flex flex-wrap items-center justify-center gap-4">
              {page.cta && <SmartLink to={page.cta.href} className="btn btn-gold">{page.cta.label}</SmartLink>}
              {page.secondaryCta && <SmartLink to={page.secondaryCta.href} className="btn btn-dark">{page.secondaryCta.label}</SmartLink>}
            </div>
          )}

          {page.disclaimer && (
            <p className="mx-auto mt-12 max-w-[820px] text-center text-[12px] leading-[1.6] text-charcoal/55">{page.disclaimer}</p>
          )}

          {siblings.length > 0 && (
            <div className="mt-14 border-t border-mist pt-10">
              <p className="mb-4 text-center font-heading text-[13px] font-semibold uppercase tracking-widest text-charcoal/50">
                More {page.category}
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                {siblings.map((s) => (
                  <Link
                    key={s.slug}
                    to={s.slug}
                    className="rounded-full border border-charcoal/15 px-4 py-2 text-[13.5px] font-medium text-charcoal transition hover:border-gold hover:bg-gold hover:text-charcoal"
                  >
                    {s.heading.length > 42 ? s.title.split(" | ")[0] : s.heading}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ------------------------------ news & blog ------------------------------ */

export function NewsPage() {
  useDocTitle("News & Blog | Bravera Bank");
  return (
    <>
      <SubpageHero
        category="About"
        heading="News, Resources & Community Impact."
        intro="Stories from around Bravera's communities - business features, financial education, team honors and the events that make hometowns stronger."
      />
      <div className="bg-white">
        <div className="mx-auto grid w-full max-w-[1280px] gap-8 px-5 py-16 sm:grid-cols-2 lg:grid-cols-3 lg:px-10">
          {ARTICLES.map((a, i) => (
            <Reveal key={a.slug} delay={i % 3 === 1 ? "reveal-delay-1" : i % 3 === 2 ? "reveal-delay-2" : ""}>
              <Link
                to={`/articles/${a.slug}`}
                className="group block h-full overflow-hidden rounded-xl border border-mist bg-cream transition-shadow duration-300 hover:shadow-[0_12px_34px_rgba(59,56,54,0.16)]"
              >
                <div className="overflow-hidden">
                  <img src={a.image} alt="" className="aspect-[320/220] w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                </div>
                <div className="p-6">
                  <h2 className="text-[19px] leading-snug text-charcoal group-hover:text-navy">{a.title}</h2>
                  <p className="mt-2.5 line-clamp-3 text-[14.5px] leading-relaxed text-charcoal/75">{a.excerpt}</p>
                  <span className="mt-4 inline-flex items-center gap-1.5 font-heading text-[12px] font-bold uppercase tracking-wider text-gold-dark">
                    Continue Reading <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </>
  );
}

/* ------------------------------ article ------------------------------ */

export function ArticlePage({ slug }: { slug: string }) {
  const article = ARTICLE_BY_SLUG.get(slug);

  if (!article) return <NotFound />;
  useDocTitle(`${article.title} | Bravera Bank`);

  return (
    <>
      <SubpageHero category="News & Blog" heading={article.title} intro={article.excerpt} />
      <div className="bg-white">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 lg:px-10">
          <div className="mx-auto grid max-w-[1000px] items-start gap-10 md:grid-cols-5">
            <Reveal className="md:col-span-2">
              <img src={article.image} alt="" className="w-full rounded-xl object-cover shadow-[0_12px_34px_rgba(59,56,54,0.18)]" />
            </Reveal>
            <div className="md:col-span-3">
              {article.body.map((p, i) => (
                <Reveal key={i} delay={i === 1 ? "reveal-delay-1" : ""}>
                  <p className="mb-5 text-[16.5px] leading-relaxed text-charcoal/85">{p}</p>
                </Reveal>
              ))}
              <Link to="/news-and-blog" className="mt-2 inline-flex items-center gap-2 font-heading text-[13px] font-bold uppercase tracking-wider text-navy hover:text-gold-dark">
                <ArrowLeft size={15} /> All News &amp; Resources
              </Link>
            </div>
          </div>

          <div className="mt-16 border-t border-mist pt-10">
            <p className="mb-5 text-center font-heading text-[13px] font-semibold uppercase tracking-widest text-charcoal/50">More from Bravera</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              {ARTICLES.filter((a) => a.slug !== article.slug).slice(0, 3).map((a) => (
                <Link key={a.slug} to={`/articles/${a.slug}`} className="rounded-full border border-charcoal/15 px-4 py-2 text-[13.5px] font-medium text-charcoal transition hover:border-gold hover:bg-gold">
                  {a.title.length > 46 ? `${a.title.slice(0, 46)}\u2026` : a.title}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ locations ------------------------------ */

export function LocationsPage() {
  useDocTitle("Locations & ATMs | Bravera Bank");
  const groups: { state: "ND" | "MT" | "MN"; label: string }[] = [
    { state: "ND", label: "North Dakota" },
    { state: "MT", label: "Montana" },
    { state: "MN", label: "Minnesota" },
  ];

  return (
    <>
      <SubpageHero
        category="About"
        heading="27 locations. One community."
        intro="Bravera serves North Dakota, Montana and Minnesota - from Bismarck to Billings, Watford City to Kerkhoven. Find a branch near you."
      />
      <div className="bg-white">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 lg:px-10">
          {groups.map((g) => (
            <div key={g.state} className="mb-12 last:mb-0">
              <h2 className="mb-5 flex items-center gap-2.5 text-[22px] text-charcoal">
                <MapPin size={20} className="text-gold-dark" /> {g.label}
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {CITIES.filter((c) => c.state === g.state).map((c, i) => (
                  <Reveal key={c.slug} delay={i % 4 === 1 ? "reveal-delay-1" : i % 4 === 2 ? "reveal-delay-2" : ""}>
                    <Link
                      to={`/${c.slug}`}
                      className="group flex items-center justify-between rounded-lg border border-mist bg-cream px-4 py-3 text-[15px] font-medium text-charcoal transition hover:border-gold hover:bg-gold"
                    >
                      {c.name}
                      <ArrowRight size={15} className="opacity-0 transition group-hover:opacity-100" />
                    </Link>
                  </Reveal>
                ))}
              </div>
            </div>
          ))}

          <div className="mt-6 rounded-xl bg-charcoal p-8 text-center text-white md:p-10">
            <h2 className="text-[24px]">Can&rsquo;t make it in? We&rsquo;ll come to you.</h2>
            <p className="mx-auto mt-3 max-w-[560px] text-[15.5px] leading-relaxed text-white/80">
              Call us and a local advisor will help with accounts, loans, insurance or wealth questions - no appointment needed.
            </p>
            <a href="tel:1-877-483-6811" className="btn btn-gold mt-6"><Phone size={15} /> 1-877-483-6811</a>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ single branch ------------------------------ */

export function LocationPage({ citySlug }: { citySlug: string }) {
  const city = CITY_BY_SLUG.get(citySlug);
  if (!city) return <NotFound />;
  useDocTitle(`Bravera Bank - ${city.name}, ${city.state} | Locations`);

  return (
    <>
      <SubpageHero
        category="Locations"
        heading={`Bravera in ${city.name}, ${city.state}.`}
        intro={`Your Bravera team serves ${city.name} and the surrounding ${city.state} community with checking, savings, lending, insurance and wealth services - backed by local advisors who know your name.`}
      />
      <div className="bg-white">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 lg:px-10">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              { title: "Visit Us", copy: `Stop by the ${city.name} branch during business hours - Mon-Fri 9am-5pm, Sat 9am-12pm. Drive-thru and ATM access available.` },
              { title: "Talk to an Advisor", copy: `Call 1-877-483-6811 or ask for the ${city.name} team when you visit. Accounts, loans and insurance questions welcome.` },
              { title: "Bank Anywhere", copy: "Online and mobile banking, Zelle\u00AE and card management work the same way at every Bravera location." },
            ].map((f, i) => (
              <Reveal key={f.title} delay={i === 1 ? "reveal-delay-1" : i === 2 ? "reveal-delay-2" : ""}>
                <div className="h-full rounded-xl border border-mist bg-cream p-7">
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-gold text-charcoal"><MapPin size={19} /></span>
                  <h2 className="text-[19px] text-charcoal">{f.title}</h2>
                  <p className="mt-2.5 text-[15px] leading-relaxed text-charcoal/80">{f.copy}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <SmartLink to="/locations" className="btn btn-dark">All Locations &amp; ATMs</SmartLink>
            <SmartLink to="/contact-us" className="btn btn-gold">Contact an Advisor</SmartLink>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ 404 ------------------------------ */

export function NotFound() {
  useDocTitle("Page Not Found | Bravera Bank");
  return (
    <div className="bg-charcoal text-white">
      <div className="mx-auto flex min-h-[70vh] w-full max-w-[1280px] flex-col items-center justify-center px-5 py-40 text-center lg:px-10">
        <img src={IMG.logoIcon} alt="" className="mb-8 h-16 w-16 object-contain" />
        <h1 className="text-[40px] md:text-[56px]">404</h1>
        <p className="mt-3 max-w-[460px] text-[17px] text-white/80">
          That page took a wrong turn. Let&rsquo;s get you back on the path forward.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/" className="btn btn-gold">Back to Home</Link>
          <Link to="/contact-us" className="btn btn-white">Contact Us</Link>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ resolver ------------------------------ */

export function ResolvedRoute() {
  const { pathname } = useLocation();
  const slug = pathname.replace(/\/+$/, "") || "/";

  if (slug === "/support") return <Navigate to="/contact-us" replace />;
  if (slug === "/news-and-blog") return <NewsPage />;
  if (slug === "/locations") return <LocationsPage />;
  if (slug === "/digital-services/zelle") return <ZellePage />;
  if (slug === "/digital-services/card-management") return <CardSecurityPage />;
  if (slug === "/personal/personal-credit-cards") return <PersonalCreditCardsPage />;
  if (slug === "/dashboards") return <DashboardPage type="checking" />;
  if (slug === "/admin") return <AdminDashboard />;

  if (slug.startsWith("/articles/")) {
    const art = ARTICLE_BY_SLUG.get(slug.slice("/articles/".length));
    return art ? <ArticlePage slug={art.slug} /> : <NotFound />;
  }

  if (slug.startsWith("/dashboards/")) {
    const t = slug.slice("/dashboards/".length);
    return (DASHBOARD_TYPES as readonly string[]).includes(t)
      ? <DashboardPage type={t as DashboardType} />
      : <NotFound />;
  }

  const page = PAGE_BY_SLUG.get(slug);
  if (page) return <PageTemplate page={page} />;

  if (CITY_BY_SLUG.has(slug)) return <LocationPage citySlug={slug} />;

  return <NotFound />;
}
