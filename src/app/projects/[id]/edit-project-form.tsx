"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { ProjectDetail } from "@/domain/project";
import { UploadPanel } from "./upload-panel";

export function EditProjectForm({ project }: { project: ProjectDetail }) {
  const [name, setName] = useState(project.name);
  const [locationLabel, setLocationLabel] = useState(project.locationLabel);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    const response = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, locationLabel }),
    });
    const payload = (await response.json()) as { ok: boolean; message?: string };
    setSaving(false);
    if (!response.ok || !payload.ok) {
      setMessage(payload.message ?? "The project was not saved.");
      return;
    }
    setMessage("Project details saved.");
  }

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Link href="/projects" className="text-sm text-muted">
          Back to projects
        </Link>
        <p className="mt-6 text-xs tracking-[0.16em] text-muted uppercase">
          {project.publicationStatus === "published" ? "Published" : "Draft"}
        </p>
        <h1 className="mt-2 font-serif text-4xl">{project.name}</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href={`/projects/${project.id}/preview`}
            className="border border-[var(--line)] px-3 py-2 text-xs tracking-[0.16em] uppercase"
          >
            Preview
          </Link>
        </div>
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          <label className="block">
            <span className="text-xs tracking-[0.16em] uppercase">Development name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              className="mt-2 w-full border border-[var(--line)] bg-paper-strong px-3 py-3"
            />
          </label>
          <label className="block">
            <span className="text-xs tracking-[0.16em] uppercase">Location</span>
            <input
              value={locationLabel}
              onChange={(event) => setLocationLabel(event.target.value)}
              className="mt-2 w-full border border-[var(--line)] bg-paper-strong px-3 py-3"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="bg-copper px-5 py-3 text-xs tracking-[0.18em] text-paper uppercase"
          >
            {saving ? "Saving" : "Save details"}
          </button>
          {message ? <p className="text-sm text-muted">{message}</p> : null}
        </form>
        <UploadPanel projectId={project.id} initialAssets={project.assets} />
      </div>
    </main>
  );
}
