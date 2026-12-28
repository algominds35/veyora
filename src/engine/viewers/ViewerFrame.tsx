import { Minus, Plus } from "lucide-react";
import type { ReactNode, Ref } from "react";
import type { Hotspot } from "../schema";
import { HotspotPill, type HotspotCaption } from "../components/HotspotPill";

export type ViewerProps = {
  alt: string;
  activeId: string | null;
  onActivate: (id: string | null) => void;
  onSelect: (hotspot: Hotspot) => void;
  caption: (hotspot: Hotspot) => HotspotCaption;
  /** On a page that scrolls, the wheel and vertical swipes keep scrolling the page. */
  pageScrolls: boolean;
  /** Drawn over the view and under its labels, to keep text on top readable. */
  shade?: ReactNode;
  onReady: () => void;
  /** The file could not be drawn, so the showroom should offer another way to look. */
  onFail: () => void;
};

type ViewerFrameProps = {
  label: string;
  frameRef: Ref<HTMLDivElement>;
  canvasRef: Ref<HTMLCanvasElement>;
  pageScrolls: boolean;
  shade?: ReactNode;
  onZoom: (closer: boolean) => void;
  children: ReactNode;
};

/** What the panorama and the model share: a canvas that takes the keyboard, labels and zoom. */
export function ViewerFrame({ label, frameRef, canvasRef, pageScrolls, shade, onZoom, children }: ViewerFrameProps) {
  const zoomButton = "flex size-10 items-center justify-center";
  return (
    <div ref={frameRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={`${label} Use the arrow keys to look around, and plus or minus to zoom.`}
        className="block h-full w-full cursor-grab outline-offset-[-3px] select-none active:cursor-grabbing"
        style={{ touchAction: pageScrolls ? "pan-y" : "none" }}
      />
      {shade}
      {children}
      <div className="absolute top-1/2 right-4 z-10 -translate-y-1/2 divide-y divide-[var(--line)] rounded-sm bg-paper text-ink shadow-lg @3xl:right-8 @5xl:top-36 @5xl:right-auto @5xl:left-8 @5xl:translate-y-0">
        <button type="button" onClick={() => onZoom(true)} aria-label="Zoom in" className={zoomButton}>
          <Plus size={16} />
        </button>
        <button type="button" onClick={() => onZoom(false)} aria-label="Zoom out" className={zoomButton}>
          <Minus size={16} />
        </button>
      </div>
    </div>
  );
}

type ViewerLabelsProps = Pick<ViewerProps, "activeId" | "onActivate" | "onSelect" | "caption"> & {
  hotspots: Hotspot[];
  compact: boolean;
  register: (id: string, node: HTMLElement | null) => void;
};

/** Labels are placed by the viewer on every frame, because the places they name keep moving. */
export function ViewerLabels({ hotspots, register, activeId, onActivate, onSelect, caption, compact }: ViewerLabelsProps) {
  return hotspots.map((hotspot) => (
    <div
      key={hotspot.id}
      ref={(node) => register(hotspot.id, node)}
      className={`pointer-events-none absolute top-0 left-0 will-change-transform ${hotspot.id === activeId ? "z-10" : ""}`}
      style={{ visibility: "hidden" }}
    >
      <HotspotPill
        hotspot={hotspot}
        caption={caption(hotspot)}
        active={hotspot.id === activeId}
        compact={compact}
        onActivate={onActivate}
        onSelect={onSelect}
        className="pointer-events-auto -translate-1/2"
      />
    </div>
  ));
}

/** Moves a label to where its place is on screen, or hides it when that is out of view. */
export function placeLabel(node: HTMLElement | undefined, x: number, y: number, visible: boolean): void {
  if (!node) return;
  node.style.visibility = visible ? "visible" : "hidden";
  if (visible) node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
}
