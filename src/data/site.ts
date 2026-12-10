/* Page registry for the Bravera homepage clone.
   Routes mirror the real bravera.bank sitemap; content is written in
   Bravera's voice for this site. */

export const B = "https://bravera.bank";

export type PageDef = {
  slug: string;
  title: string;
  category?: string;
  heading: string;
  intro: string;
  features?: { title: string; copy: string }[];
  cta?: { label: string; href: string };
  secondaryCta?: { label: string; href: string };
  disclaimer?: string;
  sections?: { heading: string; copy: string }[];
};

export const EXT = {
  enroll: "https://secure.bravera.bank/enroll",
  forgot: "https://secure.bravera.bank/forgot",
  loanApply:
    "https://app.loanspq.com/apply.aspx?enc=Kw21Wblm1yxpjJabdoZaDyWIDqpKr2XzGAgTej696qix3bfcEzjVvV_LpwvVHSVjqMwl0skI9402-8tGilf-jgzbY5dmLxpRntQvdurNP8AU9-rfm5NkmZyYeSAQA_UU",
  mortgage: "https://bravera.mymortgage-online.com/",
  equipt: "https://app.osaic.com/equipt",
  mineral: "https://client.mineralware.com/login/mineralware",
  treasury: "https://treasury.jackhenry.com/bravera/login",
  mschecks: "https://www.mschecks.com/",
  accountPlan: "https://www.accountplanaccess.net/bravera/",
  csr24: "https://portal.csr24.com/default.asp?ak=4839104&",
  opennow: "https://opennow.bravera.bank/",
  infovisa: "https://icp.infovisa.com/0149",
  privacyPdf: `${B}/assets/files/iLGn6ymK/CMP-001-0821%20Privacy%20Notice%208.5x11.pdf`,
  craPdf: `${B}/assets/files/07fmV3dX/Public%20File%202024.pdf`,
};

export type Article = {
  slug: string;
  title: string;
  image: string;
  excerpt: string;
  body: string[];
};

export const ARTICLES: Article[] = [
  {
    slug: "growing-stronger-together-ver-tech-labs-and-bravera",
    title: "Growing Stronger Together: Ver-Tech Labs and Bravera",
    image:
      "https://bravera.bank/assets/files/Mej4uTjf/WEB-053-0926%20New%20Homepage%20Hero%20VER-TECH%20553x532.png",
    excerpt:
      "Local business, local bank. See how Bravera helps North Dakota innovators like Ver-Tech Labs grow, hire and build stronger communities.",
    body: [
      "When Ver-Tech Labs set out to bring advanced technology services home to North Dakota, they knew who they wanted in their corner: a bank that understands this state, its people and its potential. Bravera has proudly served communities across North Dakota, Montana and Minnesota for generations, and that local DNA shapes every conversation we have with business owners.",
      "From startup checking and business lending to payroll, receivables and fraud prevention, Bravera gives growing companies the financing, expertise and local support they need to move forward. Our advisors sit down with business owners face to face, learn the details of their operation and build solutions around real goals - not templates.",
      "Stories like Ver-Tech Labs are why we do what we do. We don't just serve communities. We build them - by helping the people and businesses around us grow stronger, together.",
    ],
  },
  {
    slug: "winter-weather-is-coming-ready-or-not",
    title: "Winter Weather is Coming. Ready or Not?",
    image: "https://bravera.bank/assets/files/qbSjIrTO/Winter%20Weather%20-%20320X360.png",
    excerpt:
      "Winter has been pretty kind to us so far. But we know it's unlikely we're going to escape winter altogether!",
    body: [
      "Winter has been pretty kind to us so far. We've avoided the deep freezes, endless snowdrifts, and bitter wind chills that typically make an appearance this time of year. But we know it's unlikely we're going to escape winter altogether!",
      "Before the next storm rolls in, take a few minutes to winterize: check your furnace and change filters, test smoke and carbon monoxide detectors, weather-strip doors and windows, and make sure your vehicle is ready for cold starts. Keep an emergency kit of water, non-perishable food, flashlights and medication on hand.",
      "If winter does shut you down, remember that Bravera's digital banking tools let you move money, reorder checks and reach your advisors from anywhere - and our branches are always here when you're ready to come back in from the cold.",
    ],
  },
  {
    slug: "choosing-the-right-payment-method-for-your-business",
    title: "Choosing the Right Payment Method for Your Business",
    image:
      "https://bravera.bank/assets/files/cMqIcs4V/Choosing%20the%20Right%20Payment%20Method%20For%20Your%20Business%20-%20320X360.png",
    excerpt:
      "Today's businesses have more ways than ever to send and receive payments. Here's how to weigh benefits, costs and fraud risk.",
    body: [
      "Today's businesses have more ways than ever to send and receive payments. Each payment type offers unique benefits, costs and fraud risks. Understanding the advantages and disadvantages of each option can help your business improve cash flow, increase efficiency, and better protect against fraud.",
      "Checks remain a staple for business-to-business payments and bill pay, offering paper trails and control. ACH transfers move money efficiently for recurring payrolls and receivables. Card payments meet customers where they are, while wire transfers remain the fastest option for large, time-sensitive payments.",
      "The right mix depends on your cash flow, customer base and risk tolerance. Your Bravera business advisor can walk through payables and receivables options with you and configure digital banking tools that keep money moving securely.",
    ],
  },
  {
    slug: "barrett-named-2026-bankbeat-outstanding-women-in-banking-honoree",
    title: "Barret Named a 2026 Top Woman in Finance Honoree",
    image: "https://bravera.bank/assets/files/J8gPT0hM/Barrett,-Terri.gif",
    excerpt:
      "Terri Barrett, senior vice president of lending at Bravera Bank, has been named a 2026 Top Woman in Finance honoree by Finance & Commerce.",
    body: [
      "Terri Barrett, senior vice president of lending at Bravera Bank, has been named a 2026 Top Woman in Finance honoree by Finance & Commerce, recognizing her leadership, industry expertise and commitment to building strong teams and communities.",
      "In her role, Terri guides Bravera's lending philosophy: know your customers, know your communities, and extend credit responsibly. That approach has helped producers, families and businesses across North Dakota, Montana and Minnesota plan for what's next.",
      "Congratulations, Terri - from all of us at Bravera. Honorees like Terri are a reason we're proud to be a bank built by and for the communities we serve.",
    ],
  },
  {
    slug: "three-actions-employers-should-take-before-2027",
    title: "Three Actions Employers Should Take Before 2027",
    image: "https://bravera.bank/assets/files/84cC7k5j/3%20actions%20-%20320X360.png",
    excerpt:
      "Employer-sponsored health plan costs could keep climbing in 2027. Three proactive steps can protect your budget and your people.",
    body: [
      "As we begin preparing for 2027, employers are facing continued pressure from rising health care costs. Recent industry surveys project employer-sponsored health plan costs could continue to increase in 2027, making this one of the most challenging benefits environments in recent years.",
      "First, review your plan design with your broker - utilization data and network options often reveal savings. Second, engage your team with wellness and education resources so employees make the most of their benefits. Third, model next year's budget early, and talk it through with Bravera Insurance and Bravera Wealth so group benefits, cash flow and retirement contributions work together.",
      "Bravera's benefits and wealth teams help employers across the region navigate exactly these decisions. Reach out to schedule a conversation before open enrollment season hits.",
    ],
  },
];

export type City = { slug: string; name: string; state: "ND" | "MT" | "MN" };

export const CITIES: City[] = [
  { slug: "bismarck-downtown", name: "Bismarck", state: "ND" },
  { slug: "burlington", name: "Burlington", state: "ND" },
  { slug: "cando", name: "Cando", state: "ND" },
  { slug: "carrington", name: "Carrington", state: "ND" },
  { slug: "cooperstown", name: "Cooperstown", state: "ND" },
  { slug: "fargo-south", name: "Fargo", state: "ND" },
  { slug: "finley", name: "Finley", state: "ND" },
  { slug: "devils-lake", name: "Devils Lake", state: "ND" },
  { slug: "drake", name: "Drake", state: "ND" },
  { slug: "dickinson-downtown", name: "Dickinson", state: "ND" },
  { slug: "killdeer", name: "Killdeer", state: "ND" },
  { slug: "leeds", name: "Leeds", state: "ND" },
  { slug: "mandan", name: "Mandan", state: "ND" },
  { slug: "mcclusky", name: "McClusky", state: "ND" },
  { slug: "minot", name: "Minot", state: "ND" },
  { slug: "new-england", name: "New England", state: "ND" },
  { slug: "northwood", name: "Northwood", state: "ND" },
  { slug: "stanley", name: "Stanley", state: "ND" },
  { slug: "underwood", name: "Underwood", state: "ND" },
  { slug: "watford-city", name: "Watford City", state: "ND" },
  { slug: "west-fargo", name: "West Fargo", state: "ND" },
  { slug: "billings-downtown", name: "Billings", state: "MT" },
  { slug: "glendive", name: "Glendive", state: "MT" },
  { slug: "great-falls-main", name: "Great Falls", state: "MT" },
  { slug: "helena", name: "Helena", state: "MT" },
  { slug: "albertville", name: "Albertville", state: "MN" },
  { slug: "kerkhoven-", name: "Kerkhoven", state: "MN" },
];

const WEALTH_DISCLAIMER =
  "Products and services offered through Bravera Wealth are not a deposit, not FDIC insured, not insured by any federal government agency, not financial institution guaranteed and may be subject to investment risk, including loss of principal amount invested.";
const INS_DISCLAIMER =
  "Bravera Insurance is an equal opportunity provider. Products and services offered through Bravera Insurance are not a deposit, not FDIC insured, not insured by any federal government agency, not financial institution guaranteed and may go down in value.";

export const PAGES: PageDef[] = [
  /* ---------------------------- Personal ---------------------------- */
  {
    slug: "/personal/checking",
    title: "Personal Checking | Bravera Bank",
    category: "Personal",
    heading: "Checking that works the way you do.",
    intro:
      "Everyday checking, savings and loans, backed by local advisors. Compare personal checking accounts and find the one that fits your life - including 55+ checking with great perks.",
    features: [
      { title: "Personal Checking", copy: "No-hidden-surprises everyday checking with digital banking, debit and free online account access." },
      { title: "55+ Checking", copy: "Special perks for those of us 55+, with the same friendly service you expect from Bravera." },
      { title: "Digital Banking", copy: "Mobile and online banking, Zelle\u00AE, contactless payments and card management built in." },
    ],
    cta: { label: "Open an Account", href: EXT.opennow },
    secondaryCta: { label: "Refer a Friend, Get $200", href: "/referral-program" },
  },
  {
    slug: "/personal/savings",
    title: "Personal Savings | Bravera Bank",
    category: "Personal",
    heading: "Save with a purpose - and a plan.",
    intro:
      "From emergency funds to big goals, Bravera savings and CD options help your money grow while local advisors help you plan what's next.",
    features: [
      { title: "Savings Accounts", copy: "Straightforward savings with competitive rates and no drama - just steady growth." },
      { title: "Certificates of Deposit", copy: "Lock in a rate for a term that fits your goals, from short-term to long." },
      { title: "Goal Planning", copy: "Sit down with a Bravera Wealth advisor to align savings with retirement and estate plans." },
    ],
    cta: { label: "Start Planning", href: "/wealth" },
  },
  {
    slug: "/personal/loans",
    title: "Personal Loans | Bravera Bank",
    category: "Personal",
    heading: "Borrowing that starts with a conversation.",
    intro:
      "Whether you're consolidating debt, buying a vehicle or covering an unexpected expense, Bravera loans come with local expertise and honest terms.",
    features: [
      { title: "Personal Loans", copy: "Flexible funding for life's moments, with repayment plans that fit your budget." },
      { title: "Vehicle Loans", copy: "Financing for the car, truck or RV that keeps your family moving." },
      { title: "Home Equity", copy: "Leverage what you've built - your home - for improvements and bigger goals." },
    ],
    cta: { label: "Apply for a Loan", href: EXT.loanApply },
  },
  {
    slug: "/personal/mortgages",
    title: "Mortgages | Bravera Bank",
    category: "Personal",
    heading: "A path home you can feel good about.",
    intro:
      "Buying your first home, moving up or refinancing - Bravera mortgage professionals guide you through every step with local knowledge of ND, MT and MN markets.",
    features: [
      { title: "Purchase & Refinance", copy: "Conventional, FHA, VA and USDA options explained in plain language." },
      { title: "Fast Digital Application", copy: "Apply online and upload documents any time from your phone." },
      { title: "Local Servicing", copy: "Your loan officer is a neighbor - reach them directly, not a call center." },
    ],
    cta: { label: "Apply for a Mortgage", href: EXT.mortgage },
  },
  {
    slug: "/personal/personal-credit-cards",
    title: "Personal Credit Cards | Bravera Bank",
    category: "Personal",
    heading: "Cards with perks - and a person to call.",
    intro:
      "Bravera personal credit cards help you build credit, earn rewards and stay in control, with fraud support from a team that knows your name.",
    features: [
      { title: "Rewards & Cash Back", copy: "Choose a card that matches how you spend and what you value." },
      { title: "Card Management", copy: "Lock, unlock and monitor your card instantly from digital banking." },
      { title: "Lost or Stolen?", copy: "Report and replace quickly - 24/7 fraud support is built in." },
    ],
    cta: { label: "Lost or Stolen Card", href: "/security-and-fraud-resources" },
  },
  {
    slug: "/personal/private-banking",
    title: "Private Banking | Bravera Bank",
    category: "Personal",
    heading: "A higher level of personal service.",
    intro:
      "Private Banking pairs you with a dedicated advisor and a full team - lending, wealth, trust and insurance - to manage what matters most.",
    features: [
      { title: "Dedicated Advisor", copy: "One knowledgeable partner who knows your goals, your business and your family." },
      { title: "Priority Service", copy: "Preferred rates, expedited lending and white-glove digital support." },
      { title: "Family Legacy", copy: "Trust, estate and wealth strategies built for the generations ahead." },
    ],
    cta: { label: "Contact an Advisor", href: "/contact-us" },
  },
  {
    slug: "/online-banking",
    title: "Online & Mobile Banking | Bravera Bank",
    category: "Digital Services",
    heading: "Your bank, wherever you are.",
    intro:
      "Bravera's online and mobile banking puts accounts, payments, checks and cards at your fingertips - protected by bank-grade security.",
    features: [
      { title: "Mobile Banking", copy: "Deposit checks, move money and pay bills from your phone." },
      { title: "Online Banking", copy: "Full account control from any browser, with alerts that keep you informed." },
      { title: "Zelle\u00AE", copy: "Send money to people you trust, fast and free, right from the app." },
    ],
    cta: { label: "Login", href: EXT.treasury },
    secondaryCta: { label: "Enroll Now", href: EXT.enroll },
  },
  {
    slug: "/digital-services/card-management",
    title: "Card Management | Bravera Bank",
    category: "Digital Services",
    heading: "Your debit card, under your control.",
    intro:
      "Instantly lock and unlock your Bravera debit card, set travel notices and monitor activity - all from digital banking.",
    features: [
      { title: "Instant Lock", copy: "Misplaced your card? Lock it in one tap and unlock it when you find it." },
      { title: "Spending Alerts", copy: "Get notified of transactions as they happen." },
      { title: "Quick Reorder", copy: "Need a replacement? Order a new card without leaving the app." },
    ],
    cta: { label: "Lost or Stolen Card", href: "/security-and-fraud-resources" },
  },
  {
    slug: "/digital-services/contactless-payments",
    title: "Contactless Payments | Bravera Bank",
    category: "Digital Services",
    heading: "Tap. Pay. Move on.",
    intro:
      "Contactless debit payments let you pay at millions of locations with a simple tap - faster, safer and easier than cash.",
    features: [
      { title: "Just Tap", copy: "No PIN, no signature, no waiting - hold your card near the reader and go." },
      { title: "Safer Than Cash", copy: "Chip-and-contactless technology helps reduce fraud exposure." },
      { title: "Everywhere You Are", copy: "Use it at stores, restaurants, transit and more across the region." },
    ],
  },
  {
    slug: "/digital-services/zelle",
    title: "Zelle\u00AE | Bravera Bank",
    category: "Digital Services",
    heading: "Money sent in seconds.",
    intro:
      "Zelle\u00AE is included with Bravera digital banking. Send money to people you trust straight from your checking account - no separate app, no fees.",
    features: [
      { title: "Fast & Free", copy: "Most transfers arrive within minutes, at no cost from Bravera." },
      { title: "Built Into Banking", copy: "Enrolled automatically with online and mobile banking." },
      { title: "Stay Alert", copy: "Only send money to people you know and trust - Zelle is not insured against scams." },
    ],
  },

  /* ---------------------------- Business ---------------------------- */
  {
    slug: "/business/checking",
    title: "Business Checking | Bravera Bank",
    category: "Business",
    heading: "Business checking built around your operation.",
    intro:
      "From main street shops to growing companies, Bravera business checking comes with the tools, insights and local support to run money well.",
    features: [
      { title: "Business Checking", copy: "Accounts designed for the way small and mid-size businesses actually bank." },
      { title: "Analytic Tools", copy: "Understand cash flow with reporting built into digital banking." },
      { title: "Local Advisors", copy: "Real people who know your industry and your community." },
    ],
    cta: { label: "Contact an Advisor", href: "/contact-us" },
  },
  {
    slug: "/business/savings",
    title: "Business Savings | Bravera Bank",
    category: "Business",
    heading: "Make your reserves work.",
    intro:
      "Business savings and CD options help you build reserves, plan for taxes and capture growth when opportunity knocks.",
    features: [
      { title: "Business Savings", copy: "Keep operating reserves liquid and earning." },
      { title: "CDs & Ladders", copy: "Strategy-built terms that match your cash flow calendar." },
      { title: "Treasury Services", copy: "Balance visibility and control across all your business accounts." },
    ],
    cta: { label: "Treasury Login", href: EXT.treasury },
  },
  {
    slug: "/business/loans",
    title: "Business Lending | Bravera Bank",
    category: "Business",
    heading: "Your business helps build stronger communities.",
    intro:
      "Whether you're launching something new, growing your operation or planning what's next, we're here with the financing, expertise and local support to help you move forward.",
    features: [
      { title: "Operating Capital", copy: "Lines of credit and term loans sized to your working capital needs." },
      { title: "Real Estate & Equipment", copy: "Financing to buy, build or equip - with terms that make sense locally." },
      { title: "SBA & Ag Lending", copy: "Specialized programs for agriculture and small business growth." },
    ],
    cta: { label: "Apply for a Loan", href: EXT.loanApply },
  },
  {
    slug: "/business/business-credit-cards",
    title: "Business Credit Cards | Bravera Bank",
    category: "Business",
    heading: "Business cards with real rewards.",
    intro:
      "Bravera business credit cards help you separate business from personal spending, earn rewards on purchases and keep fraud protection close.",
    features: [
      { title: "Rewards Programs", copy: "Earn back on the purchases you're already making." },
      { title: "Expense Control", copy: "Card limits and monitoring tools that keep spending on plan." },
      { title: "Fraud Protection", copy: "Advanced monitoring and a team that answers when it matters." },
    ],
  },
  {
    slug: "/business/digital-business-banking",
    title: "Digital Business Banking | Bravera Bank",
    category: "Business",
    heading: "Run the money side from anywhere.",
    intro:
      "Bravera's digital business banking platform gives you 24/7 access to accounts, payments, reporting and administration - with security built for business.",
    features: [
      { title: "Payments & Transfers", copy: "Schedule ACH, wires and internal moves on your timetable." },
      { title: "Reporting", copy: "Statements, balances and cash-flow insight at your fingertips." },
      { title: "Administration", copy: "Manage users, permissions and limits without a branch visit." },
    ],
    cta: { label: "Login", href: EXT.treasury },
  },
  {
    slug: "/business/payables",
    title: "Payables | Bravera Bank",
    category: "Business",
    heading: "Pay vendors with precision.",
    intro:
      "Automate bill pay with ACH, positive pay and check services that keep your payables accurate, secure and on time.",
    features: [
      { title: "ACH & Wires", copy: "Send vendor payments efficiently, domestically and internationally." },
      { title: "Check Services", copy: "Positive pay and check imaging protect against fraud and loss." },
      { title: "Automation", copy: "Recurring payments and approval workflows save hours each week." },
    ],
    cta: { label: "Reorder Checks", href: EXT.mschecks },
  },
  {
    slug: "/business/receivables",
    title: "Receivables | Bravera Bank",
    category: "Business",
    heading: "Get paid faster, every time.",
    intro:
      "Lockbox, merchant and remote deposit services help your customers pay the way they want - and get cash into your business faster.",
    features: [
      { title: "Lockbox", copy: "Outsource check processing and accelerate availability." },
      { title: "Merchant Services", copy: "Card acceptance built for retail, restaurant and field service." },
      { title: "Remote Deposit", copy: "Deposit checks from your office or anywhere with your phone." },
    ],
  },
  {
    slug: "/business/fraud-prevention",
    title: "Business Fraud Prevention | Bravera Bank",
    category: "Business",
    heading: "Stop fraud before it costs you.",
    intro:
      "Business payment fraud is getting more sophisticated. Bravera's tools and advisors help you build layers of protection around your money.",
    features: [
      { title: "Positive Pay & Filters", copy: "Match issued checks against what actually clears." },
      { title: "Call Verification", copy: "Confirm wire and payment requests before money moves." },
      { title: "Training", copy: "Your team learns to spot impersonation, BEC and invoice scams." },
    ],
  },

  /* ------------------------------- Ag ------------------------------- */
  {
    slug: "/ag/agrichecking",
    title: "Ag Checking | Bravera Bank",
    category: "Ag",
    heading: "Ag checking that keeps pace with the season.",
    intro:
      "From input purchases to grain checks, Bravera ag checking is built around the rhythm of agricultural life in North Dakota, Montana and Minnesota.",
    features: [
      { title: "Ag Checking", copy: "Accounts designed for producers, with seasonal cash flow in mind." },
      { title: "Drafts & Debit", copy: "Pay for inputs and operating expenses your way." },
      { title: "Ag Advisors", copy: "Talk lending and cash flow with people who know the ground you work." },
    ],
    cta: { label: "Contact an Advisor", href: "/contact-us" },
  },
  {
    slug: "/ag/savings",
    title: "Ag Savings | Bravera Bank",
    category: "Ag",
    heading: "Store the good years for the ones that test you.",
    intro:
      "Ag savings and CD options help producers build stability between seasons - and plan for what's next with confidence.",
    features: [
      { title: "Savings & CDs", copy: "Park operating reserves at rates that respect your patience." },
      { title: "Grain Marketing Accounts", copy: "Coordinate marketing proceeds with your lending team." },
      { title: "Estate Readiness", copy: "Work with Bravera Wealth on trust and succession planning." },
    ],
    cta: { label: "Start Planning", href: "/wealth" },
  },
  {
    slug: "/ag/ag-loans",
    title: "Ag Loans | Bravera Bank",
    category: "Ag",
    heading: "Financing rooted in real relationships.",
    intro:
      "Operating lines, crop insurance plans, equipment and real estate - Bravera ag loans are underwritten by lenders who understand agriculture.",
    features: [
      { title: "Operating Loans", copy: "Working capital for inputs, livestock and seasonal needs." },
      { title: "Equipment & Real Estate", copy: "Finance machinery and ground with local terms." },
      { title: "Farm Ownership Transition", copy: "Plans that help the next generation step up." },
    ],
    cta: { label: "Apply for a Loan", href: EXT.loanApply },
  },
  {
    slug: "/ag/credit-cards",
    title: "Ag Credit Cards | Bravera Bank",
    category: "Ag",
    heading: "Cards made for the operation.",
    intro:
      "Bravera ag credit cards help track operating expenses, earn rewards and keep purchase records clean at tax time.",
    features: [
      { title: "Expense Tracking", copy: "Clean categorization for inputs, repairs and travel." },
      { title: "Rewards", copy: "Value on the spend you already do." },
      { title: "Security", copy: "Card controls and monitoring from digital banking." },
    ],
  },
  {
    slug: "/ag/agribusiness",
    title: "Agribusiness | Bravera Bank",
    category: "Ag",
    heading: "More than a farm loan.",
    intro:
      "Agribusiness services support the whole enterprise - from the field to the balance sheet, with lending, deposit and insurance solutions working together.",
    features: [
      { title: "Enterprise Lending", copy: "Credit structures for diversified and growing ag operations." },
      { title: "Risk Management", copy: "Crop and farm insurance guidance through Bravera Insurance." },
      { title: "Wealth & Trust", copy: "Build the legacy side of the operation with Bravera Wealth." },
    ],
    cta: { label: "Talk to an Ag Advisor", href: "/contact-us" },
  },
  {
    slug: "/ag/online-and-mobile-banking",
    title: "Ag Online & Mobile Banking | Bravera Bank",
    category: "Ag",
    heading: "Bank from the field or the office.",
    intro:
      "Ag digital banking gives producers 24/7 access to accounts, transfers and payments - whether they're at the kitchen table or the co-op.",
    features: [
      { title: "Mobile Access", copy: "Check balances, deposit checks and move money on the go." },
      { title: "Payments", copy: "Pay bills and transfer between operating accounts anytime." },
      { title: "Security", copy: "Alerts and controls that protect your operation's money." },
    ],
    cta: { label: "Login", href: EXT.treasury },
  },
  {
    slug: "/ag/payables",
    title: "Ag Payables | Bravera Bank",
    category: "Ag",
    heading: "Pay input bills on time, every time.",
    intro:
      "Ag payables tools - ACH, check and wire services - help you manage input costs, custom work and land payments with less friction.",
    features: [
      { title: "Bill Pay", copy: "Schedule recurring payments to grain elevators, co-ops and utilities." },
      { title: "Check Controls", copy: "Positive pay protects against altered or fraudulent checks." },
      { title: "Seasonal Planning", copy: "Time payments to your revenue calendar." },
    ],
    cta: { label: "Reorder Checks", href: EXT.mschecks },
  },
  {
    slug: "/ag/receivables",
    title: "Ag Receivables | Bravera Bank",
    category: "Ag",
    heading: "Collect what's owed, faster.",
    intro:
      "From grain checks to custom work invoices, Bravera receivables services help ag operations get paid quickly and keep accurate records.",
    features: [
      { title: "Lockbox & Deposit", copy: "Accelerate check availability and cut bank trips." },
      { title: "Remote Deposit", copy: "Deposit checks from the office, home or field." },
      { title: "Records", copy: "Clean imaging and statements for tax season." },
    ],
  },
  {
    slug: "/ag/fraud-prevention",
    title: "Ag Fraud Prevention | Bravera Bank",
    category: "Ag",
    heading: "Protect the operation's money.",
    intro:
      "Ag businesses are targets for wire fraud, impersonation and check tampering. Bravera's tools and advisors help you stay several steps ahead.",
    features: [
      { title: "Wire Verification", copy: "Callback procedures that stop fraudulent payment requests." },
      { title: "Check Security", copy: "Positive pay and secure check stock options." },
      { title: "Scam Awareness", copy: "Practical guidance for grain scams, impersonation and phishing." },
    ],
  },

  /* ------------------------------ Wealth ----------------------------- */
  {
    slug: "/wealth",
    title: "Bravera Wealth | Bravera Bank",
    category: "Wealth",
    heading: "Wealth management, rooted in community.",
    intro:
      "Navigate the future with confidence and work toward your long-term goals. Bravera Wealth brings planning, investing, trust and retirement services together under one local roof.",
    features: [
      { title: "Retirement Planning", copy: "Build confidence for what's next - income strategies, IRAs and 401(k)s." },
      { title: "Estate & Trust", copy: "Protect what you've built and pass it on intentionally." },
      { title: "Planning + Investing", copy: "Goal-driven portfolios managed with care and transparency." },
    ],
    cta: { label: "Start Planning", href: "/wealth/planning-and-investing" },
    disclaimer: WEALTH_DISCLAIMER,
  },
  {
    slug: "/wealth/trust-administration",
    title: "Trust & Mineral Administration | Bravera Wealth",
    category: "Wealth",
    heading: "Stewardship for generations.",
    intro:
      "Trust administration and mineral management services help families and landowners administer assets responsibly - across generations and across the Bakken.",
    features: [
      { title: "Trust Administration", copy: "Professional, transparent administration of personal and family trusts." },
      { title: "Mineral Management", copy: "Leasing, royalty accounting and title work for mineral owners." },
      { title: "Succession Planning", copy: "Plans that move wealth and responsibility forward smoothly." },
    ],
    cta: { label: "Mineral Management Login", href: EXT.mineral },
    disclaimer: WEALTH_DISCLAIMER,
  },
  {
    slug: "/wealth/retirement-planning",
    title: "Retirement Planning | Bravera Wealth",
    category: "Wealth",
    heading: "We don't just plan retirements. We help build confidence for what's next.",
    intro:
      "Plan for your future with Bravera Wealth's retirement planning and trust services - income strategies, IRAs, employer plans and the discipline to stay the course.",
    features: [
      { title: "Income Planning", copy: "Model the years ahead and build a distribution plan you can trust." },
      { title: "IRAs & Employer Plans", copy: "Rollovers, contributions and 24/7 plan access for your team." },
      { title: "Social Security Strategy", copy: "Time claims wisely alongside pensions and savings." },
    ],
    cta: { label: "Employer Sponsored Retirement Plan", href: EXT.csr24 },
    disclaimer: WEALTH_DISCLAIMER,
  },
  {
    slug: "/wealth/estate-planning",
    title: "Estate Planning | Bravera Wealth",
    category: "Wealth",
    heading: "Leave more than an inheritance.",
    intro:
      "Thoughtful estate planning protects your family, clarifies your wishes and reduces the burden on the people you love. Bravera works alongside your attorney to make it work.",
    features: [
      { title: "Wills & Beneficiaries", copy: "Keep beneficiary designations aligned with your overall plan." },
      { title: "Trust Services", copy: "Avoid probate and provide for loved ones with intention." },
      { title: "Charitable Giving", copy: "Leave a legacy that reflects your values." },
    ],
    cta: { label: "Personal Trust Login", href: EXT.accountPlan },
    disclaimer: WEALTH_DISCLAIMER,
  },
  {
    slug: "/wealth/planning-and-investing",
    title: "Planning + Investing | Bravera Wealth",
    category: "Wealth",
    heading: "A plan first. Investments second.",
    intro:
      "Bravera Wealth builds goal-driven investment strategies and manages them with the Equipt digital platform - transparency, guidance and local advice.",
    features: [
      { title: "Goal-Based Portfolios", copy: "Strategies built around your timeline, not someone else's model." },
      { title: "Equipt Platform", copy: "See holdings, performance and planning data online, anytime." },
      { title: "Advisor Guidance", copy: "Regular check-ins with the people managing your money." },
    ],
    cta: { label: "Planning + Investing Login (Equipt)", href: EXT.equipt },
    disclaimer: WEALTH_DISCLAIMER,
  },

  /* ---------------------------- Insurance ---------------------------- */
  {
    slug: "/insurance",
    title: "Bravera Insurance | Bravera Bank",
    category: "Insurance",
    heading: "Protecting what matters most.",
    intro:
      "Offering personal and business solutions to help protect what's important to you. Bravera Insurance advisors take the time to understand your unique needs.",
    features: [
      { title: "Personal Insurance", copy: "Auto, home, life and more - coverage that fits real life." },
      { title: "Business Insurance", copy: "Commercial solutions for the operations that power communities." },
      { title: "Farm & Ranch", copy: "Coverage built for agriculture, from equipment to liability." },
    ],
    cta: { label: "Quotes & Claims", href: "/quotes-and-claims" },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/insurance/personal",
    title: "Personal Insurance | Bravera Insurance",
    category: "Insurance",
    heading: "Coverage for the life you've built.",
    intro:
      "Auto, home, renters, life and umbrella policies from advisors who live in your communities - and answer the phone when you need them.",
    features: [
      { title: "Auto & Home", copy: "Bundle policies and get a real review of what you own." },
      { title: "Life Insurance", copy: "Term and permanent options that protect the people who depend on you." },
      { title: "Umbrella", copy: "Extra liability protection for big moments." },
    ],
    cta: { label: "Get a Quote", href: "/quotes-and-claims" },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/insurance/business-insurance",
    title: "Business Insurance | Bravera Insurance",
    category: "Insurance",
    heading: "Trusted advisors for business risk.",
    intro:
      "At Bravera, we're more than just insurance experts - we're your trusted advisors. With years of experience across a wide range of industries, our team provides tailored solutions that help your business thrive.",
    features: [
      { title: "Commercial Property & Liability", copy: "Coverage that matches how your business actually operates." },
      { title: "Workers Compensation", copy: "Protect your team and keep operations compliant." },
      { title: "Group Benefits", copy: "Health, vision and dental packages that help you recruit and retain." },
    ],
    cta: { label: "Get a Quote", href: "/quotes-and-claims" },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/insurance/group-benefits",
    title: "Group Benefits | Bravera Insurance",
    category: "Insurance",
    heading: "Benefits your people will actually use.",
    intro:
      "Employer-sponsored health, vision, dental and life benefits designed for small and mid-size teams - with guidance as costs evolve.",
    features: [
      { title: "Health Plans", copy: "Plan designs balanced for cost, access and employee choice." },
      { title: "Compliance Support", copy: "Stay current on changing benefits requirements." },
      { title: "Wellness Resources", copy: "Engagement tools that make benefits work harder." },
    ],
    cta: { label: "Talk to Benefits", href: "/contact-us" },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/insurance/farm-and-ranch",
    title: "Farm & Ranch Insurance | Bravera Insurance",
    category: "Insurance",
    heading: "Insurance that speaks producer.",
    intro:
      "From crop and livestock to farm property and liability, Bravera's farm and ranch team helps producers protect what they've worked a lifetime to build.",
    features: [
      { title: "Farm Property", copy: "Coverage for buildings, machinery and equipment." },
      { title: "Crop & Livestock", copy: "Programs built around agricultural risk." },
      { title: "Ag Liability", copy: "Protect the operation and the land." },
    ],
    cta: { label: "Get a Quote", href: "/quotes-and-claims" },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/insurance/after-hours-claims-reporting",
    title: "After-Hours Claims Reporting",
    category: "Insurance",
    heading: "Claims help doesn't clock out.",
    intro:
      "Report Bravera Insurance claims after hours and on weekends. Have your policy number handy and a claims specialist will guide you through next steps.",
    features: [
      { title: "24/7 Reporting", copy: "Reach an answering service that logs your claim right away." },
      { title: "What to Have Ready", copy: "Policy number, date of loss and basic details speed things up." },
      { title: "Follow Up", copy: "Your assigned adjuster follows first thing the next business day." },
    ],
    cta: { label: "Claims Portal", href: EXT.csr24 },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/quotes-and-claims",
    title: "Insurance Quotes & Claims | Bravera Insurance",
    category: "Insurance",
    heading: "Get covered. Or get it handled.",
    intro:
      "Request an insurance quote or report a claim - Bravera Insurance makes both simple, with local advisors who follow through.",
    features: [
      { title: "Request a Quote", copy: "Tell us what you need protection for and we'll shop it for you." },
      { title: "Report a Claim", copy: "Personal and business claims can be reported any time." },
      { title: "Renewals", copy: "Review coverage before it renews so nothing slips." },
    ],
    cta: { label: "Claims Portal", href: EXT.csr24 },
    disclaimer: INS_DISCLAIMER,
  },
  {
    slug: "/payment",
    title: "Make a Payment | Bravera Bank",
    category: "Digital Services",
    heading: "Pay your loan or card, your way.",
    intro:
      "Make payments to Bravera loans and credit cards online, by phone or in person at any branch. Autopay is available for peace of mind.",
    features: [
      { title: "Online Payments", copy: "Log in to digital banking to pay from your checking account." },
      { title: "Autopay", copy: "Never miss a due date with scheduled payments." },
      { title: "In Branch", copy: "Hand it to a neighbor at any Bravera location." },
    ],
    cta: { label: "Login to Pay", href: EXT.treasury },
  },

  /* ------------------------------ About ------------------------------ */
  {
    slug: "/about/why-bravera",
    title: "Why Bravera? | Bravera Bank",
    category: "About",
    heading: "Building communities that thrive beyond banking.",
    intro:
      "Bravera is committed to the people, businesses and hometowns we proudly serve. We help businesses grow, families thrive and local organizations create stronger hometowns - because our customers create opportunities for everyone.",
    features: [
      { title: "Local Decisions", copy: "Your relationship with Bravera stays local - from application to approval." },
      { title: "Community Commitment", copy: "Sponsorships, scholarships and volunteer time are built into who we are." },
      { title: "Complete Financial Partner", copy: "Bank, insurance and wealth services working together for you." },
    ],
    cta: { label: "Meet Our Team", href: "/about/meet-our-team" },
    secondaryCta: { label: "See Careers", href: "/about/careers" },
  },
  {
    slug: "/news-and-blog",
    title: "News & Blog | Bravera Bank",
    category: "About",
    heading: "News, Resources & Community Impact.",
    intro:
      "Stories from around Bravera's communities - business features, financial education, team honors and the events that make hometowns stronger.",
    features: [],
  },
  {
    slug: "/about/careers",
    title: "Careers | Bravera Bank",
    category: "About",
    heading: "Build a career built on community.",
    intro:
      "At Bravera, you're not a number - you're a neighbor. Explore careers in banking, lending, insurance, wealth and operations across North Dakota, Montana and Minnesota.",
    features: [
      { title: "Real Growth", copy: "Training, mentorship and room to move up from within." },
      { title: "Community Roots", copy: "Work where you live - and see the difference it makes." },
      { title: "Benefits", copy: "Competitive pay, group benefits and a culture that cares." },
    ],
    cta: { label: "See Open Roles", href: EXT.infovisa },
  },
  {
    slug: "/about/meet-our-team",
    title: "Meet Our Team | Bravera Bank",
    category: "About",
    heading: "The people behind the path forward.",
    intro:
      "Bravera's team spans bankers, lenders, advisors, insurance professionals and storytellers - neighbors first, professionals always.",
    features: [
      { title: "Leadership", copy: "Experienced bankers committed to community-first banking." },
      { title: "Local Advisors", copy: "The faces you'll see in branches across ND, MT and MN." },
      { title: "Specialists", copy: "Lending, wealth, insurance and business banking experts." },
    ],
    cta: { label: "Join the Team", href: "/about/careers" },
  },
  {
    slug: "/contact-us",
    title: "Contact Us | Bravera Bank",
    category: "About",
    heading: "Talk to a neighbor.",
    intro:
      "Questions about accounts, loans, insurance or wealth? Reach Bravera by phone, visit a branch or send a note - a real person will respond.",
    features: [
      { title: "Call Us", copy: "1-877-483-6811 - Mon-Fri 8am-5pm, Sat 9am-1pm." },
      { title: "Headquarters", copy: "220 1st Ave. W, Dickinson, ND 58601." },
      { title: "Find a Branch", copy: "27 locations across North Dakota, Montana and Minnesota." },
    ],
    cta: { label: "Locations & ATMs", href: "/locations" },
  },
  {
    slug: "/security-and-fraud-resources",
    title: "Privacy & Security | Bravera Bank",
    category: "About",
    heading: "Your security is our business.",
    intro:
      "Bravera uses bank-grade encryption, alerts and monitoring to protect your accounts. Learn how to spot scams, secure your digital banking and report suspicious activity.",
    features: [
      { title: "Report Fraud", copy: "Lost or stolen card? Call immediately - we're available 24/7." },
      { title: "Scam Awareness", copy: "Banks and government never ask for passwords or gift cards." },
      { title: "Privacy Practices", copy: "Read how we collect, use and protect your information." },
    ],
    cta: { label: "Lost or Stolen Card", href: "/digital-services/card-management" },
    secondaryCta: { label: "Privacy Notice (PDF)", href: EXT.privacyPdf },
  },
  {
    slug: "/terms-of-service",
    title: "Terms of Service | Bravera Bank",
    category: "About",
    heading: "Terms of Service.",
    intro:
      "These terms govern use of bravera.bank and its digital services. By using this site and our online banking, you agree to them. These terms apply to this site and our online banking.",
    sections: [
      { heading: "Use of the Site", copy: "Content on this site is provided for informational purposes. Content on this site is provided for informational purposes." },
      { heading: "Digital Banking", copy: "Online banking use is governed by your account agreements and Bravera's online banking terms, available at any branch or through secure.bravera.bank." },
      { heading: "Deposits", copy: "Deposit products are provided by Bravera Bank, Member FDIC. Equal Housing Lender." },
    ],
  },
  {
    slug: "/usa-patriot-act",
    title: "USA PATRIOT Act | Bravera Bank",
    category: "About",
    heading: "USA PATRIOT Act Notice.",
    intro:
      "Federal law requires all financial institutions to obtain, verify and record information that identifies each person who opens an account. This notice explains what that means for Bravera customers.",
    sections: [
      { heading: "Why We Ask", copy: "When you open an account, we ask for your name, address, date of birth and other information that will allow us to identify you. We may also ask to see a driver's license or other identifying documents." },
      { heading: "How We Use It", copy: "Your information helps us comply with federal law, protect against identity theft, fraud and money laundering, and maintain the security of your accounts." },
      { heading: "Questions", copy: "If you have questions about the USA PATRIOT Act, please ask any Bravera team member or call 1-877-483-6811." },
    ],
  },
  {
    slug: "/referral-program",
    title: "Referral Program | Bravera Bank",
    category: "Personal",
    heading: "Refer a friend, get $200.",
    intro:
      "Help your friends forge a new path with Bravera and you can earn $200. When you refer friends and family to Bravera Bank and they open a personal Bravera checking account, you'll both get $200.",
    features: [
      { title: "1. Share Your Referral", copy: "Give a friend or family member your referral information at any branch or by phone." },
      { title: "2. They Open an Account", copy: "Your referral opens a personal Bravera checking account and meets the program requirements." },
      { title: "3. You Both Earn", copy: "You get $200 and so do they. Simple as that." },
    ],
    cta: { label: "Open an Account", href: EXT.opennow },
  },
  {
    slug: "/locations",
    title: "Locations & ATMs | Bravera Bank",
    category: "About",
    heading: "27 locations. One community.",
    intro:
      "Bravera serves North Dakota, Montana and Minnesota from Bismarck to Billings, Watford City to Kerkhoven. Find a branch, meet an advisor or grab an ATM near you.",
    features: [],
    cta: { label: "Call 1-877-483-6811", href: "tel:1-877-483-6811" },
  },
];

export const PAGE_BY_SLUG = new Map(PAGES.map((p) => [p.slug, p]));
export const ARTICLE_BY_SLUG = new Map(ARTICLES.map((a) => [a.slug, a]));
export const CITY_BY_SLUG = new Map(CITIES.map((c) => [c.slug, c]));
