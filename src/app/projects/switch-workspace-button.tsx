"use client";

import { useRouter } from "next/navigation";

export function SwitchWorkspaceButton() {
  const router = useRouter();

  async function switchWorkspace() {
    await fetch("/api/session", { method: "DELETE" });
    router.push("/projects");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={switchWorkspace}
      className="border border-[var(--line)] px-3 py-2 text-xs tracking-[0.16em] uppercase"
    >
      Switch workspace
    </button>
  );
}
