"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Identity = {
  userId: string;
  organizationId: string;
  organizationName: string;
  displayName: string;
  email: string;
};

export function WorkspacePicker({ identities }: { identities: Identity[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function choose(identity: Identity) {
    setPendingId(identity.organizationId);
    setError(null);
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: identity.userId,
        organizationId: identity.organizationId,
      }),
    });
    const payload = (await response.json()) as { ok: boolean; message?: string };
    if (!response.ok || !payload.ok) {
      setPendingId(null);
      setError(payload.message ?? "The workspace could not be opened.");
      return;
    }
    router.push("/projects");
    router.refresh();
  }

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-6 py-12">
        <p className="text-xs tracking-[0.28em] uppercase">Veyora</p>
        <h1 className="mt-5 font-serif text-4xl md:text-5xl">Choose a workspace</h1>
        <p className="mt-4 max-w-xl text-base leading-7 text-muted">
          Full customer registration arrives in a later phase. These local workspaces keep
          private projects isolated so one customer cannot open another customer&apos;s drafts
          or files.
        </p>
        <div className="mt-8 grid gap-3">
          {identities.map((identity) => (
            <button
              key={identity.organizationId}
              type="button"
              onClick={() => choose(identity)}
              disabled={pendingId !== null}
              className="border border-[var(--line)] bg-paper-strong px-5 py-4 text-left"
            >
              <span className="block font-serif text-2xl">{identity.organizationName}</span>
              <span className="mt-1 block text-sm text-muted">{identity.email}</span>
            </button>
          ))}
        </div>
        {error ? <p className="mt-4 text-sm text-copper">{error}</p> : null}
      </div>
    </main>
  );
}
