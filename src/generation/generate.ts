import sharp from "sharp";
import type { AssetRecord } from "@/domain/project";
import type { GenerationStage } from "@/domain/generation";
import type { ShowroomConfig } from "@/engine/schema";
import { AiUnavailableError, type PropertyAnalyst } from "./ai/openai";
import { mergeDocumentReading, mergeImageReadings, mergePlanReadings } from "./ai/merge";
import type { ImageReading } from "./ai/schema";
import { assembleShowroom, type AssembleIdentity } from "./assemble";
import { readInventory } from "./inventory";
import { readModelFile } from "./model-file";
import type {
  ModelAmenity,
  ModelFile,
  ModelImage,
  ModelPlan,
  ModelResidence,
  PropertyFacts,
  PropertyModel,
  Source,
} from "./model";
import { headingOf, captionFor, pageText, type PageLayout } from "./pdf/layout";
import { readPanorama } from "./panorama";
import { drawPlan } from "./pdf/draw-plan";
import { outlineRooms } from "./pdf/room-regions";
import { openPdf, type PdfReader } from "./pdf/read-pdf";
import { isBorneOut } from "./rules/claims";
import { readFacts } from "./rules/facts";
import {
  amenityFromImage,
  bestEvidence,
  describeImage,
  looksLikePlanPage,
  mergeInventory,
  readableFilename,
  readAmenityList,
  residencesIn,
  type MediaEvidence,
} from "./rules/media";
import { mergeHomeSheets, readHomeSheets, readRoomList, type HomeSheet, type ListedRoom } from "./rules/home-sheets";
import { roomsInPicture } from "./rules/picture-plan";
import { readResidences, residenceKey } from "./rules/residences";
import { addSuggestions } from "./suggestions";
import type { PictureRecognizer } from "./vision/recognizer";
import type { TextReader, WrittenText } from "./vision/text-reader";
import { planLevelLabel, type AreaUnit } from "./vocabulary";

export const LIMITS = {
  pagesPerDocument: 150,
  imagesPerProject: 200,
  aiPagesPerDocument: 24,
  aiImages: 40,
};

export type DerivedAsset = {
  bytes: Buffer;
  mimeType: string;
  filename: string;
  kind: string;
  sourceAssetId: string;
  sourcePage: number;
};

export type GenerationDependencies = {
  identity: AssembleIdentity;
  /** The customer's original uploads, oldest first. */
  assets: AssetRecord[];
  previous: PropertyModel | null;
  analyst: PropertyAnalyst | null;
  /** Tells what a picture shows. Without it, captions and file names are all there is. */
  recognizer?: PictureRecognizer | null;
  /** Reads the names written inside pictures of plans. */
  textReader?: TextReader | null;
  readAsset(asset: AssetRecord): Promise<Uint8Array | null>;
  saveDerived(asset: DerivedAsset): Promise<AssetRecord>;
  report(stage: GenerationStage, detail: string): Promise<void>;
};

export type GenerationResult = { model: PropertyModel; config: ShowroomConfig };

/** A problem the customer can fix; its message is shown to them. */
export class GenerationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerationInputError";
  }
}

type Document = { asset: AssetRecord; reader: PdfReader; pages: PageLayout[]; sheets: HomeSheet[] };

function documentSource(asset: AssetRecord, page: number): Source {
  return { kind: "document", assetId: asset.id, filename: asset.originalFilename, page };
}

function fileSource(asset: AssetRecord): Source {
  return { kind: "file", assetId: asset.id, filename: asset.originalFilename };
}

function isRaster(asset: AssetRecord): boolean {
  return asset.mimeType.startsWith("image/");
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    if (!seen.has(key(item))) {
      seen.set(key(item), item);
    }
  }
  return [...seen.values()];
}

/** Two pages can hold the very same drawing, for homes on different floors. It is stored once and belongs to all of them. */
export function joinSharedPlans(plans: ModelPlan[]): ModelPlan[] {
  return uniqueBy(plans, (plan) => plan.assetId).map((plan) => ({
    ...plan,
    residenceIds: [...new Set(plans.filter(({ assetId }) => assetId === plan.assetId).flatMap(({ residenceIds }) => residenceIds))],
  }));
}

async function dimensions(bytes: Uint8Array): Promise<{ width?: number; height?: number }> {
  try {
    const { autoOrient } = await sharp(bytes).metadata();
    return { width: autoOrient.width, height: autoOrient.height };
  } catch {
    return {};
  }
}

/** Keeps everything the customer approved, whatever the new reading says. */
export function carryConfirmed(
  previous: PropertyModel | null,
  next: PropertyModel,
  uploadedAt: (assetId: string) => string | undefined = () => undefined,
): PropertyModel {
  if (!previous) {
    return next;
  }
  const removed = new Set(previous.removed);
  const facts: Record<string, unknown> = {};
  for (const [key, fact] of Object.entries({ ...next.facts, ...confirmedFacts(previous.facts) })) {
    if (!removed.has(`fact:${key}`)) {
      facts[key] = fact;
    }
  }

  const approved = new Map(
    previous.residences
      .filter((residence) => residence.confidence === "confirmed")
      .map((residence) => [residenceKey(residence), residence]),
  );
  const residences = next.residences.flatMap((residence) => {
    const key = residenceKey(residence);
    // The customer may have moved it to another building, which its id does not follow.
    const [approvedKey, mine] =
      [...approved].find(([other, entry]) => other === key || entry.id === residence.id) ?? [];
    if (approvedKey) {
      approved.delete(approvedKey);
    }
    if (removed.has(`residence:${key}`)) {
      return [];
    }
    if (!mine) {
      return [residence];
    }
    const listed = residence.source.kind === "file" ? uploadedAt(residence.source.assetId) : undefined;
    // An inventory file uploaded after the edit carries the newer price and status.
    return listed && mine.confirmedAt && listed > mine.confirmedAt
      ? [{ ...mine, ...residence, id: mine.id, name: mine.name }]
      : [mine];
  });
  residences.push(...approved.values());

  const known = new Set(residences.map((residence) => residence.id));
  const tied = <T extends { residenceIds: string[] }>(item: T): T => ({
    ...item,
    residenceIds: item.residenceIds.filter((id) => known.has(id)),
  });
  // The customer may have moved a picture between images and plans. Media whose
  // file has since been removed is not in the new reading and is dropped.
  const available = new Set([...next.images, ...next.plans].map((item) => item.assetId));
  const keep = <T extends { assetId: string; confidence: string }>(items: T[]) =>
    items.filter((item) => item.confidence === "confirmed" && available.has(item.assetId));
  const images = keep(previous.images);
  const plans = keep(previous.plans);
  const settled = new Set([...images, ...plans].map((item) => item.assetId));

  const amenities = uniqueBy(
    [...previous.amenities.filter((item) => item.confidence === "confirmed"), ...next.amenities],
    (item) => item.id,
  ).filter((item) => !removed.has(`amenity:${item.id}`));

  return {
    ...next,
    facts: facts as PropertyFacts,
    residences,
    amenities: amenities.map((item) =>
      item.imageAssetId && !available.has(item.imageAssetId) ? { ...item, imageAssetId: undefined } : item,
    ),
    images: [...images, ...next.images.filter((item) => !settled.has(item.assetId))].map(tied),
    plans: [...plans, ...next.plans.filter((item) => !settled.has(item.assetId))].map(tied),
    templateId: previous.templateId,
    coverAssetId:
      previous.coverAssetId && available.has(previous.coverAssetId) ? previous.coverAssetId : undefined,
    marks: previous.marks.filter((mark) => available.has(mark.assetId)),
    dismissed: previous.dismissed,
    removed: previous.removed,
  };
}

function confirmedFacts(facts: PropertyFacts): PropertyFacts {
  return Object.fromEntries(
    Object.entries(facts).filter(([, fact]) => fact?.confidence === "confirmed"),
  ) as PropertyFacts;
}

export async function generateShowroom(deps: GenerationDependencies): Promise<GenerationResult> {
  const { assets, report } = deps;
  const notices: PropertyModel["notices"] = [];
  const documents: Document[] = [];

  if (!assets.some((asset) => asset.mimeType === "application/pdf" || isRaster(asset))) {
    throw new GenerationInputError("Upload a brochure or at least one property image first.");
  }

  try {
    for (const asset of assets.filter((item) => item.mimeType === "application/pdf")) {
      await report("reading", asset.originalFilename);
      const bytes = await deps.readAsset(asset);
      let reader: PdfReader;
      try {
        if (!bytes) {
          throw new Error("missing");
        }
        reader = await openPdf(bytes);
      } catch {
        notices.push({
          id: `unreadable-${asset.id}`,
          title: `“${asset.originalFilename}” could not be read`,
          detail: "The file may be damaged or password protected. Upload an unlocked copy to include it.",
        });
        continue;
      }
      const document: Document = { asset, reader, pages: [], sheets: [] };
      documents.push(document);
      const count = Math.min(reader.pageCount, LIMITS.pagesPerDocument);
      for (let page = 1; page <= count; page += 1) {
        await report("reading", `${asset.originalFilename}, page ${page} of ${count}`);
        document.pages.push(await reader.readPage(page));
      }
      if (reader.pageCount > count) {
        notices.push({
          id: `long-${asset.id}`,
          title: `Only the first ${count} pages were read`,
          detail: `“${asset.originalFilename}” has ${reader.pageCount} pages.`,
        });
      }
      if (!deps.analyst && document.pages.every((page) => page.segments.length === 0)) {
        notices.push({
          id: `scanned-${asset.id}`,
          title: `“${asset.originalFilename}” has no readable text`,
          detail: "It looks like a scan. Its pictures were used, but details need to be added by hand.",
        });
      }
    }

    let facts: PropertyFacts = {};
    let residences: ModelResidence[] = [];
    let amenities: ModelAmenity[] = [];
    let areaUnit: AreaUnit | null = null;
    for (const document of documents) {
      const { asset, pages } = document;
      const sourceFor = (page: number) => documentSource(asset, page);
      const reading = readResidences(pages, sourceFor);
      document.sheets = readHomeSheets(pages, sourceFor);
      areaUnit ??= reading.areaUnit ?? document.sheets.find((sheet) => sheet.areaUnit)?.areaUnit ?? null;
      residences = uniqueBy([...residences, ...reading.residences], residenceKey);
      amenities.push(...pages.flatMap((page) => readAmenityList(page, sourceFor(page.number))));
    }

    for (const asset of assets.filter((item) => item.kind === "inventory")) {
      await report("reading", asset.originalFilename);
      const bytes = await deps.readAsset(asset);
      const reading = bytes
        ? await readInventory(bytes, asset.mimeType, fileSource(asset)).catch(() => null)
        : null;
      if (!reading || reading.residences.length === 0) {
        notices.push({
          id: `inventory-${asset.id}`,
          title: `No residences were found in “${asset.originalFilename}”`,
          detail: "The first row needs column names such as Unit, Floor, Bedrooms, Price and Status.",
        });
        continue;
      }
      areaUnit = reading.areaUnit ?? areaUnit;
      const merged = mergeInventory(residences, reading.residences);
      residences = merged.residences;
      if (merged.conflicts.length > 0) {
        notices.push({
          id: `inventory-conflict-${asset.id}`,
          title: "Your inventory and brochure show different prices",
          detail: `The inventory price was used for ${merged.conflicts.join(", ")}.`,
        });
      }
    }

    // Lists come first, because a plan page is about homes that a list may already name.
    const described = mergeHomeSheets(residences, documents.flatMap((document) => document.sheets));
    residences = described.residences;
    const observed = {
      residences: residences.length,
      buildings: new Set(residences.flatMap((residence) => residence.building ?? [])).size,
    };
    for (const { asset, pages } of documents) {
      facts = { ...readFacts(pages, (page) => documentSource(asset, page), asset.originalFilename, observed), ...facts };
    }

    let method: PropertyModel["method"] = "rules";
    let analyst = deps.analyst;
    const withAnalyst = async <T>(work: (active: PropertyAnalyst) => Promise<T>): Promise<T | null> => {
      if (!analyst) {
        return null;
      }
      try {
        const result = await work(analyst);
        method = "ai";
        return result;
      } catch (error) {
        if (!(error instanceof AiUnavailableError)) {
          throw error;
        }
        // The customer cannot act on the reason, but whoever runs the server can.
        console.error("AI analysis is not available", error.message);
        analyst = null;
        notices.push({
          id: "ai-unavailable",
          title: "Image analysis was not completed",
          detail: "The showroom uses the text, captions and file names in your material. You can generate again later.",
        });
        return null;
      }
    };

    for (const { asset, reader, pages } of documents) {
      await withAnalyst(async (active) => {
        await report("analysis", asset.originalFilename);
        const selected = pages.slice(0, LIMITS.aiPagesPerDocument);
        const reading = await active.readDocument({
          filename: asset.originalFilename,
          pages: await Promise.all(
            selected.map(async (page) => ({
              number: page.number,
              text: pageText(page),
              image: await sharp(await reader.renderPage(page.number, 1200)).jpeg({ quality: 72 }).toBuffer(),
            })),
          ),
        });
        const texts = new Map(selected.map((page) => [page.number, pageText(page)]));
        ({ facts, residences, amenities } = mergeDocumentReading(
          { facts, residences, amenities },
          reading,
          (page) => texts.get(page) ?? null,
          (page) => documentSource(asset, page),
        ));
      });
    }

    const evidence: MediaEvidence[] = [];
    let plans: ModelPlan[] = [];
    const pictures = new Map<string, Uint8Array>();
    let imageCount = 0;

    // Reading runs beside the drawing of the next pages, and its results are collected afterwards.
    const writing = new Map<string, { text: Promise<WrittenText[]>; listed: ListedRoom[] }>();
    const readWriting = (assetId: string, picture: Uint8Array, listed: ListedRoom[]) => {
      if (deps.textReader) {
        writing.set(assetId, { text: deps.textReader.read(picture).catch(() => []), listed });
      }
    };

    const lookAt = async (bytes: Uint8Array) =>
      deps.recognizer ? await deps.recognizer.recognize(bytes).catch(() => null) : undefined;

    for (const { asset, reader, pages, sheets } of documents) {
      const savePlan = async (page: PageLayout, area: { x: number; width: number } | undefined, about: Pick<ModelPlan, "label" | "levelLabel" | "residenceIds">) => {
        const drawing = await drawPlan(reader, page, area);
        if (!drawing) {
          return false;
        }
        const saved = await deps.saveDerived({
          bytes: drawing.bytes,
          mimeType: "image/png",
          filename: `plan-page-${page.number}.png`,
          kind: "floor_plan",
          sourceAssetId: asset.id,
          sourcePage: page.number,
        });
        plans.push({
          ...about,
          assetId: saved.id,
          rooms: drawing.rooms,
          width: drawing.width,
          height: drawing.height,
          source: documentSource(asset, page.number),
          confidence: "supported",
        });
        if (drawing.rooms.length < 2) {
          readWriting(saved.id, drawing.bytes, readRoomList(page.segments));
          pictures.set(saved.id, drawing.bytes);
        }
        return true;
      };

      for (const page of pages) {
        await report("media", `${asset.originalFilename}, page ${page.number} of ${pages.length}`);
        const source = documentSource(asset, page.number);
        const heading = headingOf(page)?.text;
        const onPage = sheets.filter((sheet) => sheet.page === page.number);

        for (const sheet of onPage) {
          const residenceIds = described.homesOn.get(sheet) ?? [];
          const [home] = sheet.homes;
          await savePlan(page, sheet, {
            label: (residenceIds.length > 1 ? home?.typeLabel : undefined) ?? home?.name ?? heading,
            levelLabel: sheet.storey ? `Level ${sheet.storey}` : undefined,
            residenceIds,
          });
        }
        if (onPage.length === 0 && looksLikePlanPage(page, asset.originalFilename)) {
          const label = heading ?? readableFilename(asset.originalFilename);
          const residenceIds = residencesIn(label, residences);
          if (await savePlan(page, undefined, { label, levelLabel: planLevelLabel(label) ?? undefined, residenceIds })) {
            continue;
          }
        }

        for (const image of page.images) {
          if (imageCount >= LIMITS.imagesPerProject) {
            break;
          }
          const bytes = await reader.extractImage(page.number, image);
          if (!bytes) {
            continue;
          }
          const recognition = await lookAt(bytes);
          // The drawing on this page has been taken already, with its names and at full sharpness.
          if (onPage.length > 0 && (!recognition || ["floor_plan", "master_plan", "unknown"].includes(recognition.category))) {
            continue;
          }
          imageCount += 1;
          const saved = await deps.saveDerived({
            bytes,
            mimeType: "image/jpeg",
            filename: `page-${page.number}-${imageCount}.jpg`,
            kind: "image",
            sourceAssetId: asset.id,
            sourcePage: page.number,
          });
          pictures.set(saved.id, bytes);
          evidence.push({
            assetId: saved.id,
            source,
            caption: captionFor(page, image.box) ?? undefined,
            heading: page.number === 1 ? undefined : heading,
            isCover: page.number === 1,
            recognition,
            isUnfounded: !isBorneOut(recognition, page, pages),
            ...(await dimensions(bytes)),
          });
        }
      }
    }

    for (const asset of assets.filter(isRaster)) {
      await report("media", asset.originalFilename);
      const bytes = await deps.readAsset(asset);
      if (!bytes) {
        continue;
      }
      const reading = await readPanorama(bytes, asset.kind === "panorama");
      if (reading === "claimed") {
        notices.push({
          id: `panorama-${asset.id}`,
          title: `“${asset.originalFilename}” is shown as an ordinary picture`,
          detail: "A 360° view needs a full equirectangular image, which is exactly twice as wide as it is tall.",
        });
      }
      pictures.set(asset.id, bytes);
      evidence.push({
        assetId: asset.id,
        source: fileSource(asset),
        filename: asset.originalFilename,
        isPanorama: reading === "panorama",
        recognition: reading === "panorama" ? undefined : await lookAt(bytes),
        ...(await dimensions(bytes)),
      });
    }

    const models: ModelFile[] = [];
    for (const asset of assets.filter((item) => item.kind === "model_3d")) {
      await report("media", asset.originalFilename);
      const bytes = await deps.readAsset(asset);
      const reading = bytes ? readModelFile(bytes) : { problem: "The stored file could not be read." };
      if ("problem" in reading) {
        notices.push({
          id: `model-${asset.id}`,
          title: `“${asset.originalFilename}” cannot be shown in 3D`,
          detail: reading.problem,
        });
        continue;
      }
      models.push({
        assetId: asset.id,
        label: readableFilename(asset.originalFilename),
        mimeType: asset.mimeType,
        nodes: reading.nodes,
        source: fileSource(asset),
      });
    }

    await report("analysis", "Captions, file names and page headings");
    let images: ModelImage[] = bestEvidence(evidence).map((item) => describeImage(item, residences));

    // Raster floor plans carry no text positions, so rooms come from vision or not at all.
    const toPlan = (image: ModelImage): ModelPlan => {
      const label = image.label ?? "Floor plan";
      return {
        assetId: image.assetId,
        label,
        levelLabel: planLevelLabel(label) ?? undefined,
        residenceIds: residencesIn(label, residences),
        rooms: [],
        width: image.width,
        height: image.height,
        source: image.source,
        confidence: image.confidence,
      };
    };
    const readings = await withAnalyst(async (active) => {
      // Pictures nobody described come first, then the ones buyers choose a building or floor on.
      const priority = (image: ModelImage) =>
        image.confidence === "uncertain" || image.category === "floor_plan"
          ? 0
          : ["exterior", "aerial", "master_plan", "amenity", "interior"].indexOf(image.category) + 1;
      const wanted = images
        .filter((image) => !image.projection && image.category !== "logo" && image.category !== "surroundings")
        .toSorted((a, b) => priority(a) - priority(b))
        .slice(0, LIMITS.aiImages);
      const buildings = [...new Set(residences.flatMap((residence) => residence.building ?? []))];
      const named = buildings.length > 0 ? `Buildings: ${buildings.join(", ")}` : "";
      const results: ImageReading[] = [];
      if (wanted.length > 0) {
        await report("analysis", `${wanted.length} ${wanted.length === 1 ? "image" : "images"}`);
        results.push(
          ...(await active.readImages(
            await Promise.all(
              wanted.map(async (image) => ({
                id: image.assetId,
                context: [image.label, named].filter(Boolean).join(". "),
                jpeg: await sharp(pictures.get(image.assetId)!)
                  .rotate()
                  .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
                  .jpeg({ quality: 76 })
                  .toBuffer(),
              })),
            ),
          )),
        );
      }
      return results;
    });
    // What a page says about a picture outranks both, and the stronger model outranks the one on this server.
    const named = new Set(evidence.filter((item) => describeImage({ ...item, recognition: undefined }, residences).confidence === "supported").map((item) => item.assetId));
    images = mergeImageReadings(images, readings ?? [], (image) => image.confidence === "uncertain" || !named.has(image.assetId));
    // Seeing a picture more clearly does not make the property have what it shows.
    const unfounded = new Set(evidence.filter((item) => item.isUnfounded).map((item) => item.assetId));
    images = images.map((image) =>
      image.category === "amenity" && unfounded.has(image.assetId) && !named.has(image.assetId)
        ? { ...image, category: "unknown", confidence: "uncertain" }
        : image,
    );
    plans.push(...images.filter((image) => image.category === "floor_plan").map(toPlan));
    plans = joinSharedPlans(plans);
    for (const plan of plans) {
      const picture = pictures.get(plan.assetId);
      if (picture && plan.rooms.length === 0 && !writing.has(plan.assetId)) {
        const homes = residences.filter((residence) => plan.residenceIds.includes(residence.id));
        readWriting(plan.assetId, picture, (homes[0]?.rooms ?? []).map((room) => ({ ...room, written: [room.name] })));
      }
    }
    if (writing.size > 0) {
      await report("analysis", `Room names on ${writing.size} ${writing.size === 1 ? "plan" : "plans"}`);
      plans = await Promise.all(
        plans.map(async (plan) => {
          const entry = writing.get(plan.assetId);
          const rooms = entry ? roomsInPicture(await entry.text, { width: plan.width ?? 1, height: plan.height ?? 1 }, entry.listed) : [];
          return rooms.length > plan.rooms.length ? { ...plan, rooms } : plan;
        }),
      );
    }
    plans = mergePlanReadings(plans, readings ?? []);
    images = images.filter((image) => image.category !== "floor_plan");
    plans = await Promise.all(
      plans.map(async (plan) => {
        const drawing = pictures.get(plan.assetId);
        const outlines = drawing ? await outlineRooms(drawing, plan.rooms) : [];
        return { ...plan, rooms: plan.rooms.map((room, index) => ({ ...room, polygon: room.polygon ?? outlines[index] })) };
      }),
    );

    // Ordinary pictures come first, so a panorama of the same amenity adds to it.
    const pictured = uniqueBy(
      images
        .toSorted((a, b) => Number(Boolean(a.projection)) - Number(Boolean(b.projection)))
        .map(amenityFromImage)
        .filter((amenity) => amenity !== null),
      (amenity) => amenity.id,
    );
    const picturedIds = new Set(pictured.map((amenity) => amenity.id));
    amenities = uniqueBy(
      [...pictured, ...amenities.filter((amenity) => !picturedIds.has(amenity.id))],
      (amenity) => amenity.id,
    );

    await report("assembly", "Rooms, floors and scenes");
    const settled = carryConfirmed(deps.previous, {
      version: 1,
      method,
      areaUnit: areaUnit ?? "sqm",
      facts,
      residences: uniqueBy(residences, (residence) => residence.id),
      amenities,
      images,
      plans,
      models,
      marks: [],
      notices: uniqueBy(notices, (notice) => notice.id),
      dismissed: [],
      removed: [],
    }, (assetId) => assets.find((asset) => asset.id === assetId)?.createdAt);
    const model = addSuggestions(settled, readings ?? []);
    return { model, config: assembleShowroom(model, deps.identity) };
  } finally {
    await Promise.all(documents.map((document) => document.reader.close().catch(() => undefined)));
  }
}
