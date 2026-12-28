"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ProjectSummary } from "@/domain/project";
import { Button, buttonClass } from "@/ui/controls";

function status(project: ProjectSummary): { label: string; tone: string } {
  if (project.isDemonstration) {
    return { label: "Demonstration", tone: "bg-accent-soft" };
  }
  if (project.publicationStatus !== "published") {
    return { label: project.publicationStatus === "unpublished" ? "Unpublished" : "Draft", tone: "bg-ink/30" };
  }
  return project.hasUnpublishedChanges
    ? { label: "Live, with unpublished changes", tone: "bg-attention" }
    : { label: "Live", tone: "bg-accent" };
}

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { label, tone } = status(project);
  const href = `/projects/${project.id}`;
  const facts = [
    project.locationLabel,
    project.residenceCount > 0
      ? `${project.residenceCount} ${project.residenceCount === 1 ? "residence" : "residences"}`
      : "",
  ].filter(Boolean);

  async function remove() {
    setDeleting(true);
    setError(null);
    const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      router.refresh();
      return;
    }
    setDeleting(false);
    setError("The showroom was not deleted. Please try again.");
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-sm border border-line bg-paper-strong">
      <Link href={href} tabIndex={-1} aria-hidden className="block aspect-[16/10] bg-stone/60">
        {project.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={project.thumbnailUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-end p-5 text-sm text-muted">No image yet</span>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <span aria-hidden className={`h-2 w-2 rounded-full ${tone}`} />
          {label}
        </p>
        <h2 className="mt-2 font-serif text-2xl">
          <Link href={href}>{project.name}</Link>
        </h2>
        {facts.length > 0 ? <p className="mt-1 text-sm text-muted">{facts.join(" · ")}</p> : null}
        <div className="mt-auto flex flex-wrap gap-2 pt-5">
          {project.isDemonstration ? (
            <Link href={`/showroom/${project.slug}`} className={buttonClass("secondary", "small")}>
              Open showroom
            </Link>
          ) : confirming ? (
            <>
              <p className="w-full text-sm">
                Delete this showroom and all its files? This cannot be undone.
              </p>
              <Button size="small" disabled={deleting} onClick={() => void remove()}>
                {deleting ? "Deleting" : "Delete"}
              </Button>
              <Button variant="quiet" size="small" disabled={deleting} onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <>
              <Link href={href} className={buttonClass("secondary", "small")}>
                {project.hasShowroomConfig ? "Edit" : "Continue"}
              </Link>
              {project.hasShowroomConfig ? (
                <>
                  <Link href={`${href}/preview`} className={buttonClass("secondary", "small")}>
                    Preview
                  </Link>
                  <Link href={`${href}?step=publish`} className={buttonClass("secondary", "small")}>
                    {project.publicationStatus === "published" ? "Share" : "Publish"}
                  </Link>
                  {project.publicationStatus === "published" || project.enquiryCount > 0 ? (
                    <Link href={`${href}/enquiries`} className={buttonClass("secondary", "small")}>
                      Enquiries{project.enquiryCount > 0 ? ` (${project.enquiryCount})` : ""}
                    </Link>
                  ) : null}
                </>
              ) : null}
              <Button variant="quiet" size="small" className="ml-auto" onClick={() => setConfirming(true)}>
                Delete
              </Button>
            </>
          )}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </article>
  );
}
