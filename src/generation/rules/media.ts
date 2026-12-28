import type { ModelAmenity, ModelImage, ModelResidence, PlanRoom, Source } from "../model";
import { slugId } from "../model";
import { columnBelow, headingOf, type Box, type PageLayout, type Segment } from "../pdf/layout";
import { calmly, categoryIn, mentionsAmenity, parseArea, roomLabel, squash } from "../vocabulary";
import { withoutPanoramaWords } from "../panorama";
import type { Recognition } from "../vision/subjects";
import { residenceKey, pageTables, unitKey } from "./residences";

export type MediaEvidence = {
  assetId: string;
  source: Source;
  caption?: string;
  heading?: string;
  filename?: string;
  isCover?: boolean;
  isPanorama?: boolean;
  /** What the picture itself shows, or null when that is not clear. Left out when nothing looked at it. */
  recognition?: Recognition | null;
  /** Nothing in the material says the property has what the picture shows. */
  isUnfounded?: boolean;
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
  let label = evidence.caption ?? filename;
  let supported = category !== "unknown";

  const { recognition } = evidence;
  // A name given to the picture says what it is. A sentence or a heading on the same page may be about something else.
  const isNamed = matched !== undefined && matched.text !== evidence.heading && matched.text.split(" ").length <= 6;
  const drawnAsPlan = recognition?.category === "floor_plan" && recognition.certain && category !== "master_plan";
  if (recognition !== undefined && !evidence.isPanorama && (!isNamed || drawnAsPlan)) {
    const agrees = recognition?.category === category;
    if (recognition && !(agrees && !recognition.certain)) {
      const heading = evidence.heading && evidence.heading.split(" ").length <= 5 ? evidence.heading : undefined;
      const titled = [evidence.caption, heading].find((text) => text && text.split(" ").length <= 6 && categoryIn(text)?.category === recognition.category);
      label = titled ?? recognition.name ?? (evidence.caption && evidence.caption.split(" ").length <= 6 ? evidence.caption : undefined);
      category = recognition.category;
      room = recognition.roomKind && { kind: recognition.roomKind, name: recognition.name ?? "Interior" };
      supported = agrees || recognition.certain;
    } else if (!recognition) {
      supported = false;
      category = matched ? category : "unknown";
    }
  }

  // The customer is asked about it, and until then buyers are not promised it.
  if (evidence.isUnfounded && !isNamed) {
    category = "unknown";
    room = undefined;
  }

  // A drawing cannot be stood inside.
  if (evidence.isPanorama && ["floor_plan", "master_plan", "logo"].includes(category)) {
    category = "unknown";
  }

  const isCover = category === "unknown" && evidence.isCover && !recognition?.decorative;
  if (isCover) {
    category = "exterior";
    // Text near a cover image is a title or a legal line, not a caption.
    label = "Cover image";
  }
  const onlyHome = residences.length === 1 && category === "interior" ? [residences[0]!.id] : [];

  return {
    assetId: evidence.assetId,
    category,
    label: label && calmly(label),
    roomKind: category === "interior" ? room?.kind : undefined,
    roomName: category === "interior" ? room?.name : undefined,
    residenceIds: category === "interior" ? (residenceIds.length > 0 ? residenceIds : onlyHome) : [],
    projection: evidence.isPanorama ? "equirectangular" : undefined,
    decorative: category === "unknown" ? recognition?.decorative : undefined,
    width: evidence.width,
    height: evidence.height,
    source: evidence.source,
    confidence: isCover || category === "unknown" || !supported ? "uncertain" : "supported",
  };
}

function amenityFromImage(image: ModelImage): ModelAmenity | null {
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

/** One amenity for each name, in the order of the material, with the picture that shows it best. */
export function amenitiesFromImages(images: ModelImage[], clarity: (image: ModelImage) => number): ModelAmenity[] {
  // A panorama only adds to an ordinary picture of the same amenity.
  const rank = (image: ModelImage) => (image.projection ? -1 : clarity(image));
  const best = new Map<string, { amenity: ModelAmenity; rank: number }>();
  for (const image of images) {
    const amenity = amenityFromImage(image);
    const known = amenity && best.get(amenity.id);
    if (amenity && (!known || rank(image) > known.rank)) {
      best.set(amenity.id, { amenity, rank: rank(image) });
    }
  }
  return [...best.values()].map(({ amenity }) => amenity);
}

const BULLET = /^[•·\-–—*▪]\s*/;

/** What an amenity is, without what is said about it: "Lounge with sea views" is a lounge. */
function amenityName(text: string): string {
  const name = text.split(/,|\s(?:with|featuring|including|designed|inspired|open|overlooking|offering|for|at)\s/i)[0]!;
  return squash(name.replace(/^(?:an?|the)\s/i, ""));
}

/** Short lines directly beneath an amenities heading. */
export function readAmenityList(page: PageLayout, source: Source): ModelAmenity[] {
  const heading = page.segments.find((segment) =>
    /^(?:the |residents'? )?(?:amenities|facilities|shared spaces)$/i.test(segment.text),
  );
  if (!heading) {
    return [];
  }
  const column = columnBelow(page.segments, heading);
  const items: string[] = [];
  for (const { text } of column) {
    // In a list with bullets, a line without one carries on the line above.
    if (items.length > 0 && BULLET.test(column[0]!.text) && !BULLET.test(text)) {
      items.push(`${items.pop()} ${text}`);
    } else {
      items.push(text);
    }
  }
  const amenities = items
    .map((item) => squash(item.replace(BULLET, "")))
    .map((item) => ({ item, name: calmly(amenityName(item)) }))
    .filter(({ name }) => name && name.length <= 48 && name.split(" ").length <= 6 && !/[@\d]|enquir/i.test(name));
  if (!amenities.some(({ name }) => mentionsAmenity(name))) {
    return [];
  }
  return amenities.map(({ item, name }) => ({
    id: slugId("amenity", name),
    name,
    summary: item.toLowerCase() === name.toLowerCase() ? undefined : item,
    source,
    confidence: "supported" as const,
  }));
}

export type PlanLabel = { name: string; kind: PlanRoom["kind"]; areaSqm?: number; x: number; y: number };

/** A schedule beside the drawing names the same rooms, in lines set closely under one another. */
function isListed(segment: Segment, segments: Segment[]): boolean {
  const column = segments
    .filter((other) => Math.abs(other.x - segment.x) < 2 && /^\p{L}{2}/u.test(other.text))
    .toSorted((a, b) => a.y - b.y);
  const follows = (index: number) => column[index + 1] !== undefined && column[index + 1]!.y - column[index]!.y < column[index]!.height * 2.6;
  const at = column.indexOf(segment);
  let [first, last] = [at, at];
  while (first > 0 && follows(first - 1)) first -= 1;
  while (last >= 0 && follows(last)) last += 1;
  return at >= 0 && last - first >= 3;
}

/** Room names printed on a drawing, with any measurement written beneath them. Points are page units. */
export function planLabels(page: PageLayout): PlanLabel[] {
  return page.segments.flatMap((segment) => {
    const room = roomLabel(segment.text);
    if (!room || isListed(segment, page.segments)) {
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
