"use client";

import Link from "next/link";
import { useState } from "react";
import type { ProjectSummary } from "@/domain/project";

function statusLabel(status: ProjectSummary["publicationStatus"]): string {
  return status === "published" ? "Published" : "Draft";
}

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const [message, setMessage] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState(project.publicationStatus);

  async function publish() {
    setPublishing(true);
    setMessage(null);
    const response = await fetch(`/api/projects/${project.id}/publish`, { method: "POST" });
    const payload = (await response.json()) as { ok: boolean; message?: string };
    setPublishing(false);
    if (!response.ok || !payload.ok) {
      setMessage(payload.message ?? "The showroom was not published.");
      return;
    }
    setStatus("published");
    setMessage("The showroom is published.");
  }

  return (
    <article className="border border-[var(--line)] bg-paper-strong">
      <div className="aspect-[16/10] bg-stone">
        {project.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={project.thumbnailUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-end p-4 text-sm text-muted">No exterior image yet</div>
        )}
      </div>
      <div className="space-y-4 p-5">
        <div>
          <p className="text-xs tracking-[0.16em] text-muted uppercase">{statusLabel(status)}</p>
          <h2 className="mt-2 font-serif text-2xl">{project.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {project.locationLabel || "Location not set"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {project.residenceCount} {project.residenceCount === 1 ? "residence" : "residences"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/projects/${project.id}`}
            className="border border-[var(--line)] px-3 py-2 text-xs tracking-[0.16em] uppercase"
          >
            Edit
          </Link>
          <Link
            href={`/projects/${project.id}/preview`}
            className="border border-[var(--line)] px-3 py-2 text-xs tracking-[0.16em] uppercase"
          >
            Preview
          </Link>
          <button
            type="button"
            onClick={publish}
            disabled={publishing}
            className="bg-copper px-3 py-2 text-xs tracking-[0.16em] text-paper uppercase"
          >
            {publishing ? "Publishing" : "Publish"}
          </button>
        </div>
        {message ? (
          <p className="text-sm text-muted" role="alert">
            {message}
          </p>
        ) : null}
      </div>
    </article>
  );
}
