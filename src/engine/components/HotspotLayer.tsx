"use client";

import { polygonToSvgPoints, projectNormalizedPoint, type FittedImageBox, type Size } from "../geometry";
import type { Hotspot } from "../schema";

type HotspotLayerProps = {
  hotspots: Hotspot[];
  box: FittedImageBox;
  container: Size;
  activeId?: string | null;
  onSelect: (hotspot: Hotspot) => void;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function hotspotLabel(label: string, compact: boolean): string {
  if (!compact) {
    return label;
  }
  return label
    .replace("Penthouse ", "PH ")
    .replace("Level ", "")
    .replace("Primary bedroom", "Primary")
    .replace("Living room", "Living");
}

export function HotspotLayer({
  hotspots,
  box,
  container,
  activeId,
  onSelect,
}: HotspotLayerProps) {
  if (box.renderedWidth <= 0 || box.renderedHeight <= 0) {
    return null;
  }

  return (
    <div className="absolute inset-0 z-10">
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
        {hotspots.map((hotspot) => {
          if (!hotspot.polygon) {
            return null;
          }
          const active = hotspot.id === activeId;
          return (
            <polygon
              key={`${hotspot.id}-poly`}
              points={polygonToSvgPoints(hotspot.polygon, box)}
              className="cursor-pointer transition-colors"
              fill={active ? "rgba(196,165,116,0.32)" : "rgba(243,238,228,0.14)"}
              stroke={active ? "#c4a574" : "rgba(243,238,228,0.78)"}
              strokeWidth={active ? 2.5 : 1.5}
              onMouseEnter={() => undefined}
              onClick={() => onSelect(hotspot)}
            />
          );
        })}
      </svg>
      {hotspots.map((hotspot) => {
        const compact = container.width < 640;
        if (compact && hotspot.kind === "navigation") {
          return null;
        }
        const point = projectNormalizedPoint(hotspot.position, box);
        const active = hotspot.id === activeId;
        const text = hotspotLabel(hotspot.label, compact);
        const halfWidth = Math.min(Math.max(text.length * 4.4 + 18, 28), container.width / 2 - 8);
        const left = clamp(point.x, halfWidth, Math.max(container.width - halfWidth, halfWidth));
        const top = clamp(point.y, 24, Math.max(container.height - 24, 24));
        return (
          <button
            key={hotspot.id}
            type="button"
            onClick={() => onSelect(hotspot)}
            className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-1.5 text-left text-xs tracking-[0.14em] uppercase shadow-sm backdrop-blur-md transition"
            style={{
              left,
              top,
              borderColor: active ? "#c4a574" : "rgba(243,238,228,0.55)",
              background: active ? "rgba(29,25,20,0.82)" : "rgba(29,25,20,0.58)",
              color: "#f3eee4",
            }}
            aria-label={hotspot.label}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
