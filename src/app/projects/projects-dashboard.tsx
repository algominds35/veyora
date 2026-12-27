import Link from "next/link";
import type { ProjectSummary } from "@/domain/project";
import type { WorkspaceIdentity } from "@/domain/session";
import { persistenceMode } from "@/persistence/config";
import { ProjectCard } from "./project-card";
import { SwitchWorkspaceButton } from "./switch-workspace-button";

export function ProjectsDashboard({
  identity,
  projects,
}: {
  identity: WorkspaceIdentity;
  projects: ProjectSummary[];
}) {
  const mode = persistenceMode();

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-6xl px-6 py-8 md:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.28em] uppercase">Veyora</p>
            <p className="mt-2 text-sm text-muted">{identity.organizationName}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/showroom/aurelis-residences" className="text-sm text-muted">
              Aurelis demonstration
            </Link>
            <SwitchWorkspaceButton />
          </div>
        </header>

        <section className="mt-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs tracking-[0.22em] text-copper uppercase">Projects</p>
            <h1 className="mt-3 font-serif text-4xl md:text-5xl">Your developments</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
              {mode === "local"
                ? "Projects and original files are stored on this server. They remain after refresh."
                : "Projects and original files are stored in the configured Supabase workspace."}
            </p>
          </div>
          <Link
            href="/projects/new"
            className="bg-copper px-5 py-3 text-center text-xs tracking-[0.18em] text-paper uppercase"
          >
            Create New Showroom
          </Link>
        </section>

        {projects.length === 0 ? (
          <section className="mt-12 border border-[var(--line)] px-6 py-12">
            <h2 className="font-serif text-3xl">No showrooms yet</h2>
            <p className="mt-3 max-w-lg text-sm leading-6 text-muted">
              Create a development, then upload brochures, renders, floor plans, and inventory
              files. Each project stays private to this workspace.
            </p>
          </section>
        ) : (
          <section className="mt-10 grid gap-6 md:grid-cols-2">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
