"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { canOpenStep, defaultStep, STEPS, type Step, type WorkspaceState } from "@/workspace/state";
import { GenerateStep } from "./generate-step";
import { PublishStep } from "./publish-step";
import { ReviewStep } from "./review-step";
import { UploadStep } from "./upload-step";
import { useWorkspace } from "./use-workspace";

const LABELS: Record<Step, string> = {
  upload: "Upload",
  generate: "Generate",
  review: "Review",
  publish: "Publish",
};

function statusLabel({ project }: WorkspaceState): string {
  if (project.status !== "published") {
    return project.status === "unpublished" ? "Unpublished" : "Draft";
  }
  return project.hasUnpublishedChanges ? "Live, with unpublished changes" : "Live";
}

export function ProjectWorkspace({
  initial,
  requestedStep,
}: {
  initial: WorkspaceState | null;
  requestedStep?: Step;
}) {
  const api = useWorkspace(initial);
  const { workspace } = api;
  const [chosen, setChosen] = useState<Step>(() =>
    requestedStep && canOpenStep(requestedStep, initial) ? requestedStep : defaultStep(initial),
  );
  // A run watched from this screen opens the review by itself when it finishes.
  const [watching, setWatching] = useState(initial?.job?.status === "running");
  const step =
    chosen === "generate" && watching && workspace?.job?.status === "succeeded" ? "review" : chosen;

  function open(next: Step) {
    setWatching(false);
    setChosen(next);
    if (workspace) {
      window.history.replaceState(null, "", `/projects/${workspace.project.id}?step=${next}`);
    }
    window.scrollTo({ top: 0 });
  }

  async function generate() {
    if (await api.generate()) {
      setWatching(true);
      setChosen("generate");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }

  const current = STEPS.indexOf(step);

  return (
    <div
      className={`flex min-h-dvh flex-col bg-paper text-ink ${step === "review" ? "lg:h-dvh lg:min-h-0" : ""}`}
    >
      <header className="border-b border-line bg-paper-strong">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 md:px-8">
          <Link href="/projects" className="font-serif text-xl">
            Veyora
          </Link>
          <div className="min-w-0 flex-1 md:flex-none">
            <p className="truncate text-sm font-medium">{workspace?.project.name ?? "New showroom"}</p>
            <p className="text-xs text-muted">{workspace ? statusLabel(workspace) : "Not started"}</p>
          </div>
          <nav aria-label="Progress" className="w-full md:ml-auto md:w-auto">
            <ol className="flex gap-1 md:gap-2">
              {STEPS.map((entry, index) => {
                const done = index < current;
                return (
                  <li key={entry} className="flex-1 md:flex-none">
                    <button
                      type="button"
                      disabled={!canOpenStep(entry, workspace)}
                      aria-current={entry === step ? "step" : undefined}
                      onClick={() => open(entry)}
                      className={`flex w-full items-center justify-center gap-2 rounded-sm px-2 py-2 text-[13px] font-medium md:px-3 ${
                        entry === step
                          ? "bg-accent text-paper-strong"
                          : "text-muted enabled:hover:text-ink disabled:opacity-50"
                      }`}
                    >
                      <span className="hidden sm:inline" aria-hidden>
                        {done ? <Check size={14} /> : index + 1}
                      </span>
                      {LABELS[entry]}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </header>

      {api.error ? (
        <p role="alert" className="border-b border-danger/30 bg-danger/8 px-4 py-3 text-sm text-danger md:px-8">
          {api.error}
        </p>
      ) : null}

      {step === "upload" ? <UploadStep api={api} onGenerate={generate} /> : null}
      {step === "generate" && workspace ? (
        <GenerateStep workspace={workspace} onRetry={generate} onOpen={open} />
      ) : null}
      {step === "review" && workspace ? (
        <ReviewStep api={api} workspace={workspace} onOpen={open} onRegenerate={generate} />
      ) : null}
      {step === "publish" && workspace ? (
        <PublishStep api={api} workspace={workspace} onOpen={open} />
      ) : null}
    </div>
  );
}
