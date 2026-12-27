import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { EditProjectForm } from "./edit-project-form";

async function EditProjectContent({ params }: { params: Promise<{ id: string }> }) {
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
  return <EditProjectForm project={project} />;
}

export default function EditProjectPage(props: PageProps<"/projects/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
          Loading project
        </div>
      }
    >
      <EditProjectContent params={props.params} />
    </Suspense>
  );
}
