import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { isStep } from "@/workspace/state";
import { loadWorkspace } from "@/workspace/load";
import { ProjectWorkspace } from "../workspace/workspace";

export const metadata: Metadata = { title: "Showroom — Veyora", robots: { index: false } };

async function ProjectContent({ params, searchParams }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const { step } = await searchParams;
  let project;
  try {
    ({ project } = await requireProject(id));
  } catch (error) {
    if (error instanceof AuthorizationError && error.status === 401) {
      redirect("/projects");
    }
    notFound();
  }
  const workspace = await loadWorkspace(project);
  if (workspace.project.isDemonstration) {
    redirect(`/projects/${id}/preview`);
  }
  return (
    <ProjectWorkspace key={id} initial={workspace} requestedStep={isStep(step) ? step : undefined} />
  );
}

export default function ProjectPage(props: PageProps<"/projects/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <ProjectContent {...props} />
    </Suspense>
  );
}
