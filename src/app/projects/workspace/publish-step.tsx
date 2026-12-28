"use client";

import { Check, Copy, Download, ExternalLink, Share2 } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { renderSVG } from "uqr";
import { Button, buttonClass } from "@/ui/controls";
import type { Step, WorkspaceState } from "@/workspace/state";
import type { Workspace } from "./use-workspace";

const subscribe = () => () => undefined;

function siteOrigin(): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || window.location.origin;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <Button variant="secondary" size="small" onClick={() => void copy()}>
      {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Select the text to copy it" : label}
      </span>
    </Button>
  );
}

function QrCode({ url, slug }: { url: string; slug: string }) {
  const svg = renderSVG(url, { border: 2 });
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return (
    <div className="flex items-center gap-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={source} alt="QR code that opens the showroom" className="h-32 w-32 rounded-sm border border-line" />
      <div>
        <p className="text-sm">For brochures, hoardings and window cards.</p>
        <a href={source} download={`${slug}-qr.svg`} className={`${buttonClass("secondary", "small")} mt-3`}>
          <Download size={14} aria-hidden /> Download
        </a>
      </div>
    </div>
  );
}

export function PublishStep({
  api,
  workspace,
  onOpen,
}: {
  api: Workspace;
  workspace: WorkspaceState;
  onOpen: (step: Step) => void;
}) {
  const origin = useSyncExternalStore(subscribe, siteOrigin, () => "");
  const [confirming, setConfirming] = useState(false);
  const { project, review, versions } = workspace;
  const url = `${origin}/showroom/${project.slug}`;
  const embed = `<iframe src="${url}" title="${project.name.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" width="100%" height="720" style="border:0" allow="fullscreen" loading="lazy"></iframe>`;
  const live = project.status === "published";
  const blockers = review.filter((item) => item.level === "required");
  const toCheck = review.filter((item) => item.level === "confirm").length;
  const canShare = origin !== "" && typeof navigator.share === "function";

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 md:px-8 md:py-14">
      <h1 className="font-serif text-4xl md:text-5xl">
        {live ? `${project.name} is live` : "Publish your showroom"}
      </h1>
      <p className="mt-4 max-w-xl text-base leading-7 text-muted">
        {live
          ? project.hasUnpublishedChanges
            ? "You have edits that buyers cannot see yet."
            : "Buyers see the version below. Later edits stay private until you publish again."
          : "Anyone with the link will be able to open it. Your original files stay private."}
      </p>

      {blockers.length > 0 ? (
        <div role="alert" className="mt-6 rounded-sm border border-danger/40 bg-danger/8 px-4 py-3 text-sm">
          {blockers.map((item) => (
            <p key={item.id}>{item.title}.</p>
          ))}
        </div>
      ) : toCheck > 0 ? (
        <p className="mt-6 rounded-sm border border-attention/40 bg-attention/8 px-4 py-3 text-sm">
          {toCheck} {toCheck === 1 ? "thing has" : "things have"} not been checked.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => onOpen("review")}>
            Back to review
          </button>
        </p>
      ) : null}

      {!live || project.hasUnpublishedChanges ? (
        <Button
          className="mt-6"
          disabled={blockers.length > 0 || api.saving}
          onClick={() => void api.publish()}
        >
          {api.saving ? "Publishing" : live ? "Publish changes" : "Publish showroom"}
        </Button>
      ) : null}

      {live ? (
        <div className="mt-10 divide-y divide-line border-y border-line">
          <section className="py-6">
            <h2 className="text-[13px] text-muted">Showroom link</h2>
            <p className="mt-2 text-base break-all select-all">{url}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={url} target="_blank" rel="noreferrer" className={buttonClass("secondary", "small")}>
                <ExternalLink size={14} aria-hidden /> Open
              </a>
              <CopyButton text={url} label="Copy link" />
              {canShare ? (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => void navigator.share({ title: project.name, url }).catch(() => undefined)}
                >
                  <Share2 size={14} aria-hidden /> Share
                </Button>
              ) : null}
            </div>
          </section>
          <section className="py-6">
            <h2 className="text-[13px] text-muted">Enquiries</h2>
            <p className="mt-2 text-base">Viewing requests and questions from the showroom are kept for you.</p>
            <Link href={`/projects/${project.id}/enquiries`} className={`${buttonClass("secondary", "small")} mt-4`}>
              Read enquiries
            </Link>
          </section>
          <section className="py-6">
            <h2 className="mb-3 text-[13px] text-muted">QR code</h2>
            {origin ? <QrCode url={url} slug={project.slug} /> : null}
          </section>
          <section className="py-6">
            <h2 className="text-[13px] text-muted">Add it to your website</h2>
            <code className="mt-3 block rounded-sm bg-stone/50 p-3 text-xs leading-5 break-all select-all">{embed}</code>
            <div className="mt-3">
              <CopyButton text={embed} label="Copy code" />
            </div>
          </section>
        </div>
      ) : null}

      {versions.length > 0 ? (
        <section className="mt-10">
          <h2 className="text-[13px] text-muted">Published versions</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {versions.map((entry) => {
              const current = live && entry.version === project.publishedVersion;
              return (
                <li key={entry.version} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    Version {entry.version}
                    <span className="ml-3 text-muted">
                      {new Date(entry.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </span>
                  {current ? (
                    <span className="text-accent">Live</span>
                  ) : (
                    <Button
                      variant="quiet"
                      size="small"
                      disabled={api.saving}
                      onClick={() => void api.publish(entry.version)}
                    >
                      Make live
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {live ? (
        <div className="mt-8 flex flex-wrap items-center gap-3 text-sm">
          {confirming ? (
            <>
              <p>The link and any embeds will stop working.</p>
              <Button
                size="small"
                onClick={() => {
                  setConfirming(false);
                  void api.unpublish();
                }}
              >
                Unpublish
              </Button>
              <Button variant="quiet" size="small" onClick={() => setConfirming(false)}>
                Keep it live
              </Button>
            </>
          ) : (
            <Button variant="quiet" size="small" className="-ml-3" onClick={() => setConfirming(true)}>
              Unpublish
            </Button>
          )}
        </div>
      ) : null}
    </main>
  );
}
