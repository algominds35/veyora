import type { Availability, Currency, Residence } from "./schema";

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

export function currencyLabel(currency: Currency): string {
  return currency;
}
