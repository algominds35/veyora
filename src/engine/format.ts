import type { Availability, Residence } from "./schema";

export function formatAvailability(status: Availability): string {
  switch (status) {
    case "available":
      return "Available";
    case "reserved":
      return "Reserved";
    case "sold":
      return "Sold";
    case "coming_soon":
      return "Coming soon";
  }
}

export function formatPrice(residence: Residence): string | null {
  if (residence.price === undefined || !residence.currency) {
    return residence.priceOnRequest ? "Price on request" : null;
  }
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: residence.currency,
    maximumFractionDigits: 0,
  }).format(residence.price);
}

export type AreaUnit = "sqm" | "sqft";

const SQFT_PER_SQM = 10.763910416709722;

export function formatArea(sqm: number, unit: AreaUnit = "sqm"): string {
  const value = unit === "sqft" ? Math.round(sqm * SQFT_PER_SQM) : Math.round(sqm * 10) / 10;
  return `${value.toLocaleString("en-GB")} ${unit === "sqft" ? "sq ft" : "m²"}`;
}

function formatCount(value: number, singular: string): string {
  return `${value} ${value === 1 ? singular : `${singular}s`}`;
}

/** Only facts that were supplied; an unknown value is left out, not shown as zero. */
export function residenceFacts(residence: Residence, unit?: AreaUnit): string[] {
  const facts: string[] = [];
  if (residence.bedrooms !== undefined) {
    facts.push(residence.bedrooms === 0 ? "Studio" : formatCount(residence.bedrooms, "bedroom"));
  }
  if (residence.bathrooms !== undefined) {
    facts.push(formatCount(residence.bathrooms, "bathroom"));
  }
  if (residence.interiorSqm !== undefined) {
    facts.push(formatArea(residence.interiorSqm, unit));
  }
  return facts;
}
