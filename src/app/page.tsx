import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between px-6 py-8 md:px-10">
        <header className="flex items-center justify-between">
          <p className="text-xs tracking-[0.28em] uppercase">Veyora</p>
          <p className="text-xs tracking-[0.16em] text-muted uppercase">Phase 2 preview</p>
        </header>
        <section className="max-w-3xl py-16">
          <p className="text-xs tracking-[0.22em] text-copper uppercase">
            Experience property before it exists
          </p>
          <h1 className="mt-5 font-serif text-5xl leading-[0.95] md:text-7xl">
            A cinematic showroom, assembled from structured property data.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-muted md:text-lg">
            Create independent developments, upload original property materials, and keep
            drafts private to each workspace. The Aurelis Residences demonstration still uses
            the shared rendering engine.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/projects"
              className="bg-copper px-5 py-3 text-xs tracking-[0.18em] text-paper uppercase"
            >
              Open projects
            </Link>
            <Link
              href="/showroom/aurelis-residences"
              className="border border-[var(--line)] px-5 py-3 text-xs tracking-[0.18em] uppercase"
            >
              Enter Aurelis demonstration
            </Link>
          </div>
        </section>
        <footer className="border-t border-[var(--line)] pt-5 text-sm leading-6 text-muted">
          AI generation, the four-step wizard, accounts, and subscriptions arrive in later
          phases. Persistence and tenant isolation are already in place.
        </footer>
      </div>
    </main>
  );
}
