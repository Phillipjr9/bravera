import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink, Send } from "lucide-react";
import { Reveal } from "../components/Chrome";
import { IMG } from "../data/media";

const ZELLE_IMAGES = {
  fast: "https://www.bravera.bank/assets/files/YaftnpxD/Fast%20Money.png",
  safe: "https://www.bravera.bank/assets/files/anYAA1Um/Privacy%20&%20Security.png",
  convenient:
    "https://www.bravera.bank/assets/files/6MoRohZ8/Phone%20Confirmation.png",
  mobileWhite:
    "https://www.bravera.bank/assets/files/yDpUVozJ/Mobile%20&%20Online%20Banking%20-%20White.png",
};

const ZELLE_FAQS: { q: string; a: string[] }[] = [
  {
    q: "What is Zelle® and how does it work?",
    a: [
      "Zelle® makes sending money simple. It’s a fast, safe and easy way to move money between almost any bank or credit union account in the U.S., typically within minutes¹. With just an email address or U.S. mobile phone number, you can send money to people you know and trust—no matter where they bank¹.",
      "When you sign up for Zelle® in your Bravera Bank app, only the basic information needed to route your payment is shared with Zelle®. This includes your name, your bank’s name and the email address or U.S. mobile number you choose. Your account information stays safe with Bravera Bank.",
    ],
  },
  {
    q: "How do I send, request, or receive money with Zelle®?",
    a: [
      "To send money, select a contact from your phone or enter a trusted recipient’s email or U.S. mobile number, enter the amount, add a note if you would like, review the details and tap “Send.” In most cases, your recipient will have the money within minutes¹.",
      "To request money, choose “Request,” select the person, enter the amount and tap “Request”². If the person is not enrolled with Zelle®, you must use their email address.",
      "To receive money, share the email address or U.S. mobile number you have enrolled with Zelle®. The money will be sent directly to your Bravera Bank account, usually within minutes¹.",
    ],
  },
  {
    q: "What if my email or mobile number is already enrolled elsewhere?",
    a: [
      "If your email address or U.S. mobile phone number is already enrolled with Zelle® at another bank or credit union, our customer support team can help move it to Bravera Bank. For assistance, call toll-free at 877-483-6811.",
    ],
  },
  {
    q: "How does Zelle® keep my account safe?",
    a: [
      "Zelle® verifies your email or U.S. mobile phone number to make sure it belongs to you. When used inside the Bravera Bank app, your information is protected with the same security technology we use to safeguard your Bravera Bank accounts every day.",
      "Disclaimer: Neither Bravera Bank nor Zelle® offers a protection program for any authorized payments made with Zelle®. Only send money to friends, family and small businesses you trust.",
    ],
  },
  {
    q: "Can I cancel a Zelle® payment?",
    a: [
      "You can only cancel a Zelle® payment if the person you sent money to has not enrolled yet. Check your activity page, select the payment and look for “Cancel This Payment.” Once a recipient is enrolled with Zelle®, the payment goes straight to their bank account and cannot be reversed.",
    ],
  },
  {
    q: "Why is my Zelle® payment still pending?",
    a: [
      "If your recipient is not enrolled yet, they will get a notification asking them to enroll. After they complete that step, the money will go straight to their account. If you still need help, call our customer support team at 877-483-6811.",
    ],
  },
];

export function ZellePage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    document.title = "Send Money with Zelle® | Bravera Bank";
  }, []);

  return (
    <>
      <div className="relative bg-charcoal text-white">
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage: `url(${IMG.splatter})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
        <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-16 pt-[150px] md:pt-[170px] lg:px-10">
          <nav
            className="mb-4 text-[13px] font-bold text-white/70"
            aria-label="Breadcrumb"
          >
            <Link to="/" className="hover:text-gold">
              Home
            </Link>
            <span className="mx-2 text-gold">/</span>
            <span className="text-gold">Digital Services</span>
          </nav>
          <h1 className="max-w-[820px] text-[34px] leading-[1.15] md:text-[46px]">
            Send and receive money with Zelle&reg;
          </h1>
          <p className="mt-5 max-w-[720px] text-[18px] leading-relaxed text-white/85">
            Introducing Zelle&reg; &ndash; a fast, safe and easy way to send
            money to friends, family and others you trust, all from your Bravera
            mobile app<sup>1</sup>.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              to="/dashboards/checking?sheet=zelle"
              className="btn btn-gold"
            >
              <Send size={15} /> Send money with Zelle&reg;
            </Link>
            <a
              href="https://secure.bravera.bank/login"
              target="_blank"
              rel="noreferrer"
              className="btn btn-white"
            >
              Log Into Bravera Bank <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </div>

      {/* Fast / Safe / Convenient */}
      <section className="bg-white py-16">
        <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                img: ZELLE_IMAGES.fast,
                title: "Fast",
                copy: "Send money in minutes to people you trust.\u00B9",
              },
              {
                img: ZELLE_IMAGES.safe,
                title: "Safe",
                copy: "Use Zelle\u00AE safely inside the Bravera Bank mobile app. No account numbers are shared.",
              },
              {
                img: ZELLE_IMAGES.convenient,
                title: "Convenient",
                copy: "Send using an email or mobile number - no extra app needed.\u00B9",
              },
            ].map((card, i) => (
              <Reveal
                key={card.title}
                delay={
                  i === 1 ? "reveal-delay-1" : i === 2 ? "reveal-delay-2" : ""
                }
              >
                <div className="h-full rounded-xl border border-mist bg-cream p-7 text-center transition-shadow duration-300 hover:shadow-[0_10px_30px_rgba(59,56,54,0.12)]">
                  <img
                    src={card.img}
                    alt=""
                    className="mx-auto mb-5 h-16 w-16 rounded-full bg-charcoal p-3 object-contain"
                  />
                  <h2 className="text-[22px] text-charcoal">{card.title}</h2>
                  <p className="mt-2.5 text-[15.5px] leading-relaxed text-charcoal/80">
                    {card.copy}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Enroll today 4-step band */}
      <section className="bg-charcoal py-16 text-white">
        <div className="mx-auto grid w-full max-w-[1280px] items-center gap-10 px-5 md:grid-cols-12 lg:px-10">
          <Reveal className="md:col-span-7">
            <h2 className="text-[28px] leading-tight text-white md:text-[34px]">
              Enroll today and send money to friends and family.
            </h2>
            <ol className="mt-6 space-y-3.5 text-[16.5px] text-white/90">
              {[
                "Log into the Bravera Bank app.",
                'In the main menu, select "Send money with Zelle\u00AE."',
                "Enroll your U.S. mobile number or email address.",
                "You're ready to start sending and receiving money with Zelle\u00AE.",
              ].map((step, idx) => (
                <li key={step} className="flex items-start gap-3.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold font-heading text-[13px] font-bold text-charcoal">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/dashboards/checking?sheet=zelle"
                className="btn btn-gold"
              >
                Open Zelle&reg;
              </Link>
              <a
                href="https://www.zellepay.com/participating-banks-and-credit-unions"
                target="_blank"
                rel="noreferrer"
                className="btn btn-white"
              >
                Participating Banks
              </a>
            </div>
          </Reveal>
          <Reveal className="text-center md:col-span-5" delay="reveal-delay-1">
            <img
              src={ZELLE_IMAGES.mobileWhite}
              alt="Bravera mobile and online banking"
              className="mx-auto h-44 w-44 object-contain md:h-56 md:w-56"
            />
          </Reveal>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="bg-cream py-16">
        <div className="mx-auto w-full max-w-[960px] px-5 lg:px-10">
          <h2 className="text-center text-[28px] text-charcoal md:text-[34px]">
            Frequently asked questions about Zelle&reg;
          </h2>
          <div className="mt-8 divide-y divide-mist overflow-hidden rounded-xl border border-mist bg-white">
            {ZELLE_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-heading text-[17px] font-semibold text-charcoal transition hover:bg-cream"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={19}
                      className={`shrink-0 text-gold-dark transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="space-y-3 px-6 pb-6 text-[15px] leading-relaxed text-charcoal/80">
                      {item.a.map((para) => (
                        <p key={para}>{para}</p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-10 space-y-2 text-[12px] leading-relaxed text-charcoal/60">
            <p>
              <sup>1</sup> U.S. checking or savings account required to use
              Zelle&reg;. Transactions between enrolled consumers typically occur
              in minutes and generally do not incur transaction fees.
            </p>
            <p>
              <sup>2</sup> Payment requests to persons not already enrolled with
              Zelle&reg; must be sent to an email address.
            </p>
            <p>
              Zelle&reg; and the Zelle&reg; related marks are wholly owned by
              Early Warning Services, LLC and are used herein under license.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
