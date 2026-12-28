import { formatAvailability } from "../format";
import type { Availability } from "../schema";

export const AVAILABILITY_COLORS: Record<Availability, string> = {
  available: "#3f8f63",
  reserved: "#c58a2b",
  sold: "#a5483a",
  coming_soon: "#5f7f9c",
};

/** Always used beside a name or the status in words, so colour is never the only signal. */
export function AvailabilityDot({ availability }: { availability: Availability }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2 shrink-0 rounded-full"
      style={{ background: AVAILABILITY_COLORS[availability] }}
    />
  );
}

const ORDER: Availability[] = ["available", "reserved", "sold", "coming_soon"];

/** Explains the colours, and only the ones that are on screen. */
export function AvailabilityLegend({ statuses }: { statuses: (Availability | undefined)[] }) {
  const shown = ORDER.filter((status) => statuses.includes(status));
  return shown.length > 0 ? (
    <ul aria-label="Availability" className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      {shown.map((status) => (
        <li key={status} className="flex items-center gap-1.5">
          <AvailabilityDot availability={status} />
          {formatAvailability(status)}
        </li>
      ))}
    </ul>
  ) : null;
}
