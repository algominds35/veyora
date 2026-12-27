import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireIdentity } from "@/auth/authorize";
import { CreateProjectForm } from "./create-project-form";

async function NewProjectContent() {
  try {
    await requireIdentity();
  } catch {
    redirect("/projects");
  }
  return <CreateProjectForm />;
}

export default function NewProjectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
          Loading
        </div>
      }
    >
      <NewProjectContent />
    </Suspense>
  );
}
