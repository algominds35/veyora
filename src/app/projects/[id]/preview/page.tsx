import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { parseShowroomConfig } from "@/engine/parse";
import { LivePreview } from "./live-preview";

export const metadata: Metadata = { title: "Showroom preview — Veyora", robots: { index: false } };

async function PreviewContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let project;
  try {
    ({ project } = await requireProject(id));
  } catch (error) {
    if (error instanceof AuthorizationError && error.status === 401) {
      redirect("/projects");
    }
    notFound();
  }
  if (!project.showroomConfig) {
    redirect(`/projects/${id}`);
  }
  return <LivePreview initial={parseShowroomConfig(project.showroomConfig)} />;
}

export default function PreviewProjectPage(props: PageProps<"/projects/[id]/preview">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-ink" />}>
      <PreviewContent params={props.params} />
    </Suspense>
  );
}
