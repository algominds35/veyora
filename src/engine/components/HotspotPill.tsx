import { ArrowUpRight, Building2 } from "lucide-react";
import type { CSSProperties } from "react";
import { hoverHandlers } from "../hover";
import type { Availability, Hotspot } from "../schema";
import { AvailabilityDot } from "./AvailabilityDot";

export type HotspotCaption = {
  title: string;
  detail?: string;
  availability?: Availability;
  /** Short name, used where there is little room. */
  marker?: string;
};

type HotspotPillProps = {
  hotspot: Hotspot;
  caption: HotspotCaption;
  active: boolean;
  compact: boolean;
  onActivate: (id: string | null) => void;
  onSelect: (hotspot: Hotspot) => void;
  tabIndex?: number;
  className: string;
  style?: CSSProperties;
};

/** One label on a picture, a panorama or a model. It looks the same in all three. */
export function HotspotPill({
  hotspot,
  caption: { title, detail, availability, marker },
  active,
  compact,
  onActivate,
  onSelect,
  tabIndex = 0,
  className,
  style,
}: HotspotPillProps) {
  const button = {
    type: "button" as const,
    "data-hotspot": hotspot.id,
    onClick: () => onSelect(hotspot),
    onFocus: () => onActivate(hotspot.id),
    onBlur: () => onActivate(null),
    ...hoverHandlers((over) => onActivate(over ? hotspot.id : null)),
    tabIndex,
    style,
  };
  const shape = `${className} flex items-center whitespace-nowrap transition-colors`;

  if (hotspot.kind === "feature") {
    return (
      <button
        {...button}
        aria-label={title}
        aria-pressed={active}
        className={`${shape} min-h-9 gap-2 rounded-full py-1.5 pr-3.5 pl-2 text-[13px] leading-4 ${active ? "bg-paper text-ink" : "bg-ink/70 text-paper backdrop-blur-sm"} ${compact ? "max-w-44" : ""}`}
      >
        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full border border-current/60">
          <span className="size-1.5 rounded-full bg-current" />
        </span>
        <span className="truncate">{title}</span>
      </button>
    );
  }

  if (hotspot.kind === "floor") {
    return (
      <button
        {...button}
        aria-label={[title, detail].filter(Boolean).join(", ")}
        className={`${shape} gap-1.5 rounded-sm px-2 py-1 text-[12px] leading-4 tabular-nums ${active ? "bg-paper text-ink" : "bg-ink/70 text-paper"}`}
      >
        {active ? title : (marker ?? title)}
        {availability ? <AvailabilityDot availability={availability} /> : null}
        {active && detail && !compact ? <span className="text-muted">{detail}</span> : null}
      </button>
    );
  }

  if (hotspot.kind === "residence") {
    return (
      <button
        {...button}
        className={`${shape} gap-2 rounded-sm px-3 py-2 text-[13px] shadow-lg ${active ? "bg-ink text-paper" : "bg-paper text-ink"}`}
      >
        {availability ? <AvailabilityDot availability={availability} /> : null}
        {compact ? (marker ?? title) : title}
      </button>
    );
  }

  if (hotspot.kind === "building") {
    return (
      <button
        {...button}
        className={`${shape} gap-2.5 rounded-sm text-left shadow-lg ${compact ? "px-2.5 py-2" : "px-3.5 py-2.5"} ${active ? "bg-accent text-paper" : "bg-paper text-ink"}`}
      >
        {compact ? null : <Building2 size={18} aria-hidden />}
        <span>
          <span className={`block font-serif leading-tight ${compact ? "text-sm" : "text-lg"}`}>{title}</span>
          {detail && !compact ? <span className="block text-xs opacity-75">{detail}</span> : null}
        </span>
      </button>
    );
  }

  return (
    <button
      {...button}
      className={`${shape} gap-1.5 rounded-full py-2 pr-2.5 pl-3.5 text-[13px] leading-4 shadow-lg ${active ? "bg-accent text-paper" : "bg-paper/95 text-ink"}`}
    >
      {title}
      <ArrowUpRight size={14} aria-hidden />
    </button>
  );
}
