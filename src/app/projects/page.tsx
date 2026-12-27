import { Suspense } from "react";
import { requireIdentity } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { ProjectsDashboard } from "./projects-dashboard";
import { WorkspacePicker } from "./workspace-picker";

async function ProjectsPageContent() {
  const repository = getProjectRepository();
  await repository.ensureReady();

  let identity;
  try {
    identity = await requireIdentity();
  } catch {
    const identities = await repository.listDemoIdentities();
    return <WorkspacePicker identities={identities} />;
  }

  const projects = await repository.listProjects(identity.organizationId);
  return <ProjectsDashboard identity={identity} projects={projects} />;
}

export default function ProjectsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
          Loading projects
        </div>
      }
    >
      <ProjectsPageContent />
    </Suspense>
  );
}
