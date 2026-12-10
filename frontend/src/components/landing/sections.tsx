import Link from "next/link";
import type { CSSProperties } from "react";
import { CoffeeBranch } from "@/components/illustrations";
import { Logo } from "@/components/logo";
import { Flip, type Stage } from "./flip";
import { InView, Land, Word } from "./motion";
import { Lot, Pack, Plot, Receipt } from "./story";

/*
 * The public landing page, top to bottom. Rules: frontend/DESIGN.md, "The public page".
 * The layout is the product's own: the branch. An open cream ground, one drawn branch, words standing on the
 * ground, and things hanging from a twig with a cherry and a leaf. The owner asked (8 Dec 2026) for the premium
 * feel of the Framer template "Fizz" on top of that, not its layout: a floating bar, a band of moving words,
 * a record that swaps as the page scrolls, one band of flat colour with big figures, and the name set huge at the foot.
 * Every screen is one window tall and holds all of its own content.
 *
 * After the audit of 9 Dec 2026 (docs/AUDIT_2026-12-08.md, U5 and U6) the page also keeps these rules:
 * only two things move without end, the band of words and the sway of the branch; nothing on the page is numbered;
 * headings have no small label above them; and nothing sits in a card.
 */

const plain = "inline-flex min-h-11 items-center font-medium no-underline underline-offset-8 hover:underline";

// The sample evidence pack: a fixed, labelled sample that /share shows with no server (components/shared-pack.tsx).
const SAMPLE_PACK = "/share/sample";

/**
 * The floating bar: logo, the parts of the page, and the one way in. It is solid, so nothing shows through it.
 * "Sign in" is drawn in outline here, so the one filled button on the first screen is the sample pack.
 */
export function Bar() {
  return (
    <header className="lp-bar">
      <Link href="/" aria-label="Mwanyi Ai, top of the page" className="inline-flex min-h-11 items-center no-underline">
        <Logo size={20} />
      </Link>
      <nav aria-label="On this page" className="flex items-center gap-7 max-md:hidden">
        <a href="#story" className={plain}>Records</a>
        <a href="#hands" className={plain}>Who uses it</a>
        <a href="#rules" className={plain}>Rules</a>
        <a href="#questions" className={plain}>Questions</a>
        <Link href="/market-board" className={plain}>Prices</Link>
      </nav>
      <Link href="/login" className="lp-btn lp-btn-line lp-btn-small">Sign in</Link>
    </header>
  );
}

const TICKER = ["Robusta", "Arabica", "Grown in Uganda", "Traced to the plot", "Sealed for the EUDR", "Works with no network"];

/**
 * A thin band of moving words along the foot of the first screen. Written twice so it loops with no gap.
 * Open space parts the phrases. There is no dot between them.
 */
function Ticker() {
  const run = (hidden: boolean) => (
    <span className="lp-ticker-run" aria-hidden={hidden || undefined}>
      {TICKER.map((w) => <span key={w} className="lp-ticker-word">{w}</span>)}
    </span>
  );
  return (
    <div className="lp-ticker" aria-hidden="true">
      <div className="lp-ticker-track font-display">{run(false)}{run(true)}</div>
    </div>
  );
}

/**
 * The first screen, the same open scene as sign-in: the branch crosses the top of the window and sways a
 * little, the headline stands on the ground, and the way in is beside it. The branch has a space of its own,
 * so no leaf touches a letter.
 *
 * Changed after the audit of 9 Dec 2026 (U5). The headline, the two lines about the product and the two ways on
 * are one group, and the headline is the largest thing on the screen. On a wide window the group stands at the
 * left and both pictures keep to the right: the branch above, the beans under it. On a phone the branch fills
 * the room above the group and sits right on top of it. The first button opens a sample evidence pack, because
 * a visitor has nothing to sign in to; "Sign in" comes second.
 *
 * The group arrives by CSS alone (.lp-hero-rise and .lp-arrive in landing.css), not by Motion. Motion only starts
 * once the page's script has run, which on a slow phone connection can take seconds, and until then a Motion
 * arrival is held invisible. A CSS arrival starts with the first paint, and the markup is the same on the server
 * and in the browser, so there is nothing for React to correct.
 */
export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="lp-scene lp-hero">
      <div className="lp-hero-branch" aria-hidden="true">
        {/* The branch is drawn as large as its room allows. See .lp-hero-branch-fit in landing.css. */}
        <div className="lp-hero-branch-fit">
          <CoffeeBranch className="lp-sway block h-full w-full text-foreground" />
        </div>
      </div>
      {/* Beans and grounds, as if dropped from the branch above them: a cut-out, so it lies on the cream. Wide windows only. */}
      <div className="lp-hero-burst" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src="/images/beans-burst.webp" alt="" width={670} height={731} loading="lazy" decoding="async" />
      </div>
      <div className="lp-hero-ground">
        {/* The three lines are set by hand, so the headline breaks the same way at every size. */}
        <h1 id="hero-title" className="lp-hero-title">
          <span className="block overflow-clip pt-[0.08em]">
            <span className="lp-hero-rise block">Every bag,<br />back to<br />its plot.</span>
          </span>
        </h1>
        <p className="lp-arrive max-w-[30rem] text-[16px] leading-[1.45] lg:text-[18px]" style={{ "--i": 2 } as CSSProperties}>
          Mwanyi Ai records the plot, the delivery and the lot for Robusta and Arabica grown in Uganda,
          then seals the evidence an EU buyer needs under the deforestation regulation, the EUDR.
        </p>
        <div className="lp-arrive flex flex-wrap items-center gap-x-6 gap-y-1" style={{ "--i": 3 } as CSSProperties}>
          <Link href={SAMPLE_PACK} className="lp-btn lp-btn-filled">See a sample evidence pack</Link>
          <Link href="/login" className="lp-link">Sign in</Link>
        </div>
      </div>
      <Ticker />
    </section>
  );
}

const STAGES: Stage[] = [
  {
    word: "Plot", tone: "cream", title: "The plot boundary", record: <Plot />,
    photo: { src: "/images/uganda-hills.webp", width: 1000, height: 667 },
    caption: "A field agent walks the edge of the garden with a phone. The app keeps the true outline and its coordinates, and refuses a GPS reading weaker than 20 m.",
  },
  {
    word: "Receipt", tone: "sand", title: "The receipt", record: <Receipt />,
    photo: { src: "/images/export-sacks.webp", width: 1000, height: 561 },
    caption: "Each delivery is weighed, graded and tied to the plot it grew on. The receipt saves with no network and sends itself later. A farmer with a phone number gets it by SMS.",
  },
  {
    word: "Lot", tone: "green", title: "The lot", record: <Lot />,
    photo: { src: "/images/roaster-drum.webp", width: 800, height: 1067 },
    caption: "Receipts are grouped into batches, mill lots and an export lot. Coffee from mapped, screened plots stays in its own stream, and the app refuses to mix other coffee into it.",
  },
  {
    word: "Pack", tone: "ink", title: "The sealed evidence pack", record: <Pack />,
    photo: { src: "/images/container-ship.webp", width: 1000, height: 562 },
    caption: "The exporter issues one pack for the lot: plot coordinates ready for the EU Information System, the chain of custody, the screening report and a checksum for every file.",
  },
];

/** One delivery followed through the four records. The records are examples, and the last line says so. */
export function Story() {
  return <Flip stages={STAGES} />;
}

// Each sentence starts with who does the work. There is no small label above the place name any more (U6).
const WORK: { where: string; who: string; hands: string; what: string; ripe: boolean; photo: string }[] = [
  {
    where: "In the garden", who: "Field agent", hands: "Plot and consent", ripe: false, photo: "/images/farm-hillside.webp",
    what: "The field agent registers the farmer, records the farmer's consent, and walks the plot boundary. All of it works with no network.",
  },
  {
    where: "At the buying post", who: "Buying clerk", hands: "Receipt", ripe: false, photo: "/images/drying-beds.webp",
    what: "The clerk weighs and grades each delivery and gives a receipt. A photo of the sample can be sent for an AI defect estimate, but the clerk's grade stays the record.",
  },
  {
    where: "At the office", who: "Exporter or cooperative", hands: "Lot and evidence pack", ripe: true, photo: "/images/roaster-drum.webp",
    what: "The exporter or cooperative reviews the plots that screening flagged, groups receipts into lots, keeps the EU stream apart, and issues the evidence pack.",
  },
  {
    where: "In Europe", who: "Importer", hands: "The opened pack", ripe: false, photo: "/images/container-ship.webp",
    what: "The importer opens the pack from a link the exporter sends. No account is needed. The link expires and the exporter can withdraw it.",
  },
];

/**
 * Who does what, as a relay. Redone on 10 Dec 2026: the owner found four columns of text under a twig "very basic".
 *
 * Four tall strips stand side by side, one for each pair of hands, each a photo of where the work happens,
 * hanging under a cherry on one twig. One strip stands open at a time: the office, where the pack is issued, until
 * a pointer rests on another. The open strip widens and shows its sentence; the others keep their place name,
 * who works there, and what they hand on. Phones list the four one under another, each with a small round photo,
 * and every sentence shows.
 *
 * Every word is in the page from the start and only moves into place (Land): nothing starts see-through
 * (audit of 9 Dec 2026). A closed strip hides its sentence from sight only, so a screen reader reads all four.
 */
export function Hands() {
  return (
    <section id="hands" aria-labelledby="hands-title" className="lp-scene lp-hands">
      <div className="lp-hands-top">
        <h2 id="hands-title" className="lp-hands-title font-display"><Word>Four hands, one record</Word></h2>
        <p className="lp-hands-lede">One record passes from hand to hand, from the garden to Europe. Nobody types it twice.</p>
      </div>
      <ol className="lp-relay">
        {WORK.map((w, i) => (
          <li key={w.where} className="lp-relay-leg" data-ripe={w.ripe ? "" : undefined}>
            <span aria-hidden="true" className="lp-relay-cherry" />
            <Land i={i} className="lp-relay-body">
              <span className="lp-relay-photo" aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
                <img src={w.photo} alt="" loading="lazy" decoding="async" />
              </span>
              <span className="lp-relay-no num" aria-hidden="true">0{i + 1}</span>
              <h3 className="lp-relay-where font-display">{w.where}</h3>
              <p className="lp-relay-who">{w.who}. <span className="lp-relay-hands">Hands on: {w.hands}</span></p>
              <p className="lp-relay-what">{w.what}</p>
            </Land>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Each figure is a rule the product enforces or a format it writes. None is a measured result.
const FIGURES: { figure: string; unit?: string; means: string }[] = [
  { figure: "6", means: "decimal places in every plot coordinate, the precision the EUDR asks for." },
  { figure: "20", unit: "m", means: "is the weakest GPS reading the app will save. Anything worse is refused." },
  { figure: "4", unit: "ha", means: "and larger: the whole boundary is walked. A smaller plot may be one point." },
  { figure: "0", means: "bars of signal needed to weigh coffee and give a receipt. It sends later." },
];

/**
 * The rules the app keeps. Redone on 10 Dec 2026: the owner asked for a redo of the four figures on a verdigris
 * band, which ran past one screen and read as a statistics strip.
 *
 * Now one screen on espresso: first light over the hills, cut as an arch (the sun's own shape), on the left,
 * and the four rules as a short ruled list on the right, each a big figure with its sentence beside it.
 * The sentence carries on from the figure, so each rule reads as one line: "6 decimal places in every plot
 * coordinate". Phones put the arch above the list, shorter.
 */
export function Rules() {
  return (
    <section id="rules" aria-labelledby="rules-title" className="lp-scene lp-ink lp-rules-scene">
      <InView className="lp-rules-sun" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src="/images/sunrise-ridges.webp" alt="" width={1600} height={1000} loading="lazy" decoding="async" />
      </InView>
      <div className="lp-rules-body">
        <h2 id="rules-title" className="lp-rules-title font-display"><Word>The rules it keeps</Word></h2>
        <ol className="lp-rules">
          {FIGURES.map((f, i) => (
            <li key={f.means} className="lp-rule">
              <Land i={i}>
                <p className="lp-rule-line">
                  <span className="lp-rule-figure num font-display">
                    {f.figure}{f.unit && <span className="ml-[0.06em] text-[0.4em]">{f.unit}</span>}
                  </span>
                  {" "}
                  <span className="lp-rule-means">{f.means}</span>
                </p>
              </Land>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: "Does it work where there is no network?",
    a: "Yes. Registering a farmer, walking a plot, buying coffee and giving a receipt all work offline on the phone. Records are kept on the phone and send themselves when the network returns. The app always shows how many are still waiting.",
  },
  {
    q: "Does the farmer need a smartphone?",
    a: "No. The agent or clerk holds the phone. A farmer who gives a mobile number gets each receipt by SMS, and it may be a shared family phone.",
  },
  {
    q: "What does an EU buyer receive?",
    a: "One ZIP file for the lot. It holds the plot coordinates as GeoJSON for upload to the EU Information System, the chain of custody, the deforestation screening report, the legality answers, and a manifest with a checksum for every file.",
  },
  {
    q: "Is an evidence pack a statement that the coffee is compliant?",
    a: "No. It is evidence the importer uses for their own due diligence under Regulation (EU) 2023/1115. The decision stays with the importer.",
  },
  {
    q: "What happens to coffee from plots that are not mapped?",
    a: "It is bought and recorded like any other coffee, in the conventional stream. Conventional coffee is not an error. The app only refuses to mix it into a lot that is marked EU segregated.",
  },
  {
    q: "What does the AI do?",
    a: "Two things, both as estimates. It looks at a photo of a coffee sample and estimates defects, and it looks at a photo of a leaf, berry or twig and names what it sees and how sure it is. A person's grade and an agronomist's advice stay the record.",
  },
];

/** Questions: one open at a time, so the list always fits its screen. */
export function Questions() {
  return (
    <section id="questions" aria-labelledby="questions-title" className="lp-scene">
      <h2 id="questions-title" className="lp-head"><Word>Questions</Word></h2>
      {/* Roasted beans falling down the left edge, where a wide window leaves room beside the list. */}
      <InView className="lp-faq-beans" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src="/images/beans-falling.webp" alt="" width={481} height={978} loading="lazy" decoding="async" />
      </InView>
      {/* A cherry branch at the edge, where a wide window leaves room beside the list. */}
      <InView className="lp-faq-branch" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src="/images/cherry-branch.webp" alt="" width={436} height={883} loading="lazy" decoding="async" />
      </InView>
      {/* The list only moves into place and is never see-through, so it can be read before the page's script has run. */}
      <Land className="lp-faq">
        {QUESTIONS.map((item, i) => (
          <details key={item.q} name="lp-faq" open={i === 0}>
            <summary><h3 className="font-sans text-[16px] font-semibold normal-case leading-snug tracking-normal lg:text-[18px]">{item.q}</h3></summary>
            <p className="max-w-[44rem] pb-4 text-[14px] leading-[1.45] text-muted-foreground lg:text-[16px]">{item.a}</p>
          </details>
        ))}
      </Land>
    </section>
  );
}

/** The foot: how to get in, and the name set as wide as the window. */
export function Foot() {
  return (
    <footer id="contact" className="lp-scene lp-ink lp-foot">
      <div className="flex flex-1 items-center justify-between gap-10">
        {/* Words only move into place, never fade, so they can be read before the page's script has run. */}
        <Land className="flex max-w-[36rem] flex-col items-start gap-4">
          <h2 className="font-display text-[clamp(30px,4.4vw,56px)] leading-[0.95]">Get access</h2>
          <p className="text-[16px] leading-[1.45] lg:text-[18px]">
            There is no form to fill. If your exporter or cooperative already uses Mwanyi Ai, ask their
            office to add your mobile number, then sign in with it. Buying coffee from Uganda? Ask your
            supplier for the evidence pack link for your lot.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Link href="/login" className="lp-btn lp-btn-cream">Sign in</Link>
            <Link href={SAMPLE_PACK} className="lp-link">See a sample evidence pack</Link>
          </div>
        </Land>
        <InView i={1} className="lp-foot-photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
          <img
            src="/images/cherry-picking.webp" width={418} height={418} loading="lazy" decoding="async"
            alt="A farmer, seen from above, picking ripe red coffee cherry into a basket among the coffee trees."
          />
        </InView>
      </div>
      <p aria-hidden="true" className="lp-foot-name font-display"><Word>Mwanyi Ai</Word></p>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
        <p className="text-[14px]">Mwanyi is the Luganda word for coffee. The records shown on this page are examples.</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
          <a href="#story" className={plain}>Records</a>
          <a href="#questions" className={plain}>Questions</a>
          <Link href="/market-board" className={plain}>Prices</Link>
        </nav>
      </div>
    </footer>
  );
}
