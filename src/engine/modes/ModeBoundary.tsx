"use client";

import type { ModeSelection } from "../visualization-mode";

type ModeBoundaryProps = {
  selection: ModeSelection;
  requested: "panorama" | "realtime_3d";
};

export function ModeBoundary({ selection, requested }: ModeBoundaryProps) {
  const title =
    requested === "realtime_3d"
      ? "Real-time 3D is not available for this showroom"
      : "Panoramic viewing is not available for this showroom";

  const detail =
    requested === "realtime_3d"
      ? "Mode C requires a genuine GLB or glTF architectural model. Photographs, brochures, and floor plans are not converted into a navigable 3D building."
      : "Mode B requires genuine panoramic images. Standard architectural photographs are shown in the cinematic image-based showroom instead.";

  return (
    <section className="flex min-h-dvh items-center justify-center bg-paper px-6 py-16 text-ink">
      <div className="max-w-xl border border-[var(--line)] bg-paper-strong p-8">
        <p className="text-xs tracking-[0.22em] text-copper uppercase">Visualization boundary</p>
        <h1 className="mt-4 font-serif text-4xl leading-tight">{title}</h1>
        <p className="mt-4 text-base leading-7 text-muted">{detail}</p>
        <p className="mt-4 text-sm leading-6 text-muted">{selection.reason}</p>
      </div>
    </section>
  );
}
