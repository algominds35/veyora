import Link from "next/link";
import type { ProjectSummary } from "@/domain/project";
import type { WorkspaceIdentity } from "@/domain/session";
import { buttonClass } from "@/ui/controls";
import { ProjectCard } from "./project-card";
import { SwitchWorkspaceButton } from "./switch-workspace-button";

export function ProjectsDashboard({
  identity,
  projects,
}: {
  identity: WorkspaceIdentity;
  projects: ProjectSummary[];
}) {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-line bg-paper-strong">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-8">
          <Link href="/projects" className="font-serif text-xl">
            Veyora
          </Link>
          <div className="flex items-center gap-4">
            <p className="text-sm text-muted">{identity.organizationName}</p>
            <SwitchWorkspaceButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h1 className="font-serif text-4xl md:text-5xl">Your showrooms</h1>
          <Link href="/projects/new" className={buttonClass()}>
            Create New Showroom
          </Link>
        </div>
        {projects.length === 0 ? (
          <section className="mt-10 rounded-sm border border-line bg-paper-strong px-6 py-14">
            <h2 className="font-serif text-3xl">Create your first showroom</h2>
            <p className="mt-3 max-w-lg text-base leading-7 text-muted">
              Upload a property brochure and Veyora builds an interactive showroom you can review
              and publish.
            </p>
          </section>
        ) : (
          <section className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
