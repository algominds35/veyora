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
              fill={active ? "color-mix(in srgb, var(--copper-soft) 32%, transparent)" : "color-mix(in srgb, var(--paper) 14%, transparent)"}
              stroke={active ? "var(--copper-soft)" : "color-mix(in srgb, var(--paper) 78%, transparent)"}
              strokeWidth={active ? 2.5 : 1.5}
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
              borderColor: active ? "var(--copper-soft)" : "color-mix(in srgb, var(--paper) 55%, transparent)",
              background: active ? "color-mix(in srgb, var(--ink) 88%, transparent)" : "color-mix(in srgb, var(--ink) 68%, transparent)",
              color: "var(--paper)",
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
