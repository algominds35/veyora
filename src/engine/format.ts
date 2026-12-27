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
    return null;
  }
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: residence.currency,
    maximumFractionDigits: 0,
  }).format(residence.price);
}

export function formatArea(value: number): string {
  return `${value} m²`;
}

function formatCount(value: number, singular: string): string {
  return `${value} ${value === 1 ? singular : `${singular}s`}`;
}

/** Only facts that were supplied; an unknown value is left out, not shown as zero. */
export function residenceFacts(residence: Residence): string[] {
  const facts: string[] = [];
  if (residence.bedrooms !== undefined) {
    facts.push(residence.bedrooms === 0 ? "Studio" : formatCount(residence.bedrooms, "bedroom"));
  }
  if (residence.bathrooms !== undefined) {
    facts.push(formatCount(residence.bathrooms, "bathroom"));
  }
  if (residence.interiorSqm !== undefined) {
    facts.push(formatArea(residence.interiorSqm));
  }
  return facts;
}
