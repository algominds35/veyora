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

  const compact = container.width < 640;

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
        if (compact && hotspot.kind === "navigation") {
          return null;
        }
        const point = projectNormalizedPoint(hotspot.position, box);
        const active = hotspot.id === activeId;
        const maxLabelWidth = compact ? Math.min(148, container.width - 16) : Math.min(220, container.width - 16);
        const halfWidth = maxLabelWidth / 2;
        const left = clamp(point.x, halfWidth + 8, Math.max(container.width - halfWidth - 8, halfWidth + 8));
        const top = clamp(point.y, 22, Math.max(container.height - 22, 22));
        return (
          <button
            key={hotspot.id}
            type="button"
            onClick={() => onSelect(hotspot)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border text-center shadow-sm backdrop-blur-md transition ${
              compact
                ? "max-w-[9.25rem] px-2.5 py-1 text-[11px] leading-4 tracking-normal"
                : "whitespace-nowrap px-3 py-1.5 text-xs tracking-[0.14em] uppercase"
            }`}
            style={{
              left,
              top,
              maxWidth: maxLabelWidth,
              borderColor: active ? "#c4a574" : "rgba(243,238,228,0.55)",
              background: active ? "rgba(29,25,20,0.82)" : "rgba(29,25,20,0.58)",
              color: "#f3eee4",
            }}
            aria-label={hotspot.label}
          >
            {hotspot.label}
          </button>
        );
      })}
    </div>
  );
}
