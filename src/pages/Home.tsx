import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Quote } from "lucide-react";
import { SmartLink } from "../components/SmartLink";
import { Reveal } from "../components/Chrome";
import { IMG, SOCIAL_ICONS } from "../data/media";
import { ARTICLES } from "../data/site";

/* ------------------------------ hero slider ------------------------------ */

const HERO_SLIDES: { image: string; icon: string; headline: ReactNode; copy: string; cta: string; href: string }[] = [
  {
    image: IMG.hero1,
    icon: IMG.heroIcon1,
    headline: <>We don&rsquo;t just serve communities. <strong className="font-bold">We build them.</strong></>,
    copy: "Bravera is committed to the people, businesses and hometowns we proudly serve.",
    cta: "Experience More",
    href: `/articles/${ARTICLES[0].slug}`,
  },
  {
    image: IMG.hero2,
    icon: IMG.heroIcon2,
    headline: <><strong className="font-bold">Building communities</strong> that thrive beyond banking.</>,
    copy: "Bravera is committed to the people, businesses and hometowns we proudly serve.",
    cta: "Learn More",
    href: "/about/why-bravera",
  },
  {
    image: IMG.hero3,
    icon: IMG.heroIcon3,
    headline: <>Open any personal checking account, <strong className="font-bold">get $200*</strong></>,
    copy: "Your path forward starts here.",
    cta: "Learn More",
    href: "/personal/checking",
  },
];

function HeroSlider() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % HERO_SLIDES.length), 6500);
    return () => clearInterval(t);
  }, [paused]);

  const go = (dir: number) => setIndex((i) => (i + dir + HERO_SLIDES.length) % HERO_SLIDES.length);

  return (
    <section className="bg-charcoal text-white" aria-label="Featured">
      <div className="overflow-hidden pt-[128px] md:pt-[150px]">
        <div className="flex transition-transform duration-700 ease-in-out" style={{ transform: `translateX(-${index * 100}%)` }}>
          {HERO_SLIDES.map((slide, i) => (
            <div key={i} className="w-full shrink-0" aria-hidden={i !== index}>
              <div className="mx-auto grid w-full max-w-[1280px] items-center gap-8 px-5 pb-4 pt-6 md:grid-cols-12 lg:px-10">
                <div className="order-2 text-center md:order-1 md:col-span-5 md:col-start-2 md:text-left">
                  <div className="animate-fade-slide" key={`text-${index}`}>
                    <img src={slide.icon} alt="" className="mx-auto mb-5 h-11 w-auto object-contain md:mx-0 md:h-14" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    <h2 className="mx-auto max-w-[520px] text-[32px] font-semibold leading-[1.18] text-white md:mx-0 md:text-[42px]">{slide.headline}</h2>
                    <p className="mx-auto mt-4 max-w-[460px] text-[16.5px] leading-relaxed text-white/90 md:mx-0">{slide.copy}</p>
                    <SmartLink to={slide.href} className="btn btn-gold mt-6">{slide.cta}</SmartLink>
                  </div>
                </div>
                <div className="order-1 md:order-2 md:col-span-5 md:col-start-8">
                  <img
                    src={slide.image}
                    alt=""
                    className="mx-auto aspect-[553/532] w-full max-w-[480px] object-contain md:max-w-[553px]"
                    onError={(e) => { e.currentTarget.style.opacity = "0.25"; }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-2 lg:px-10">
        <div className="flex items-center gap-3 md:pl-[calc(100%/12)]">
          <button onClick={() => go(-1)} aria-label="Previous slide" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-white transition hover:border-gold hover:text-gold">
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => go(1)} aria-label="Next slide" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-white transition hover:border-gold hover:text-gold">
            <ChevronRight size={17} />
          </button>
          <button
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Play Main Slider" : "Pause Main Slider"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-white transition hover:border-gold hover:text-gold"
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <div className="ml-2 flex items-center gap-2.5">
            {HERO_SLIDES.map((_, i) => (
              <button
                key={i}
                onClick={() => setIndex(i)}
                aria-label={`Go to slide ${i + 1}`}
                className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${i === index ? "scale-125 bg-gold" : "bg-white/40 hover:bg-gold/70"}`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ sections ------------------------------ */

function BuildingCommunities() {
  return (
    <section className="bg-charcoal text-white">
      <div className="mx-auto grid w-full max-w-[1280px] items-center gap-10 px-5 pb-20 pt-10 md:grid-cols-12 lg:px-10">
        <Reveal className="md:col-span-4 md:col-start-2">
          <img
            src={IMG.subCircle}
            alt="Building communities"
            className="mx-auto aspect-square w-full max-w-[420px] rounded-full object-cover shadow-[0_18px_45px_rgba(0,0,0,0.45)]"
            onError={(e) => { e.currentTarget.style.opacity = "0.3"; }}
          />
        </Reveal>
        <Reveal className="text-center md:col-span-5 md:col-start-8 md:text-left" delay="reveal-delay-1">
          <h2 className="text-[30px] leading-[1.25] text-white md:text-[36px]">
            <strong className="font-bold">Building communities </strong>is what we do.
          </h2>
          <p className="mx-auto mt-5 max-w-[560px] text-[18px] leading-relaxed text-white/90 md:mx-0">
            We help businesses grow, families thrive and local organizations create stronger hometowns. Our commitment goes beyond financial services because our customers create opportunities for everyone.
          </p>
          <SmartLink to="/about/why-bravera" className="btn btn-gold mt-7">Learn More About Bravera</SmartLink>
        </Reveal>
      </div>
    </section>
  );
}

const PARTNERS = [
  { image: IMG.bank, alt: "Bravera Bank", title: "Bravera Bank", copy: "Everyday checking, savings and loans, backed by local advisors.", cta: "Compare Accounts", href: "/personal/checking" },
  { image: IMG.insurance, alt: "Bravera Insurance", title: "Bravera Insurance", copy: "Offering personal and business solutions to help protect what's important to you.", cta: "View Tailored Solutions", href: "/insurance" },
  { image: IMG.wealth, alt: "Bravera Wealth", title: "Bravera Wealth", copy: "Navigate the future with confidence and work toward your long-term goals.", cta: "Start Planning", href: "/wealth" },
];

function PartnerCards() {
  return (
    <section className="bg-charcoal pb-24 pt-2 text-white">
      <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
        <Reveal>
          <h2 className="mb-10 text-center text-[30px] text-white md:text-[36px]">Your complete financial partner.</h2>
        </Reveal>
        <div className="flex flex-wrap justify-center gap-6">
          {PARTNERS.map((card, i) => (
            <Reveal key={card.title} className="w-full sm:w-[calc(50%-12px)] lg:w-[calc(25%-18px)]" delay={i === 1 ? "reveal-delay-1" : i === 2 ? "reveal-delay-2" : ""}>
              <article className="group relative block min-h-[340px] w-full overflow-hidden rounded-[20px] shadow-[0_6px_18px_rgba(0,0,0,0.35)] lg:min-h-[400px]">
                <img
                  src={card.image}
                  alt={card.alt}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  loading="lazy"
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
                <div className="absolute inset-0 bg-charcoal/20" />
                <div className="absolute bottom-2.5 left-6 right-6 rounded-lg bg-[rgba(43,34,25,0.88)] px-4 pb-3.5 pt-3 text-center">
                  <h3 className="font-heading text-[14px] font-bold uppercase tracking-[0.06em] text-gold-light">{card.title}</h3>
                  <p className="mt-1.5 block text-[13px] leading-[1.4] text-white">{card.copy}</p>
                  <SmartLink to={card.href} className="btn btn-gold btn-sm mx-auto mt-3">{card.cta}</SmartLink>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function ReferFriend() {
  return (
    <section className="relative bg-gold text-charcoal">
      <div className="mx-auto grid w-full max-w-[1280px] items-center gap-6 px-5 lg:grid-cols-12 lg:px-10">
        <Reveal className="relative z-10 lg:col-span-6">
          <img
            src={IMG.refer}
            alt="Refer a friend to Bravera"
            className="mx-auto -mt-14 w-full max-w-[520px] object-contain drop-shadow-[0_18px_30px_rgba(59,56,54,0.25)] lg:-mt-28"
            loading="lazy"
            onError={(e) => { e.currentTarget.style.opacity = "0.3"; }}
          />
        </Reveal>
        <Reveal className="pb-16 pt-2 text-center lg:col-span-4 lg:col-start-8 lg:pb-20 lg:pt-16 lg:text-left" delay="reveal-delay-1">
          <h2 className="text-[30px] text-charcoal md:text-[36px]">Refer a friend, get $200.</h2>
          <p className="mt-4 text-[18px] leading-relaxed text-charcoal/90">
            Help your friends forge a new path with Bravera and you can earn $200. When you refer friends and family to Bravera Bank and they open a personal Bravera checking account, you&rsquo;ll both get $200.
          </p>
          <SmartLink to="/referral-program" className="btn btn-dark mt-6">Refer a Friend</SmartLink>
        </Reveal>
      </div>
    </section>
  );
}

function NewsSection() {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(3);

  useEffect(() => {
    const update = () => setVisible(window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const maxIndex = Math.max(0, ARTICLES.length - visible);
  useEffect(() => { setIndex((i) => Math.min(i, maxIndex)); }, [maxIndex]);

  return (
    <section className="overflow-hidden bg-charcoal pb-16 pt-20 text-white">
      <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <Reveal>
            <h2 className="text-[30px] text-white md:text-[36px]">News, Resources &amp; Community Impact</h2>
          </Reveal>
          <Reveal delay="reveal-delay-1">
            <SmartLink to="/news-and-blog" className="btn btn-navy">See All News</SmartLink>
          </Reveal>
        </div>

        <div className="relative mt-10">
          <div className="overflow-hidden">
            <div className="flex transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${index * (100 / visible)}%)` }}>
              {ARTICLES.slice(1).map((item) => (
                <article key={item.slug} className="shrink-0 px-3" style={{ width: `${100 / visible}%` }}>
                  <img src={item.image} alt="" className="aspect-[320/360] w-full rounded-md bg-white/5 object-cover" loading="lazy" />
                  <h3 className="mt-5 text-[21px] font-bold leading-[1.3] text-white">{item.title}</h3>
                  <p className="mt-2.5 line-clamp-5 text-[15px] leading-relaxed text-white/80">{item.excerpt}</p>
                  <SmartLink to={`/articles/${item.slug}`} className="btn btn-white btn-sm mt-4">Continue Reading</SmartLink>
                </article>
              ))}
            </div>
          </div>

          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              aria-label="Previous articles"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gold text-charcoal transition enabled:hover:scale-110 enabled:hover:bg-charcoal enabled:hover:text-gold disabled:opacity-35"
            >
              <ChevronLeft size={20} strokeWidth={2.6} />
            </button>
            <span className="min-w-[64px] text-center font-heading text-[13px] tracking-widest text-white/60">
              {index + 1} / {maxIndex + 1}
            </span>
            <button
              onClick={() => setIndex((i) => Math.min(maxIndex, i + 1))}
              disabled={index === maxIndex}
              aria-label="Next articles"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gold text-charcoal transition enabled:hover:scale-110 enabled:hover:bg-charcoal enabled:hover:text-gold disabled:opacity-35"
            >
              <ChevronRight size={20} strokeWidth={2.6} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function CheckeredRow({
  image, alt, title, copy, cta, href, disclaimer, imageLeft,
}: {
  image: string; alt: string; title: string; copy: string; cta: string; href: string; disclaimer?: string; imageLeft: boolean;
}) {
  return (
    <div className="grid items-stretch bg-white md:grid-cols-2">
      <div className={`overflow-hidden ${imageLeft ? "" : "md:order-2"}`}>
        <img src={image} alt={alt} className="h-full min-h-[280px] w-full object-cover md:min-h-[420px]" loading="lazy" />
      </div>
      <Reveal className={`flex flex-col justify-center px-6 py-12 text-center md:px-12 md:py-16 md:text-left lg:px-20 ${imageLeft ? "" : "md:order-1"}`}>
        <h2 className="text-[28px] leading-[1.3] text-charcoal md:text-[34px]">{title}</h2>
        <p className="mt-4 text-[17px] leading-relaxed text-charcoal/90">{copy}</p>
        <div className="mt-7">
          <SmartLink to={href} className="btn btn-dark">{cta}</SmartLink>
        </div>
        {disclaimer && <p className="mt-8 text-[12px] leading-[1.5] text-charcoal/55">{disclaimer}</p>}
      </Reveal>
    </div>
  );
}

const TESTIMONIALS = [
  { quote: "\u201CYour customer service is superb and outstanding. Your staff is personable and goes above and beyond. Whether I call or message online everyone I interact with is helpful and professional. Your staff makes banking feel personal and that's a rarity in today's society.\u201D - Mindy" },
  { quote: "\u201CI stopped to renew CD's and worked with Diego R. He not only helped me with the renewals but gave me information on other updates that might be beneficial to me. I now have 55 plus checking and savings with great perks for those of us 55+, but I also have beneficiaries linked to my accounts to prevent my children having to deal with details or probate. Bravo, young man - you are an outstanding representative of customer service at Bravera Bank.\u201D \u2013 Wendy W., Bismarck North" },
  { quote: "\u201CKaylee did a fantastic job! Explained the various checking accounts definitively so I could choose the right one. I will be transferring our business checking account to Bravera shortly as well.\u201D - Duane, Billings" },
  { quote: "\u201CDavid has been very knowledgeable, if you are planning for retirement, running a small business, tax planning or just need clarity overall for your finances, definitely reach out to him!\u201D - Seth H for David D with Bravera Wealth Great Falls." },
  { quote: "\u201CJodi and Natalie did an amazing job. They kept us informed and updated throughout the whole process and were always available and quick to respond to questions. Made home buying much less stressful than what you always hear it will be.\u201D - Tony B., Billings." },
  { quote: "\u201CWe love banking here! I have never had such a good experience with banking where we feel welcome and they honestly take the time to make you feel like family per se. All of the employees are very kind and helpful.\u201D - Chelsea." },
];

function Testimonials() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % TESTIMONIALS.length), 6000);
    return () => clearInterval(t);
  }, [paused]);

  return (
    <section className="bg-cream pb-20 pt-16">
      <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
        <Reveal className="mx-auto max-w-[980px]">
          <div className="relative rounded-[10px] border border-gold bg-cream px-6 py-16 text-center md:px-20 lg:px-24">
            <img src={IMG.logoIcon} alt="" className="absolute -top-[37px] left-1/2 h-[74px] w-[74px] -translate-x-1/2 bg-cream object-contain px-1" />
            <Quote className="absolute left-0 top-10 -translate-x-[25px] fill-gold text-gold max-md:hidden" size={44} />
            <Quote className="absolute bottom-10 right-0 translate-x-[25px] rotate-180 fill-gold text-gold max-md:hidden" size={44} />

            <div key={index} className="animate-testimonial min-h-[190px] md:min-h-[170px]">
              <h2 className="text-[26px] text-charcoal md:text-[32px]">Loved by folks like you!</h2>
              <p className="mx-auto mt-5 max-w-[760px] text-[16.5px] leading-relaxed text-charcoal/85">{TESTIMONIALS[index].quote}</p>
            </div>
          </div>

          <div className="mt-7 flex items-center justify-center gap-3">
            <button
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Play testimonials slider" : "Pause testimonials slider"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-charcoal/25 text-charcoal transition hover:border-gold-dark hover:text-gold-dark"
            >
              {paused ? <Play size={12} /> : <Pause size={12} />}
            </button>
            <div className="flex items-center gap-2.5">
              {TESTIMONIALS.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setIndex(i)}
                  aria-label={`Show testimonial ${i + 1}`}
                  className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${i === index ? "scale-125 bg-[#76879c]" : "bg-gold hover:bg-gold-dark"}`}
                />
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Newsletter() {
  return (
    <section className="relative overflow-hidden">
      <img src={IMG.badlands} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      <div className="absolute inset-0 bg-[#b6aeae]/40" />
      <div className="relative mx-auto w-full max-w-[1280px] px-5 py-20 text-center lg:px-10">
        <Reveal className="mx-auto max-w-[820px]">
          <h2 className="text-[30px] text-charcoal md:text-[36px]">Keep in touch and stay connected.</h2>
          <p className="mt-4 text-[18px] leading-relaxed text-charcoal/90">
            Be sure to follow us on your favorite social media platforms for updates, promotions, products and more.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-1">
            {SOCIAL_ICONS.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={`Bravera on ${s.label}`} className="transition-transform duration-300 hover:scale-110">
                <img src={s.src} alt="" width={100} height={100} className="h-16 w-16 object-contain md:h-20 md:w-20" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />
              </a>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------ page ------------------------------ */

export default function Home() {
  useEffect(() => {
    document.title = "Bravera | ND, MN & MT Banking, Insurance & Wealth Management";
  }, []);

  return (
    <>
      <HeroSlider />
      <BuildingCommunities />
      <PartnerCards />
      <ReferFriend />
      <NewsSection />

      <CheckeredRow
        image={IMG.retirement}
        alt="Retirement planning"
        title="We don't just plan retirements. We help build confidence for what's next."
        copy="Plan for your future with Bravera Wealth's retirement planning and trust services."
        cta="Retirement Planning"
        href="/wealth/retirement-planning"
        disclaimer="Products and services offered through Bravera Wealth are not a deposit, not FDIC insured, not insured by any federal government agency, not financial institution guaranteed and may be subject to investment risk, including loss of principal amount invested."
        imageLeft
      />
      <CheckeredRow
        image={IMG.business}
        alt="Business lending"
        title="Your business helps build stronger communities."
        copy="Whether you're launching something new, growing your operation or planning what's next, we're here with the financing, expertise and local support to help you move forward with your business."
        cta="Business Lending"
        href="/business/loans"
        imageLeft={false}
      />
      <CheckeredRow
        image={IMG.insuranceAd}
        alt="Business insurance"
        title="Protecting what matters most."
        copy="At Bravera, we're more than just insurance experts—we're your trusted advisors. With years of experience across a wide range of industries, our team is dedicated to understanding your unique needs and providing tailored solutions that help your business thrive."
        cta="Business Insurance"
        href="/insurance/business-insurance"
        disclaimer="Bravera Insurance is an equal opportunity provider. Products and services offered through Bravera Insurance are not a deposit, not FDIC insured, not insured by any federal government agency, not financial institution guaranteed and may go down in value."
        imageLeft
      />

      <Testimonials />
      <Newsletter />
    </>
  );
}
