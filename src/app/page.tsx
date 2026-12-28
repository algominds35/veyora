import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PLANS, type Plan } from "@/billing/plans";
import { buttonClass } from "@/ui/controls";
import casaBrochure from "./_landing/casa-miralta-brochure.webp";
import casaShowroom from "./_landing/casa-miralta-showroom.webp";
import { LiveDemo } from "./_landing/live-demo";
import northlightBrochure from "./_landing/northlight-house-brochure.webp";
import northlightShowroom from "./_landing/northlight-house-showroom.webp";
import reviewScreen from "./_landing/review-screen.webp";

export const metadata: Metadata = {
  title: "Veyora: turn your property brochure into an interactive showroom",
  description:
    "Upload your brochure, renders and floor plans. Veyora builds a showroom buyers can explore floor by floor and room by room.",
};

const START = "/projects";
const SHELL = "mx-auto max-w-[84rem] px-5 md:px-10";
const SECTION_TITLE = "max-w-2xl font-serif text-4xl leading-[1.05] tracking-[-0.01em] text-balance md:text-5xl";

const STEPS = [
  {
    title: "Upload",
    text: "Drop in your brochure. Add renders, floor plans or a price list if you have them.",
  },
  {
    title: "Generate",
    text: "Veyora reads the text, sorts the images and connects each room to its floor plan.",
  },
  {
    title: "Review",
    text: "See the finished showroom beside a short list of anything missing or unclear.",
  },
  {
    title: "Publish",
    text: "Share a link or QR code, or place the showroom on your own website.",
  },
];

const EXAMPLES = [
  {
    name: "Northlight House",
    text: "A city apartment building, from a landscape brochure with prices in pounds and areas in square feet.",
    brochure: northlightBrochure,
    showroom: northlightShowroom,
  },
  {
    name: "Casa Miralta",
    text: "Four hillside villas, from a portrait brochure with prices in euros and areas in square metres.",
    brochure: casaBrochure,
    showroom: casaShowroom,
  },
];

const AUDIENCES = [
  {
    title: "For property developers",
    text: "Launch each development from the brochure you already have. Update prices and availability yourself, and keep changes private until you publish them.",
  },
  {
    title: "For agencies and studios",
    text: "Give every client project its own showroom, with its own style, link and embed code. The renders and plans you already produce do the work.",
  },
];

const QUESTIONS = [
  {
    question: "What do I need to start?",
    answer:
      "A PDF brochure is enough. Separate renders, floor plans and a price list in CSV or Excel make the showroom more complete, and so do 360° panoramas and a 3D model if you have them.",
  },
  {
    question: "Is this a 3D model of my building?",
    answer:
      "Only if you upload one. A GLB or glTF model from your architect becomes a real 3D view that buyers can turn and select floors in, and 360° panoramas let them look all the way around a room. Without those files the showroom moves through your images and floor plans, and Veyora never presents that as 3D or draws architecture you did not supply.",
  },
  {
    question: "What if my brochure leaves something out?",
    answer:
      "Buyers do not see the missing detail, and it appears on your review list so you can add it. Veyora never fills in a price, an area or a view.",
  },
  {
    question: "Can I change a showroom after it is live?",
    answer:
      "Yes. Your edits stay private until you publish again, and you can go back to an earlier version.",
  },
  {
    question: "Does it work on phones?",
    answer: "Yes. Buyers can explore the same showroom on a phone, a tablet or a computer, without installing anything.",
  },
];

function price({ monthlyUsd }: Plan): string {
  return monthlyUsd === undefined ? "Custom" : `$${monthlyUsd.toLocaleString("en-US")}`;
}

function liveLimit({ liveShowrooms }: Plan): string {
  if (liveShowrooms === undefined) return "Number of live showrooms to suit you";
  if (liveShowrooms === 0) return "Private preview only";
  return liveShowrooms === 1 ? "1 live showroom" : `Up to ${liveShowrooms} live showrooms`;
}

export default function HomePage() {
  return (
    <div className="bg-paper text-ink">
      <header className={`${SHELL} flex items-center justify-between gap-6 py-5`}>
        <p className="font-serif text-2xl">Veyora</p>
        <nav aria-label="Page sections" className="ml-auto hidden gap-7 text-sm text-muted md:flex">
          <a href="#how-it-works" className="hover:text-ink">How it works</a>
          <a href="#examples" className="hover:text-ink">Examples</a>
          <a href="#pricing" className="hover:text-ink">Pricing</a>
          <a href="#questions" className="hover:text-ink">Questions</a>
        </nav>
        <Link href={START} className={buttonClass("secondary", "small")}>
          Your showrooms
        </Link>
      </header>

      <main>
        <section className={`${SHELL} grid gap-6 pt-8 pb-10 md:pt-12 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-end lg:gap-16`}>
          <h1 className="font-serif text-[2.6rem] leading-[1.02] tracking-[-0.015em] text-balance sm:text-6xl xl:text-7xl">
            Turn your property brochure into an interactive showroom.
          </h1>
          <div>
            <p className="max-w-md text-base leading-7 text-muted md:text-lg md:leading-8">
              Upload your brochure, renders and floor plans. Veyora builds a showroom that buyers can
              explore floor by floor and room by room.
            </p>
            <Link href={START} className={`${buttonClass()} mt-6`}>
              Create a showroom
            </Link>
          </div>
        </section>

        <LiveDemo />

        <section id="how-it-works" className={`${SHELL} scroll-mt-8 py-20 md:py-28`}>
          <h2 className={SECTION_TITLE}>From brochure to live showroom in four steps</h2>
          <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
            <ol className="grid content-start">
              {STEPS.map((step, position) => (
                <li key={step.title} className="grid grid-cols-[2.5rem_1fr] border-t border-line py-5 last:border-b">
                  <span className="font-serif text-xl text-accent" aria-hidden>
                    {position + 1}
                  </span>
                  <div>
                    <h3 className="font-serif text-2xl">{step.title}</h3>
                    <p className="mt-1.5 leading-7 text-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <figure>
              <Image
                src={reviewScreen}
                alt="The review screen, with a villa showroom on the left and a short list of details to check on the right."
                sizes="(min-width: 1024px) 60vw, 100vw"
                className="w-full border border-line"
              />
              <figcaption className="mt-3 text-sm text-muted">
                The review step. Select an item to fix it, and the showroom updates beside it.
              </figcaption>
            </figure>
          </div>
        </section>

        <section id="examples" className="scroll-mt-0 bg-paper-strong py-20 md:py-28">
          <div className={SHELL}>
            <h2 className={SECTION_TITLE}>Two brochures, two different showrooms</h2>
            <p className="mt-5 max-w-xl leading-7 text-muted">
              Each showroom below was generated from the brochure beside it and has not been edited.
              Both properties are fictional.
            </p>
            <div className="mt-14 grid gap-16">
              {EXAMPLES.map((example) => (
                <article key={example.name}>
                  <div className="grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] md:gap-10">
                    <Image
                      src={example.brochure}
                      alt={`Cover of the ${example.name} brochure.`}
                      sizes="(min-width: 768px) 28vw, 60vw"
                      className="mx-auto max-h-[26rem] w-auto max-w-[70%] border border-line shadow-[0_18px_40px_-24px_rgba(31,36,33,0.5)] md:max-w-full"
                    />
                    <Image
                      src={example.showroom}
                      alt={`The opening screen of the ${example.name} showroom.`}
                      sizes="(min-width: 768px) 68vw, 100vw"
                      className="w-full"
                    />
                  </div>
                  <div className="mt-5 md:ml-auto md:w-[calc(70.6%-1.8rem)]">
                    <h3 className="font-serif text-2xl">{example.name}</h3>
                    <p className="mt-1 max-w-xl leading-7 text-muted">{example.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-accent text-paper">
          <div className={`${SHELL} grid gap-8 py-20 md:py-28 lg:grid-cols-2 lg:gap-16`}>
            <h2 className={SECTION_TITLE}>If it is not in your files, buyers will not see it</h2>
            <div className="max-w-xl space-y-5 text-lg leading-8 text-paper/85">
              <p>
                Prices, areas and availability come from what you supply. When something is missing or
                unclear, Veyora leaves it out and asks you.
              </p>
              <p>
                An interior is matched to a residence only when your files show the connection.
                Otherwise it stays in the general gallery until you place it.
              </p>
            </div>
          </div>
        </section>

        <section className={`${SHELL} grid gap-12 py-20 md:grid-cols-2 md:gap-16 md:py-28`}>
          {AUDIENCES.map((audience) => (
            <div key={audience.title} className="border-t border-ink/30 pt-6">
              <h2 className="font-serif text-3xl">{audience.title}</h2>
              <p className="mt-4 max-w-lg leading-7 text-muted">{audience.text}</p>
            </div>
          ))}
        </section>

        <section id="pricing" className="scroll-mt-0 bg-paper-strong py-20 md:py-28">
          <div className={SHELL}>
            <h2 className={SECTION_TITLE}>Priced by the showrooms you have live</h2>
            <p className="mt-5 max-w-xl leading-7 text-muted">
              Paid plans are not on sale yet. You can create a showroom and preview it today.
            </p>
            <ul className="mt-12 border-b border-line">
              {PLANS.map((plan) => (
                <li
                  key={plan.id}
                  className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 border-t border-line py-5 lg:grid-cols-[12rem_1fr_16rem_9rem]"
                >
                  <h3 className="font-serif text-2xl">{plan.name}</h3>
                  <p className="col-span-2 row-start-2 text-muted lg:col-span-1 lg:row-start-auto">{plan.summary}</p>
                  <p className="col-span-2 lg:col-span-1">{liveLimit(plan)}</p>
                  <p className="col-start-2 row-start-1 text-right lg:col-start-auto lg:row-start-auto">
                    <span className="font-serif text-2xl">{price(plan)}</span>
                    {plan.monthlyUsd ? <span className="text-sm text-muted"> / month</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="questions" className={`${SHELL} grid scroll-mt-0 gap-10 py-20 md:py-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16`}>
          <h2 className={SECTION_TITLE}>Questions</h2>
          <div className="border-b border-line">
            {QUESTIONS.map(({ question, answer }) => (
              <details key={question} className="group border-t border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg [&::-webkit-details-marker]:hidden">
                  {question}
                  <span aria-hidden className="text-2xl leading-none font-light text-accent transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="max-w-2xl pb-6 leading-7 text-muted">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${SHELL} flex flex-wrap items-center justify-between gap-6 py-10`}>
          <div>
            <p className="font-serif text-2xl">Veyora</p>
            <p className="mt-1 text-sm text-muted">Experience property before it exists.</p>
          </div>
          <Link href={START} className={buttonClass()}>
            Create a showroom
          </Link>
        </div>
      </footer>
    </div>
  );
}
