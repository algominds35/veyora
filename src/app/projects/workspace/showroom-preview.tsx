"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ShowroomConfig } from "@/engine/schema";
import { PREVIEW_MESSAGE, PREVIEW_READY } from "@/workspace/preview-message";

const DEVICES = {
  desktop: { label: "Desktop", width: 1280 },
  tablet: { label: "Tablet", width: 768 },
  mobile: { label: "Mobile", width: 390 },
} as const;

type Device = keyof typeof DEVICES;

/** The real showroom at a true device width, scaled down to fit the panel. */
export function ShowroomPreview({ projectId, config }: { projectId: string; config: ShowroomConfig }) {
  const paneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [pane, setPane] = useState({ width: 0, height: 0 });
  const [chosen, setDevice] = useState<Device | null>(null);
  const latest = useRef(config);

  useEffect(() => {
    const node = paneRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setPane({ width: entry!.contentRect.width, height: entry!.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    latest.current = config;
    const post = () =>
      frameRef.current?.contentWindow?.postMessage(
        { type: PREVIEW_MESSAGE, config: latest.current },
        window.location.origin,
      );
    post();
    const onMessage = (event: MessageEvent) => {
      if (event.source === frameRef.current?.contentWindow && event.data?.type === PREVIEW_READY) {
        post();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [config]);

  const device = chosen ?? (pane.width > 0 && pane.width < 600 ? "mobile" : "desktop");
  const { width } = DEVICES[device];
  const scale = Math.min(1, pane.width / width);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2 text-[13px]">
        <div role="group" aria-label="Preview size" className="flex gap-1">
          {(Object.keys(DEVICES) as Device[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={device === key}
              onClick={() => setDevice(key)}
              className={`rounded-sm px-2.5 py-1 ${device === key ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
            >
              {DEVICES[key].label}
            </button>
          ))}
        </div>
        <a
          href={`/projects/${projectId}/preview`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-muted hover:text-ink"
        >
          Open full size <ExternalLink size={13} aria-hidden />
        </a>
      </div>
      <div ref={paneRef} className="relative min-h-0 flex-1 overflow-hidden bg-stone/50">
        {pane.width > 0 ? (
          <iframe
            ref={frameRef}
            title="Showroom preview"
            src={`/projects/${projectId}/preview`}
            allow="fullscreen"
            className="absolute top-0 bg-ink"
            style={{
              width,
              height: pane.height / scale,
              left: (pane.width - width * scale) / 2,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
