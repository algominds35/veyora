import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireIdentity } from "@/auth/authorize";
import { ProjectWorkspace } from "../workspace/workspace";

export const metadata: Metadata = { title: "New showroom — Veyora", robots: { index: false } };

async function NewProjectContent() {
  try {
    await requireIdentity();
  } catch {
    redirect("/projects");
  }
  return <ProjectWorkspace initial={null} />;
}

export default function NewProjectPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <NewProjectContent />
    </Suspense>
  );
}
