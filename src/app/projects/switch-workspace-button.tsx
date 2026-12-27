"use client";

import { useRouter } from "next/navigation";
import { buttonClass } from "@/ui/controls";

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
      className={`${buttonClass("secondary", "small")} whitespace-nowrap`}
    >
      Switch workspace
    </button>
  );
}
