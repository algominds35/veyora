import {
  propertyFactsSchema,
  slugId,
  type ModelAmenity,
  type ModelImage,
  type ModelPlan,
  type ModelResidence,
  type PropertyFacts,
  type Source,
} from "../model";
import { residenceIdentity, residenceKey, unitKey } from "../rules/residences";
import { toSqm } from "../vocabulary";
import type { DocumentReading, ImageReading } from "./schema";

function plain(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function digits(value: number): string {
  return String(value).replace(/\D/g, "");
}

/**
 * The model's word is never enough. A value counts as supported only when the
 * cited page really contains it; anything else is left for the customer to confirm.
 */
export function mergeDocumentReading(
  base: { facts: PropertyFacts; residences: ModelResidence[]; amenities: ModelAmenity[] },
  reading: DocumentReading,
  textOf: (page: number) => string | null,
  sourceFor: (page: number) => Source,
): { facts: PropertyFacts; residences: ModelResidence[]; amenities: ModelAmenity[] } {
  const facts: Record<string, unknown> = { ...base.facts };
  for (const [key, entry] of Object.entries(reading.facts)) {
    const page = entry ? textOf(entry.page) : null;
    if (!entry || page === null) {
      continue;
    }
    const existing = base.facts[key as keyof PropertyFacts];
    if (existing && existing.confidence !== "uncertain") {
      continue;
    }
    const quoted = entry.quote.length > 1 && plain(page).includes(plain(entry.quote));
    const stated = plain(entry.quote).includes(plain(String(entry.value)));
    const candidate = {
      [key]: {
        value: entry.value,
        source: sourceFor(entry.page),
        confidence: quoted && stated ? "supported" : "uncertain",
      },
    };
    if (propertyFactsSchema.safeParse(candidate).success) {
      Object.assign(facts, candidate);
    }
  }

  const residences = new Map(base.residences.map((residence) => [residenceKey(residence), residence]));
  for (const row of reading.residences) {
    const page = textOf(row.page);
    const identity = residenceIdentity(row.unitNumber);
    const unit = unitKey(identity.unitNumber);
    const sameUnit = [...residences].filter(([, residence]) => unitKey(residence.unitNumber) === unit);
    // Two buildings can share a unit number, and the page does not say which one is meant.
    if (page === null || !unit || sameUnit.length > 1) {
      continue;
    }
    const key = sameUnit[0]?.[0] ?? unit;
    const pageDigits = page.replace(/[^\d]+/g, (gap) => (/^[.,\s']$/.test(gap) ? "" : " "));
    const printed = (value: number | null) => value === null || pageDigits.includes(digits(value));
    const areaUnit = row.areaUnit;
    const currency = row.currency && /^[A-Za-z]{3}$/.test(row.currency) ? row.currency.toUpperCase() : undefined;
    const verified =
      plain(page).includes(plain(identity.unitNumber)) &&
      [row.price, row.interiorArea, row.exteriorArea].every(printed);
    const reported: Partial<ModelResidence> = {
      typeLabel: row.typeLabel ?? undefined,
      level: row.level ?? undefined,
      bedrooms: row.bedrooms !== null && row.bedrooms >= 0 ? row.bedrooms : undefined,
      bathrooms: row.bathrooms !== null && row.bathrooms >= 0 ? row.bathrooms : undefined,
      interiorSqm: areaUnit && row.interiorArea ? toSqm(row.interiorArea, areaUnit) : undefined,
      exteriorSqm: areaUnit && row.exteriorArea ? toSqm(row.exteriorArea, areaUnit) : undefined,
      price: row.price !== null && row.price > 0 && currency ? row.price : undefined,
      currency: row.price !== null && row.price > 0 ? currency : undefined,
      priceOnRequest: row.priceOnRequest || undefined,
      availability: row.availability ?? undefined,
    };
    const additions = Object.fromEntries(Object.entries(reported).filter(([, value]) => value !== undefined));
    const existing = residences.get(key);
    if (existing) {
      const fills = Object.keys(additions).some((field) => !(field in existing));
      residences.set(key, {
        ...additions,
        ...existing,
        confidence: fills && !verified ? "uncertain" : existing.confidence,
      });
    } else {
      const name = row.name?.trim() || identity.name;
      residences.set(key, {
        ...additions,
        id: slugId("residence", name),
        unitNumber: identity.unitNumber,
        name,
        source: sourceFor(row.page),
        confidence: verified ? "supported" : "uncertain",
      });
    }
  }

  const amenities = new Map(base.amenities.map((amenity) => [plain(amenity.name), amenity]));
  for (const entry of reading.amenities) {
    const page = textOf(entry.page);
    const key = plain(entry.name);
    if (page === null || !key || !plain(page).includes(key) || amenities.has(key)) {
      continue;
    }
    const summary = entry.summary && plain(page).includes(plain(entry.summary)) ? entry.summary : undefined;
    amenities.set(key, {
      id: slugId("amenity", entry.name),
      name: entry.name,
      summary,
      source: sourceFor(entry.page),
      confidence: "supported",
    });
  }

  return {
    facts: facts as PropertyFacts,
    residences: [...residences.values()],
    amenities: [...amenities.values()],
  };
}

/** Captions and file names win; vision fills in what they do not say. */
export function mergeImageReadings(
  images: ModelImage[],
  readings: ImageReading[],
  isOpen: (image: ModelImage) => boolean = (image) => image.confidence === "uncertain",
): ModelImage[] {
  const byId = new Map(readings.map((reading) => [reading.imageId, reading]));
  return images.map((image) => {
    const reading = byId.get(image.assetId);
    if (!reading || !isOpen(image)) {
      return image;
    }
    const interior = reading.category === "interior";
    return {
      ...image,
      category: reading.category,
      roomKind: interior ? (reading.roomKind ?? undefined) : undefined,
      roomName: undefined,
      decorative: undefined,
      label: image.label ?? (reading.description.slice(0, 80) || undefined),
      confidence: reading.certain ? "supported" : "uncertain",
    };
  });
}

/** Positions read from a picture are suggestions until the customer checks them. */
export function mergePlanReadings(plans: ModelPlan[], readings: ImageReading[]): ModelPlan[] {
  const byId = new Map(readings.map((reading) => [reading.imageId, reading]));
  return plans.map((plan) => {
    const rooms = byId.get(plan.assetId)?.planRooms ?? [];
    if (plan.rooms.length > 0 || rooms.length === 0) {
      return plan;
    }
    return {
      ...plan,
      rooms: rooms
        .filter((room) => room.name.trim() && room.x >= 0 && room.x <= 1 && room.y >= 0 && room.y <= 1)
        .map((room) => ({ ...room, name: room.name.trim(), confidence: "uncertain" as const })),
    };
  });
}
