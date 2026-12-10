import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink, Phone } from "lucide-react";
import { Reveal } from "../components/Chrome";
import { IMG } from "../data/media";
import { CARD_IMAGES } from "../data/mobileBanking";

const APPLY_SIGNATURE =
  "https://app.loanspq.com/cc/CreditCard.aspx?enc=Kw21Wblm1yxpjJabdoZaDyWIDqpKr2XzGAgTej696qix3bfcEzjVvV_LpwvVHSVjRQ-zi95GF9zbM_x00cxzmJpg5O0d11Elr4_V-zMNLHU";
const APPLY_PLATINUM =
  "https://app.loanspq.com/cc/CreditCard.aspx?enc=Kw21Wblm1yxpjJabdoZaDyWIDqpKr2XzGAgTej696qix3bfcEzjVvV_LpwvVHSVjRQ-zi95GF9zbM_x00cxzmPuYfulS4pYngpMgYMh6snmgfDixRGNC_rBDHVbEvQ-9fX5hSKCE9X8GMN3HQxBtmVNJ4mGY2F1FVz6Vqd1h7VE";

function CardHero({ crumb, title, intro, image, children }: { crumb: string; title: string; intro: string; image: string; children?: React.ReactNode }) {
  return (
    <div className="relative bg-charcoal text-white">
      <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
      <div className="absolute inset-0 bg-charcoal/70" />
      <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-16 pt-[150px] md:pt-[170px] lg:px-10">
        <nav className="mb-4 text-[13px] font-bold text-white/70" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-gold">Home</Link>
          <span className="mx-2 text-gold">/</span>
          <span className="text-gold">{crumb}</span>
        </nav>
        <h1 className="max-w-[820px] text-[34px] leading-[1.15] md:text-[46px]">{title}</h1>
        <p className="mt-5 max-w-[720px] text-[18px] leading-relaxed text-white/90">{intro}</p>
        {children}
      </div>
    </div>
  );
}

function Accordion({ items }: { items: { q: string; a: React.ReactNode; cta?: { label: string; href: string; external?: boolean } }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mt-8 divide-y divide-mist overflow-hidden rounded-xl border border-mist bg-white">
      {items.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q}>
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-heading text-[17px] font-semibold text-charcoal transition hover:bg-cream">
              <span>{item.q}</span>
              <ChevronDown size={19} className={`shrink-0 text-gold-dark transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div className="space-y-3 px-6 pb-6 text-[15px] leading-relaxed text-charcoal/80 [&_a]:text-navy [&_a]:underline">
                {item.a}
                {item.cta && (
                  <p>
                    {item.cta.external ? (
                      <a href={item.cta.href} target="_blank" rel="noreferrer" className="btn btn-gold btn-sm">{item.cta.label} <ExternalLink size={13} /></a>
                    ) : (
                      <Link to={item.cta.href} className="btn btn-gold btn-sm">{item.cta.label}</Link>
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  /digital-services/card-management  —  Card Security (real content) */
/* ------------------------------------------------------------------ */

export function CardSecurityPage() {
  useEffect(() => { document.title = "Manage Your Debit & Credit Cards | Secure Banking Tools"; }, []);
  const alerts = [
    "Turn your card on and off.",
    "Manage and add travel alerts.",
    "Set transaction spending limits based on your preferences.",
    "Get instant alerts on transactions.",
    "Add your card to mobile wallet.",
    "Set regions where the card can or cannot be used.",
    "Set parental controls and monitoring.",
  ];
  return (
    <>
      <CardHero
        crumb="Digital Services"
        title="Card Security"
        intro="Debit and credit card security is a rising concern among individuals and families. Protect yourself against card theft by using Bravera's services for debit and credit cards, or message us in online or mobile banking to find the right solutions for you."
        image={CARD_IMAGES.personalHero}
      >
        <div className="mt-8 flex flex-wrap gap-4">
          <Link to="/dashboards/checking?sheet=cards" className="btn btn-gold">Open Card Management</Link>
          <Link to="/digital-services/contactless-payments" className="btn btn-white">Contactless Payments</Link>
        </div>
      </CardHero>

      <section className="bg-white py-16">
        <div className="mx-auto grid w-full max-w-[1280px] items-center gap-10 md:grid-cols-12 lg:px-10">
          <Reveal className="md:col-span-7">
            <h2 className="text-[30px] text-charcoal md:text-[36px]">Card alerts</h2>
            <p className="mt-4 text-[17px] text-charcoal/85">The card management tab within online and mobile banking allows you to:</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {alerts.map((a) => (
                <li key={a} className="flex items-start gap-3 rounded-lg border border-mist bg-cream px-4 py-3 text-[15px] text-charcoal">
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-gold" />{a}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal className="text-center md:col-span-5" delay="reveal-delay-1">
            <img src={CARD_IMAGES.creditCardLarge} alt="Bravera credit card" className="mx-auto w-full max-w-[420px] object-contain drop-shadow-[0_18px_30px_rgba(59,56,54,0.25)]" />
          </Reveal>
        </div>
      </section>

      <section className="bg-charcoal py-14 text-white">
        <div className="mx-auto max-w-[860px] px-5 text-center lg:px-10">
          <h2 className="text-[28px] md:text-[34px]">Monitor Your Credit</h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-white/85">Bravera Bank, together with Kroll, can help you monitor your credit with ID Theft Smart services. With several monitoring options, we will notify you in real time about activity relating to your credit and identity.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-4">
            <a href="https://app.osaic.com/equipt" target="_blank" rel="noreferrer" className="btn btn-gold">Get started with ID Theft Smart</a>
            <Link to="/news-and-blog" className="btn btn-white">Security and Fraud Resources</Link>
          </div>
        </div>
      </section>

      <section className="bg-cream py-16">
        <div className="mx-auto w-full max-w-[960px] px-5 lg:px-10">
          <h2 className="text-center text-[28px] text-charcoal md:text-[34px]">Card questions</h2>
          <Accordion
            items={[
              {
                q: "How do I activate my Bravera card?",
                a: <p>Activating your Bravera card is quick and easy. Follow the steps provided in the card activation guide to begin using your card for purchases, payments and digital banking services. If you need assistance activating your card, our team is here to help.</p>,
                cta: { label: "Activate my card", href: "/dashboards/checking?sheet=cards" },
              },
              {
                q: "How do I set up card alerts?",
                a: <p>Card alerts can be set up through Bravera's debit and credit card management tools. Debit and credit card alerts are available through online and mobile banking and can help you monitor purchases, track account activity and identify suspicious transactions.</p>,
                cta: { label: "Set up card alerts", href: `${IMG.badlands.split("/assets")[0]}/assets/files/f8WjvhE0/PER-135-0724%20Card%20Management%20Controls%208.5x11.pdf`, external: true },
              },
              {
                q: "Can I temporarily lock my card?",
                a: (
                  <>
                    <p>Yes. Bravera's card management tools in online and mobile banking allow you to temporarily lock and unlock your eligible card when it isn't being used. This feature can help prevent unauthorized transactions while giving you greater control over card activity.</p>
                    <ol className="list-decimal space-y-1 pl-5">
                      <li>Choose the preferred account connected to your card</li>
                      <li>Navigate to the "Card Management" tab</li>
                      <li>Toggle the activation toggle off, and your card will be deactivated</li>
                      <li>Note: You are able to unlock your card at any time</li>
                    </ol>
                    <p>Contact an advisor for additional help, message us in online and mobile banking or call Bravera's customer care department at 877-483-6811. If it is after hours, call Visa at 800-325-3678. They are ready to assist you 24 hours a day, 7 days a week.</p>
                  </>
                ),
                cta: { label: "Contact an advisor", href: "/contact-us" },
              },
              {
                q: "Does Bravera offer credit and identity monitoring?",
                a: <p>Bravera offers credit and identity monitoring services through ID Theft Smart and Kroll. These tools can help notify you of activity related to your credit and identity, allowing you to stay informed and respond quickly to potential threats.</p>,
                cta: { label: "Get started", href: "/security-and-fraud-resources" },
              },
            ]}
          />
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
          <h2 className="text-center text-[28px] text-charcoal md:text-[34px]">Explore more card resources</h2>
          <p className="mx-auto mt-3 max-w-[720px] text-center text-[16px] text-charcoal/80">Whether you're managing credit, monitoring card activity or working toward financial goals, these resources can help you make informed decisions and get more from your Bravera accounts.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {[
              { img: CARD_IMAGES.calculator, title: "Credit Card Payoff Calculator", copy: "Estimate monthly payments, compare payoff strategies and see how additional payments may help reduce interest and pay off balances faster.", href: "/articles/three-actions-employers-should-take-before-2027", label: "View Calculator" },
              { img: CARD_IMAGES.savingMoney, title: "Loan and Credit Resources", copy: "Explore tips and guidance to help you build healthy credit habits, use your card responsibly and make informed financial decisions.", href: "/news-and-blog", label: "Learn More" },
            ].map((c, i) => (
              <Reveal key={c.title} delay={i ? "reveal-delay-1" : ""}>
                <Link to={c.href} className="group flex h-full items-start gap-5 rounded-xl border border-mist bg-cream p-6 transition hover:shadow-[0_12px_34px_rgba(59,56,54,0.14)]">
                  <img src={c.img} alt="" className="h-16 w-16 shrink-0 rounded-full bg-charcoal p-3 object-contain" />
                  <div>
                    <h3 className="text-[20px] text-charcoal group-hover:text-navy">{c.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-charcoal/80">{c.copy}</p>
                    <span className="mt-3 inline-flex items-center gap-1.5 font-heading text-[12px] font-bold uppercase tracking-wider text-gold-dark">{c.label} →</span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-gold">
        <div className="mx-auto grid w-full max-w-[1280px] items-center gap-8 px-5 py-14 md:grid-cols-12 lg:px-10">
          <Reveal className="md:col-span-4">
            <img src={CARD_IMAGES.lostStolen} alt="" className="mx-auto aspect-square w-full max-w-[300px] rounded-full object-cover shadow-[0_18px_45px_rgba(59,56,54,0.3)]" />
          </Reveal>
          <Reveal className="text-center md:col-span-7 md:col-start-6 md:text-left" delay="reveal-delay-1">
            <h2 className="text-[30px] text-charcoal md:text-[36px]">Lost or stolen card?</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-charcoal/90">During business hours give us a call at 877-483-6811 or message us in online and mobile banking. If it is after hours, call Visa at 800-325-3678. They are ready to assist you 24 hours a day, 7 days a week.</p>
            <p className="mt-3 text-[15px] text-charcoal/80">If your card was stolen, you may need to take additional steps.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-4 md:justify-start">
              <a href="tel:877-483-6811" className="btn btn-dark"><Phone size={15} /> 877-483-6811</a>
              <Link to="/dashboards/checking?sheet=cards" className="btn btn-white">Lock a card</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  /personal/personal-credit-cards  —  real card products & terms     */
/* ------------------------------------------------------------------ */

export function PersonalCreditCardsPage() {
  useEffect(() => { document.title = "Personal Credit Cards | Bravera Bank"; }, []);
  const products = [
    {
      name: "BRAVE Visa Signature® Card",
      image: CARD_IMAGES.braveSignature,
      apply: APPLY_SIGNATURE,
      points: ["Earn 1.5% cash back rewards on purchases¹", "Earn exclusive benefits and premier service as a Visa Signature cardholder.", "No minimum spend", "24/7 dedicated Visa support", "Concierge service for travel, dining and entertainment", "Exclusive access to promotional offers"],
    },
    {
      name: "BRAVE Visa Platinum® Card",
      image: CARD_IMAGES.bravePlatinum,
      apply: APPLY_PLATINUM,
      points: ["Competitive rates and no annual fee²", "A credit card with competitive rates, while giving you easy access to your account and providing local servicing.", "Low annual percentage rate (APR) for purchases and balance transfers", "No fees for balance transfers, cash advances or over-the-limit³"],
    },
  ];
  return (
    <>
      <CardHero
        crumb="Personal"
        title="Personal Credit Cards"
        intro="Bravera offers a wide range of personal credit cards designed to suit your lifestyle. These credit cards come with competitive interest rates, rewards programs and local servicing. With Bravera's secure online banking platform, managing and tracking credit card transactions has never been more convenient."
        image={CARD_IMAGES.personalHero}
      />

      <section className="bg-white py-16">
        <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
          <div className="grid gap-8 lg:grid-cols-2">
            {products.map((p, i) => (
              <Reveal key={p.name} delay={i ? "reveal-delay-1" : ""}>
                <article className="flex h-full flex-col overflow-hidden rounded-xl border border-mist bg-cream">
                  <div className="flex items-center gap-5 bg-charcoal px-6 py-5 text-white">
                    <img src={p.image} alt={p.name} className="h-20 w-auto shrink-0 rounded-md object-contain" />
                    <div>
                      <h2 className="text-[22px] text-white">{p.name}</h2>
                      <p className="text-[13px] text-white/70">Local servicing • Online & mobile banking</p>
                    </div>
                  </div>
                  <ul className="flex-1 space-y-2.5 px-6 py-6 text-[15px] leading-relaxed text-charcoal">
                    {p.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-3"><span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gold" />{pt}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-3 px-6 pb-6">
                    <a href={p.apply} target="_blank" rel="noreferrer" className="btn btn-gold">Apply Now <ExternalLink size={13} /></a>
                    <Link to="/locations" className="btn btn-dark">Find a Branch Near You</Link>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-14 rounded-xl bg-charcoal px-8 py-10 text-center text-white">
            <h2 className="text-[26px] text-white md:text-[32px]">Unlock More with Every Point</h2>
            <p className="mx-auto mt-3 max-w-[680px] text-[16px] leading-relaxed text-white/85">Redeem points for cash back, gift cards, travel and more. Plus, earn exclusive benefits like luxury experiences and receive premier service as a Visa Signature® cardholder.</p>
            <a href="https://www.visa.com/en-us/personal/cards/credit/visa-signature" target="_blank" rel="noreferrer" className="btn btn-gold mt-6">Learn More</a>
          </Reveal>
        </div>
      </section>

      <section className="bg-cream py-16">
        <div className="mx-auto w-full max-w-[960px] px-5 lg:px-10">
          <h2 className="text-center text-[28px] text-charcoal md:text-[34px]">Card details</h2>
          <Accordion
            items={[
              {
                q: "Card Comparison",
                a: (
                  <div className="overflow-x-auto">
                    <table className="mt-2 w-full min-w-[560px] text-left text-[14px]">
                      <thead>
                        <tr className="border-b border-mist text-charcoal/60"><th className="py-2 pr-4 font-semibold">Feature</th><th className="py-2 pr-4 font-semibold">BRAVE Visa Signature®</th><th className="py-2 font-semibold">BRAVE Visa Platinum®</th></tr>
                      </thead>
                      <tbody className="align-top">
                        {[
                          ["Rewards", "Earn 1.5% cash back rewards on purchases¹", "—"],
                          ["Rates", "20.92% APR for purchases, balance transfers and cash advances", "18.92% APR for purchases, balance transfers and cash advances"],
                          ["Support", "Local servicing + 24/7 dedicated Visa support", "Local servicing"],
                          ["Additional benefits", "No fees for balance transfers, cash advances, or over-the-limit; concierge service for travel, dining and entertainment; exclusive access to promotional offers", "No fees for balance transfers, cash advances, or over-the-limit"],
                          ["Annual fee", "$0", "$0"],
                          ["Minimum interest charge", "If you are charged interest, the charge will be no less than $1.", "If you are charged interest, the charge will be no less than $1."],
                        ].map((r) => (
                          <tr key={r[0]} className="border-b border-mist last:border-0">
                            <td className="py-2.5 pr-4 font-semibold text-charcoal">{r[0]}</td><td className="py-2.5 pr-4 text-charcoal/85">{r[1]}</td><td className="py-2.5 text-charcoal/85">{r[2]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ),
              },
              {
                q: "Payment Information",
                a: (
                  <>
                    <p>For your convenience, you can make payments through online or mobile banking, by phone, or at any Bravera Bank location.</p>
                    <p>We've updated our payment mailing address. Please send your payments to:</p>
                    <p className="font-semibold text-charcoal">PO Box 605789<br />Dallas, TX 75265-0789</p>
                    <p><Link to="/dashboards/credit-cards" className="btn btn-gold btn-sm">Make a payment</Link></p>
                  </>
                ),
              },
              {
                q: "BRAVE Visa Signature® Cash Back",
                a: (
                  <ul className="list-disc space-y-1 pl-5">
                    <li>Cash back with funds directly into Bravera accounts or statement credit</li>
                    <li>Minimum $25 to maximum $2,500 daily</li>
                    <li>Deposit accounts posting can take up to 3 business days to be seen in Bravera account</li>
                    <li>Statement credit will be the date following statement cycle</li>
                    <li>Cost per point = $0.01</li>
                  </ul>
                ),
              },
              {
                q: "Support",
                a: <p>Bravera support: <a href="tel:877-483-6811">877-483-6811</a><br />After-hours support: <a href="tel:844-711-0463">844-711-0463</a></p>,
              },
              {
                q: "Bravera Credit Card Upgrade",
                a: <p>Your Bravera credit card is getting an upgrade. Beginning Sept. 21, you'll enjoy enhanced security, added convenience and new ways to pay with our updated credit card program.</p>,
              },
            ]}
          />
        </div>
      </section>

      <section className="bg-white py-16" id="ScorecardRewards">
        <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
          <h2 className="text-center text-[28px] text-charcoal md:text-[34px]">Payment Options</h2>
          <p className="mx-auto mt-3 max-w-[760px] text-center text-[16px] leading-relaxed text-charcoal/80">Bravera's Mobile Wallet helps you move through everyday purchases faster and more securely with Tap to Pay and Digital Issuance—giving you immediate access to your card and a quick, contactless way to pay right from your phone, whether you're shopping today or just opening a new account.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { img: CARD_IMAGES.digitalWallet, title: "Mobile Wallet", copy: "Bravera's mobile wallet makes everyday purchases faster, safer and easier than ever with easy mobile access." },
              { img: CARD_IMAGES.contactless, title: "Contactless Payments", copy: "Tap to Pay makes checkout quick and secure. Just hold your Bravera card near the payment terminal and you're good to go." },
              { img: CARD_IMAGES.digitalCard, title: "Digital Issuance", copy: "Get immediate access to your new card with Bravera's Digital Issuance. Tap, pay and go the moment you open your account." },
            ].map((c, i) => (
              <Reveal key={c.title} delay={i === 1 ? "reveal-delay-1" : i === 2 ? "reveal-delay-2" : ""}>
                <div className="h-full rounded-xl border border-mist bg-cream p-7 text-center">
                  <img src={c.img} alt="" className="mx-auto mb-5 h-16 w-16 rounded-full bg-charcoal p-3 object-contain" />
                  <h3 className="text-[20px] text-charcoal">{c.title}</h3>
                  <p className="mt-2.5 text-[15px] leading-relaxed text-charcoal/80">{c.copy}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <div className="mx-auto mt-10 max-w-[860px] space-y-2 text-[12px] leading-relaxed text-charcoal/60">
            <p><sup>1</sup> Points can be redeemed for gift cards, travel rewards and more.</p>
            <p><sup>2</sup> 18.92% APR for purchases, balance transfers and cash advances for Brave. 20.92% APR for purchases, balance transfers and cash advances for Brave Elite. If you are charged interest, the charge will be no less than $1.</p>
            <p><sup>3</sup> Fees and rates are subject to change; see the Card Comparison above and your cardholder agreement.</p>
          </div>
        </div>
      </section>

      <section className="bg-gold">
        <div className="mx-auto grid w-full max-w-[1280px] items-center gap-8 px-5 py-14 md:grid-cols-12 lg:px-10">
          <Reveal className="md:col-span-4">
            <img src={IMG.refer} alt="" className="mx-auto aspect-square w-full max-w-[300px] rounded-full object-cover shadow-[0_18px_45px_rgba(59,56,54,0.3)]" />
          </Reveal>
          <Reveal className="text-center md:col-span-7 md:col-start-6 md:text-left" delay="reveal-delay-1">
            <h2 className="text-[30px] text-charcoal md:text-[36px]">Lost or stolen card?</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-charcoal/90">During regular business hours give us a call at 877-483-6811 or message us in online or mobile banking. If it's after hours, call 844-711-0463. They are ready to assist you 24 hours a day, 7 days a week.</p>
            <p className="mt-3 text-[15px] text-charcoal/80">If your card was stolen or you're the victim of identity theft, you may need to take additional action.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-4 md:justify-start">
              <Link to="/digital-services/card-management" className="btn btn-dark">Card Security</Link>
              <Link to="/security-and-fraud-resources" className="btn btn-white">Identity Theft Help</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
