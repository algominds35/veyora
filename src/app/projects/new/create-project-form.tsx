"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function CreateProjectForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const response = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, locationLabel }),
    });
    const payload = (await response.json()) as {
      ok: boolean;
      message?: string;
      project?: { id: string };
    };
    if (!response.ok || !payload.ok || !payload.project) {
      setSaving(false);
      setError(payload.message ?? "The showroom was not created.");
      return;
    }
    router.push(`/projects/${payload.project.id}`);
  }

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Link href="/projects" className="text-sm text-muted">
          Back to projects
        </Link>
        <h1 className="mt-6 font-serif text-4xl">Create New Showroom</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Name the development, then upload the property materials. Automatic generation
          arrives in a later phase. The draft is saved as soon as it is created.
        </p>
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
          {error ? <p className="text-sm text-copper">{error}</p> : null}
          <button
            type="submit"
            disabled={saving}
            className="bg-copper px-5 py-3 text-xs tracking-[0.18em] text-paper uppercase"
          >
            {saving ? "Saving" : "Create draft"}
          </button>
        </form>
      </div>
    </main>
  );
}
