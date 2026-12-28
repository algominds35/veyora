"use client";

import { ArrowUpRight } from "lucide-react";
import type { CSSProperties } from "react";
import { projectNormalizedPoint, regionBounds } from "../geometry";
import { hoverHandlers } from "../hover";
import type { Availability, Hotspot, Point } from "../schema";
import { AvailabilityDot } from "./AvailabilityDot";
import { CAMERA_TRANSITION, type StageFrame } from "./SceneStage";

export type HotspotCaption = {
  title: string;
  detail?: string;
  availability?: Availability;
  /** Shown on the building before a buyer points at anything. */
  marker?: string;
};

type HotspotHandlers = {
  hotspots: Hotspot[];
  activeId: string | null;
  onActivate: (id: string | null) => void;
  onSelect: (hotspot: Hotspot) => void;
};

const UNIT = 1000;
const toPoints = (polygon: Point[]) => polygon.map((point) => `${point.x * UNIT},${point.y * UNIT}`).join(" ");

/** The clickable areas themselves. They sit on the picture, so the camera moves them with it. */
export function HotspotRegions({
  hotspots,
  activeId,
  onActivate,
  onSelect,
  spotlight,
  tone,
}: HotspotHandlers & { spotlight?: Point[]; tone: "photo" | "plan" }) {
  const highlight = tone === "plan" ? "var(--accent)" : "var(--paper)";
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${UNIT} ${UNIT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {spotlight ? (
        <path
          d={`M0 0H${UNIT}V${UNIT}H0Z M${toPoints(spotlight).replaceAll(" ", " L")}Z`}
          fillRule="evenodd"
          fill="var(--ink)"
          fillOpacity={0.38}
        />
      ) : null}
      {hotspots.map((hotspot) => {
        if (!hotspot.polygon) {
          return null;
        }
        const active = hotspot.id === activeId;
        return (
          <polygon
            key={hotspot.id}
            data-hotspot={hotspot.id}
            points={toPoints(hotspot.polygon)}
            className="pointer-events-auto cursor-pointer transition-[fill-opacity,stroke-opacity] duration-300"
            fill={highlight}
            fillOpacity={active ? (tone === "plan" ? 0.2 : 0.34) : 0}
            stroke={highlight}
            strokeOpacity={active ? 0.95 : tone === "plan" ? 0 : 0.28}
            strokeWidth={active ? 2 : 1}
            vectorEffect="non-scaling-stroke"
            {...hoverHandlers((over) => onActivate(over ? hotspot.id : null))}
            onClick={() => onSelect(hotspot)}
          />
        );
      })}
    </svg>
  );
}

/**
 * Labels keep one size while the camera moves, and are what keyboards and screen readers use.
 * Those that appear or grow on hover never take the pointer: one that slid under it between
 * press and release would cancel the click on the region below.
 */
export function HotspotLabels({
  hotspots,
  activeId,
  onActivate,
  onSelect,
  frame,
  still,
  caption,
}: HotspotHandlers & {
  frame: StageFrame;
  still: boolean;
  caption: (hotspot: Hotspot) => HotspotCaption;
}) {
  const { box, container } = frame;
  const compact = container.width < 640;

  return hotspots.map((hotspot) => {
    const active = hotspot.id === activeId;
    const { title, detail, availability, marker } = caption(hotspot);
    const onBuilding = hotspot.kind === "floor" || hotspot.kind === "residence";
    const bounds = hotspot.polygon ? regionBounds(hotspot.polygon) : null;
    const point = projectNormalizedPoint(
      onBuilding && bounds
        ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
        : hotspot.position,
      box,
    );
    const visible = point.x > -20 && point.x < container.width + 20 && point.y > -20 && point.y < container.height + 20;
    const place = (x: number, y: number, shift: string): CSSProperties => ({
      transform: `translate(${x}px, ${y}px) ${shift}`,
      transition: still ? "none" : CAMERA_TRANSITION,
    });
    const handlers = {
      type: "button" as const,
      onClick: () => onSelect(hotspot),
      onFocus: () => onActivate(hotspot.id),
      onBlur: () => onActivate(null),
      ...hoverHandlers((over) => onActivate(over ? hotspot.id : null)),
      tabIndex: visible ? 0 : -1,
    };

    if (hotspot.kind === "floor" && bounds) {
      const edge = projectNormalizedPoint({ x: bounds.minX, y: hotspot.position.y }, box);
      return (
        <div key={hotspot.id}>
          {marker ? (
            <span
              aria-hidden
              className={`pointer-events-none absolute top-0 left-0 rounded-sm px-1.5 py-0.5 text-[11px] leading-4 tabular-nums transition-colors ${active ? "bg-paper text-ink" : "bg-ink/55 text-paper"}`}
              style={place(Math.max(edge.x + 4, 6), edge.y, "translateY(-50%)")}
            >
              {marker}
            </span>
          ) : null}
          <button
            {...handlers}
            aria-label={[title, detail].filter(Boolean).join(", ")}
            className={`pointer-events-none absolute top-0 left-0 flex items-baseline gap-2.5 rounded-sm bg-paper px-3.5 py-2 whitespace-nowrap text-ink shadow-lg ${active ? "" : "opacity-0"}`}
            style={place(point.x, point.y, "translate(-50%, -50%)")}
          >
            <span className="font-serif text-lg leading-none">{title}</span>
            {detail ? <span className="text-xs text-muted">{detail}</span> : null}
          </button>
        </div>
      );
    }

    if (hotspot.kind === "residence") {
      return (
        <button
          key={hotspot.id}
          {...handlers}
          className={`absolute top-0 left-0 flex items-center gap-2 rounded-sm px-3 py-2 text-[13px] whitespace-nowrap shadow-lg transition-colors ${active ? "bg-ink text-paper" : "bg-paper text-ink"}`}
          style={place(point.x, point.y, "translate(-50%, -50%)")}
        >
          {availability ? <AvailabilityDot availability={availability} /> : null}
          {compact ? (marker ?? title) : title}
        </button>
      );
    }

    if (hotspot.kind === "room" && hotspot.polygon && bounds) {
      const width = (bounds.maxX - bounds.minX) * box.renderedWidth;
      const fits = title.length * (compact ? 6 : 7) + (compact ? 14 : 24) <= width;
      return (
        <button
          key={hotspot.id}
          {...handlers}
          aria-label={title}
          className={`absolute top-0 left-0 flex items-center justify-center rounded-full whitespace-nowrap shadow-md transition-colors ${active ? "z-10 bg-accent text-paper" : "bg-paper/95 text-ink"} ${
            fits ? "" : "pointer-events-none"
          } ${fits || active ? (compact ? "px-2 py-1 text-[11px] leading-4" : "px-3 py-1.5 text-[13px] leading-4") : "size-5"
          }`}
          style={place(point.x, point.y, "translate(-50%, -50%)")}
        >
          {fits || active ? title : <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
        </button>
      );
    }

    return (
      <button
        key={hotspot.id}
        {...handlers}
        className={`absolute top-0 left-0 flex items-center gap-1.5 rounded-full py-2 pr-2.5 pl-3.5 text-[13px] leading-4 whitespace-nowrap shadow-lg transition-colors ${active ? "bg-accent text-paper" : "bg-paper/95 text-ink"}`}
        style={place(point.x, point.y, "translate(-50%, -50%)")}
      >
        {title}
        <ArrowUpRight size={14} aria-hidden />
      </button>
    );
  });
}
