import type { Availability } from "../schema";

const COLORS: Record<Availability, string> = {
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
      style={{ background: COLORS[availability] }}
    />
  );
}
