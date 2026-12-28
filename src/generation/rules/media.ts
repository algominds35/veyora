import type { ModelAmenity, ModelImage, ModelResidence, PlanRoom, Source } from "../model";
import { slugId } from "../model";
import { columnBelow, headingOf, type Box, type PageLayout } from "../pdf/layout";
import { categoryIn, mentionsAmenity, parseArea, roomLabel, squash } from "../vocabulary";
import { withoutPanoramaWords } from "../panorama";
import { residenceKey, pageTables, unitKey } from "./residences";

export type MediaEvidence = {
  assetId: string;
  source: Source;
  caption?: string;
  heading?: string;
  filename?: string;
  isCover?: boolean;
  isPanorama?: boolean;
  width?: number;
  height?: number;
};

/** One picture is often used twice, and only one of the uses may say what it shows. */
export function bestEvidence(evidence: MediaEvidence[]): MediaEvidence[] {
  const byAsset = new Map<string, MediaEvidence>();
  for (const item of evidence) {
    const known = byAsset.get(item.assetId);
    if (!known || (!categoryIn(known.caption ?? "") && categoryIn(item.caption ?? ""))) {
      byAsset.set(item.assetId, item);
    }
  }
  return [...byAsset.values()];
}

/** Residences named in a piece of text by unit, name or apartment type. */
export function residencesIn(text: string, residences: ModelResidence[]): string[] {
  const padded = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const mentions = (phrase: string) =>
    padded.includes(` ${phrase.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `);
  const named = residences.filter(
    (residence) =>
      mentions(residence.name) ||
      // A bare number such as "2" is too common in prose to identify a home.
      (/\d/.test(residence.unitNumber) && /[a-z]/i.test(residence.unitNumber) && mentions(residence.unitNumber)),
  );
  if (named.length > 0) {
    return named.map((residence) => residence.id);
  }
  return residences
    .filter((residence) => residence.typeLabel && mentions(residence.typeLabel))
    .map((residence) => residence.id);
}

export function readableFilename(filename: string): string {
  return squash(
    filename
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2"),
  );
}

export function describeImage(evidence: MediaEvidence, residences: ModelResidence[]): ModelImage {
  const readable = evidence.filename ? readableFilename(evidence.filename) : undefined;
  const filename = readable && evidence.isPanorama ? withoutPanoramaWords(readable) || readable : readable;
  const texts = [evidence.caption, filename, evidence.heading].filter((text): text is string => Boolean(text));
  const underAmenities = /\b(?:amenities|facilities|shared spaces)\b/i.test(evidence.heading ?? "");
  const matched = texts.map((text) => ({ text, reading: categoryIn(text) })).find(({ reading }) => reading);
  const residenceIds = texts.map((text) => residencesIn(text, residences)).find((ids) => ids.length > 0) ?? [];

  let category = matched?.reading?.category ?? "unknown";
  let room = matched?.reading?.room;
  if (underAmenities && evidence.caption && category !== "logo") {
    category = "amenity";
    room = undefined;
  } else if (category === "amenity" && residenceIds.length > 0) {
    category = "interior";
    room = { kind: "other", name: matched!.text };
  }

  // A drawing cannot be stood inside.
  if (evidence.isPanorama && ["floor_plan", "master_plan", "logo"].includes(category)) {
    category = "unknown";
  }

  const isCover = category === "unknown" && evidence.isCover;
  if (isCover) {
    category = "exterior";
  }
  const onlyHome = residences.length === 1 && category === "interior" ? [residences[0]!.id] : [];

  return {
    assetId: evidence.assetId,
    category,
    // Text near a cover image is a title or a legal line, not a caption.
    label: isCover ? "Cover image" : (evidence.caption ?? filename),
    roomKind: category === "interior" ? room?.kind : undefined,
    roomName: category === "interior" ? room?.name : undefined,
    residenceIds: category === "interior" ? (residenceIds.length > 0 ? residenceIds : onlyHome) : [],
    projection: evidence.isPanorama ? "equirectangular" : undefined,
    width: evidence.width,
    height: evidence.height,
    source: evidence.source,
    confidence: isCover || category === "unknown" ? "uncertain" : "supported",
  };
}

export function amenityFromImage(image: ModelImage): ModelAmenity | null {
  if (image.category !== "amenity" || !image.label) {
    return null;
  }
  return {
    id: slugId("amenity", image.label),
    name: image.label,
    imageAssetId: image.projection ? undefined : image.assetId,
    source: image.source,
    confidence: image.confidence,
  };
}

/** Short lines directly beneath an amenities heading. */
export function readAmenityList(page: PageLayout, source: Source): ModelAmenity[] {
  const heading = page.segments.find((segment) =>
    /^(?:the |residents'? )?(?:amenities|facilities|shared spaces)$/i.test(segment.text),
  );
  if (!heading) {
    return [];
  }
  const names = columnBelow(page.segments, heading)
    .map((segment) => squash(segment.text.replace(/^[•·\-–—*▪]\s*/, "")))
    .filter((text) => text.length <= 48 && text.split(" ").length <= 6 && !/[@\d]|enquir/i.test(text));
  if (!names.some(mentionsAmenity)) {
    return [];
  }
  return names.map((name) => ({
    id: slugId("amenity", name),
    name,
    source,
    confidence: "supported" as const,
  }));
}

export type PlanLabel = { name: string; kind: PlanRoom["kind"]; areaSqm?: number; x: number; y: number };

/** Room names printed on a drawing, with any measurement written beneath them. Points are page units. */
export function planLabels(page: PageLayout): PlanLabel[] {
  return page.segments.flatMap((segment) => {
    const room = roomLabel(segment.text);
    if (!room) {
      return [];
    }
    const centre = segment.x + segment.width / 2;
    const measurement = page.segments
      .filter(
        (candidate) =>
          candidate.y > segment.y &&
          candidate.y - segment.y < segment.height * 2.6 &&
          Math.abs(candidate.x + candidate.width / 2 - centre) < Math.max(segment.width, candidate.width) * 0.6,
      )
      .map((candidate) => parseArea(candidate.text))
      .find(Boolean);
    return [
      {
        ...room,
        areaSqm: measurement?.sqm,
        x: centre,
        y: segment.y + segment.height / 2,
      },
    ];
  });
}

export function looksLikePlanPage(page: PageLayout, filename: string): boolean {
  if (pageTables(page).some((rows) => rows.length > 1)) {
    return false;
  }
  const labels = planLabels(page);
  const heading = headingOf(page)?.text ?? "";
  const titled = /\bplans?\b|\b(?:ground|first|second|third|lower|upper)\s+(?:floor|level)\b/i.test(
    `${heading} ${readableFilename(filename)}`,
  );
  const distinctRows = new Set(labels.map((label) => Math.round(label.y / 20))).size;
  return titled ? labels.length >= 2 : labels.length >= 4 && distinctRows >= 2 && page.images.length === 0;
}

export function toPlanRooms(labels: PlanLabel[], page: { width: number; height: number }, region: Box): PlanRoom[] {
  return labels
    .map((label) => ({
      name: label.name,
      kind: label.kind,
      areaSqm: label.areaSqm,
      x: (label.x / page.width - region.x) / region.width,
      y: (label.y / page.height - region.y) / region.height,
      confidence: "supported" as const,
    }))
    .filter((room) => room.x >= 0 && room.x <= 1 && room.y >= 0 && room.y <= 1);
}

export function mergeInventory(
  brochure: ModelResidence[],
  inventory: ModelResidence[],
): { residences: ModelResidence[]; conflicts: string[] } {
  const merged = new Map(brochure.map((residence) => [residenceKey(residence), residence]));
  const sharedUnits = (unit: string) => inventory.filter((row) => unitKey(row.unitNumber) === unit).length > 1;
  const conflicts: string[] = [];
  for (const row of inventory) {
    const unit = unitKey(row.unitNumber);
    // A brochure often leaves out the building, which the inventory then adds.
    const key = !merged.has(residenceKey(row)) && merged.has(unit) && !sharedUnits(unit) ? unit : residenceKey(row);
    const existing = merged.get(key);
    if (existing?.price !== undefined && row.price !== undefined && existing.price !== row.price) {
      conflicts.push(row.unitNumber);
    }
    // The inventory file is the customer's current list, so it wins over the brochure.
    merged.set(key, existing ? { ...existing, ...row, id: existing.id, name: existing.name } : row);
  }
  return { residences: [...merged.values()], conflicts };
}
