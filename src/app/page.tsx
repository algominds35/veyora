import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between px-6 py-8 md:px-10">
        <header className="flex items-center justify-between">
          <p className="text-xs tracking-[0.28em] uppercase">Veyora</p>
        </header>
        <section className="max-w-3xl py-16">
          <p className="text-xs tracking-[0.22em] text-accent uppercase">
            Experience property before it exists
          </p>
          <h1 className="mt-5 font-serif text-5xl leading-[0.95] md:text-7xl">
            Turn a property brochure into an interactive showroom.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-muted md:text-lg">
            Upload a brochure, renders and floor plans. Veyora builds a showroom buyers can
            explore, for you to review and publish.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/projects"
              className="bg-accent px-5 py-3 text-xs tracking-[0.18em] text-paper uppercase"
            >
              Open your showrooms
            </Link>
            <Link
              href="/showroom/aurelis-residences"
              className="border border-[var(--line)] px-5 py-3 text-xs tracking-[0.18em] uppercase"
            >
              Explore the demonstration
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
