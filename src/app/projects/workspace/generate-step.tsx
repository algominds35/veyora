"use client";

import { Check, LoaderCircle } from "lucide-react";
import { GENERATION_STAGES } from "@/domain/generation";
import { Button } from "@/ui/controls";
import type { Step, WorkspaceState } from "@/workspace/state";

export function GenerateStep({
  workspace,
  onRetry,
  onOpen,
}: {
  workspace: WorkspaceState;
  onRetry: () => void;
  onOpen: (step: Step) => void;
}) {
  const { job } = workspace;
  if (!job) {
    return null;
  }
  const failed = job.status === "failed";
  const succeeded = job.status === "succeeded";
  const reached = succeeded
    ? GENERATION_STAGES.length
    : GENERATION_STAGES.findIndex((stage) => stage.key === job.stage);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-14 md:py-20">
      <h1 className="font-serif text-4xl md:text-5xl">
        {failed ? "The showroom was not finished" : succeeded ? "Your showroom is ready" : "Building your showroom"}
      </h1>
      {failed ? (
        <p role="alert" className="mt-4 text-base leading-7 text-danger">
          {job.error}
        </p>
      ) : succeeded ? null : (
        <p className="mt-4 text-base leading-7 text-muted">
          You can leave this page. The work continues and your files are saved.
        </p>
      )}

      <ol className="mt-10 space-y-5" aria-live="polite">
        {GENERATION_STAGES.map((stage, index) => {
          const active = index === reached && !failed;
          const done = index < reached;
          return (
            <li key={stage.key} className="flex gap-4">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${
                  done
                    ? "border-accent bg-accent text-paper-strong"
                    : active
                      ? "border-accent text-accent"
                      : "border-ink/20 text-muted"
                }`}
              >
                {done ? (
                  <Check size={13} aria-label="Done" />
                ) : active ? (
                  <LoaderCircle size={14} className="animate-spin" aria-label="In progress" />
                ) : (
                  index + 1
                )}
              </span>
              <div className="min-w-0">
                <p className={done || active ? "text-base" : "text-base text-muted"}>{stage.label}</p>
                {active && job.detail ? (
                  <p className="mt-0.5 truncate text-sm text-muted">{job.detail}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {failed ? (
        <div className="mt-10 flex gap-3">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="secondary" onClick={() => onOpen("upload")}>
            Change files
          </Button>
        </div>
      ) : succeeded ? (
        <Button className="mt-10" onClick={() => onOpen("review")}>
          Review showroom
        </Button>
      ) : null}
    </main>
  );
}
