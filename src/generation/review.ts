import type { ModelResidence, PropertyFacts, PropertyModel, Source } from "./model";
import { matchParts } from "./model-file";
import { buildingImage, buildingsOf, openingImage } from "./structure";

export type ReviewTarget =
  | { type: "fact"; field: keyof PropertyFacts }
  | { type: "residences"; ids: string[] }
  | { type: "image"; assetId: string }
  | { type: "images"; ids: string[] }
  | { type: "plan"; assetId: string }
  | { type: "plans"; ids: string[] }
  | { type: "marks"; assetId: string }
  | { type: "none" };

/**
 * required: blocks publishing.
 * confirm: shown to buyers only after, or subject to, the customer's check.
 * suggestion: optional improvement.
 */
export type ReviewItem = {
  id: string;
  level: "required" | "confirm" | "suggestion";
  area: "details" | "residences" | "images" | "plans";
  title: string;
  detail: string;
  source?: Source;
  target: ReviewTarget;
};

function unitList(residences: ModelResidence[]): string {
  const names = residences.map((residence) => residence.name);
  return names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : names.join(", ");
}

const FACT_LABELS: Partial<Record<keyof PropertyFacts, string>> = {
  name: "development name",
  location: "location",
  completion: "completion date",
  residenceCount: "number of residences",
  buildingCount: "number of buildings",
  developer: "developer",
  description: "description",
  disclaimer: "legal note",
  address: "address",
  email: "email address",
  phone: "phone number",
  whatsapp: "WhatsApp number",
};

/** Derived from the model every time, so an item disappears once its cause is fixed. */
export function reviewModel(model: PropertyModel): ReviewItem[] {
  const items: ReviewItem[] = [];
  const { facts, residences, plans } = model;
  const images = model.images.filter((image) => !image.hidden);

  if (!images.some((image) => !["logo", "unknown", "floor_plan"].includes(image.category))) {
    items.push({
      id: "images-none",
      level: "required",
      area: "images",
      title: "Add at least one property image",
      detail: "The showroom needs an exterior or interior image to open with.",
      target: { type: "none" },
    });
  }

  for (const [key, fact] of Object.entries(facts) as Array<[keyof PropertyFacts, NonNullable<PropertyFacts[keyof PropertyFacts]>]>) {
    if (fact.confidence === "uncertain") {
      items.push({
        id: `fact-${key}`,
        level: "confirm",
        area: "details",
        title: `Check the ${FACT_LABELS[key] ?? key}`,
        detail: `We read “${fact.value}”.`,
        source: fact.source,
        target: { type: "fact", field: key },
      });
    }
  }
  const missingFact = (field: keyof PropertyFacts, title: string, detail: string) => {
    if (!facts[field]) {
      items.push({ id: `missing-${field}`, level: "suggestion", area: "details", title, detail, target: { type: "fact", field } });
    }
  };
  missingFact("location", "Add the location", "No location was found in your files.");
  missingFact("description", "Add a short description", "No description was found in your files.");
  if (!facts.email && !facts.phone && !facts.whatsapp) {
    missingFact("email", "Add a contact", "Buyers have no email, phone or WhatsApp to reach you on.");
  }

  if (residences.length === 0) {
    items.push({
      id: "residences-none",
      level: "confirm",
      area: "residences",
      title: "No residences were found",
      detail: "Add a price list or a CSV or Excel inventory to let buyers explore individual homes.",
      target: { type: "none" },
    });
  } else if (facts.residenceCount && facts.residenceCount.value !== residences.length) {
    items.push({
      id: "residences-count",
      level: "confirm",
      area: "residences",
      title: "The number of residences does not match",
      detail: `Your files mention ${facts.residenceCount.value} residences, but details were found for ${residences.length}.`,
      source: facts.residenceCount.source,
      target: { type: "fact", field: "residenceCount" },
    });
  }

  const group = (
    id: string,
    level: ReviewItem["level"],
    title: string,
    detail: (names: string) => string,
    predicate: (residence: ModelResidence) => boolean,
  ) => {
    const affected = residences.filter(predicate);
    if (affected.length > 0) {
      items.push({
        // Tied to the homes affected, so dismissing it does not hide new ones.
        id: `${id}:${affected.map((residence) => residence.id).join(",")}`,
        level,
        area: "residences",
        title,
        detail: detail(unitList(affected)),
        source: affected[0]!.source,
        target: { type: "residences", ids: affected.map((residence) => residence.id) },
      });
    }
  };
  group("residences-uncertain", "confirm", "Check these residences", (names) => `Some values could not be read with certainty: ${names}.`, (residence) => residence.confidence === "uncertain");
  group("residences-currency", "confirm", "Which currency are these prices in?", (names) => `The price is hidden until you choose, for ${names}.`, (residence) => residence.price !== undefined && !residence.currency);
  group("residences-availability", "confirm", "Availability is missing", (names) => `Buyers will not see a status for ${names}.`, (residence) => !residence.availability);
  group("residences-price", "suggestion", "Prices are missing", (names) => `No price was found for ${names}.`, (residence) => residence.price === undefined && !residence.priceOnRequest);
  group("residences-bedrooms", "suggestion", "Bedroom counts are missing", (names) => `Not found for ${names}.`, (residence) => residence.bedrooms === undefined);
  group("residences-bathrooms", "suggestion", "Bathroom counts are missing", (names) => `Not found for ${names}.`, (residence) => residence.bathrooms === undefined);
  group("residences-area", "suggestion", "Interior areas are missing", (names) => `Not found for ${names}.`, (residence) => residence.interiorSqm === undefined);
  const planned = new Set(plans.flatMap((plan) => plan.residenceIds));
  if (plans.length > 0) {
    group("residences-plan", "suggestion", "Floor plans are missing", (names) => `No plan was found for ${names}.`, (residence) => !planned.has(residence.id));
  }

  /** Many questions of one kind become a single one, so that a long brochure still takes a minute to check. */
  const ask = <T extends { assetId: string; source: Source }>(
    subjects: T[],
    area: "images" | "plans",
    level: ReviewItem["level"],
    single: (subject: T) => Pick<ReviewItem, "title" | "detail">,
    several: (count: number) => Pick<ReviewItem, "title" | "detail">,
    id: string,
  ) => {
    const kind = area === "images" ? "image" : "plan";
    if (subjects.length > 2) {
      const ids = subjects.map((subject) => subject.assetId);
      items.push({ id: `${id}:${ids.join(",")}`, level, area, ...several(ids.length), target: { type: area, ids } });
      return;
    }
    for (const subject of subjects) {
      const { assetId, source } = subject;
      items.push({ id: `${kind}-${assetId}`, level, area, ...single(subject), source, target: { type: kind, assetId } });
    }
  };
  const nameOf = (item: { label?: string }) => item.label ?? "An image without a caption";
  const untied = images.filter((image) => image.category === "interior" && image.residenceIds.length === 0 && residences.length > 0);

  ask(
    images.filter((image) => image.category === "unknown" && !image.decorative),
    "images",
    "confirm",
    (image) => ({ title: "What does this image show?", detail: `${nameOf(image)} is left out of the showroom until you choose.` }),
    (count) => ({ title: `${count} pictures are not shown`, detail: "We could not tell what they show. Add the ones buyers should see." }),
    "images-unknown",
  );
  ask(
    untied,
    "images",
    "confirm",
    (image) => ({
      title: `Which residences does “${nameOf(image)}” show?`,
      detail: "Until you choose, buyers see it in the gallery and as a representative picture of this kind of room.",
    }),
    (count) => ({
      title: "Room pictures are shown as representative",
      detail: `Your files do not say which homes ${count} interior pictures show. Buyers see them in rooms of the same kind, marked as representative. Choose the homes to remove the note.`,
    }),
    "images-representative",
  );
  ask(
    images.filter((image) => image.confidence === "uncertain" && image.category !== "unknown" && !untied.includes(image)),
    "images",
    "confirm",
    (image) => ({
      title: `Is this the ${image.category.replace("_", " ")}?`,
      detail: `${nameOf(image)} was sorted by its place in your files or by what it seems to show, not by a caption.`,
    }),
    (count) => ({ title: `Check how ${count} pictures were sorted`, detail: "No caption says what they show, so we went by the pictures themselves." }),
    "images-uncertain",
  );

  const homeless = plans.filter((plan) => plan.residenceIds.length === 0);
  const tied = plans.filter((plan) => plan.residenceIds.length > 0);
  const planName = (plan: { label?: string }) => plan.label ?? "A floor plan";
  ask(
    homeless,
    "plans",
    residences.length > 0 ? "suggestion" : "confirm",
    (plan) => ({ title: `Which residences use “${planName(plan)}”?`, detail: "The plan is not shown to buyers until you choose." }),
    (count) => ({ title: `${count} plans belong to no residence`, detail: "They may show whole floors or shared spaces. Buyers do not see them until you choose." }),
    "plans-untied",
  );
  ask(
    tied.filter((plan) => plan.rooms.some((room) => room.confidence === "uncertain")),
    "plans",
    "confirm",
    (plan) => ({ title: `Check the room markers on “${planName(plan)}”`, detail: "Their positions were suggested by image analysis." }),
    (count) => ({ title: `Check the room markers on ${count} plans`, detail: "Their positions were suggested by image analysis." }),
    "plans-uncertain",
  );
  ask(
    tied.filter((plan) => plan.rooms.length === 0),
    "plans",
    "suggestion",
    (plan) => ({ title: `“${planName(plan)}” has no room markers`, detail: "No readable room names were found on the plan. Buyers use the room list instead." }),
    (count) => ({ title: `${count} plans have no room markers`, detail: "No readable room names were found on them. Buyers use the room list instead." }),
    "plans-unmarked",
  );

  for (const image of images) {
    const count = model.marks.filter((mark) => mark.suggested && mark.assetId === image.assetId).length;
    if (count > 0) {
      items.push({
        id: `marks-suggested-${image.assetId}`,
        level: "confirm",
        area: "images",
        title: `Check what was marked on “${image.label ?? "this picture"}”`,
        detail: `Image analysis suggested ${count} ${count === 1 ? "place" : "places"}. Buyers see ${count === 1 ? "it" : "them"} once you approve.`,
        source: image.source,
        target: { type: "marks", assetId: image.assetId },
      });
    }
  }

  const buildings = buildingsOf(model, facts.name?.value ?? "");
  const parts = model.models.flatMap((file) => matchParts(file.nodes, buildings, model));
  for (const file of model.models) {
    if (matchParts(file.nodes, buildings, model).length === 0) {
      items.push({
        id: `model-parts-${file.assetId}`,
        level: "suggestion",
        area: "images",
        title: `Buyers can look around “${file.label}” but not select anything in it`,
        detail: "Name its parts after your floors, homes or amenities, such as “Floor 3” or “Residence 3B”, and upload it again.",
        source: file.source,
        target: { type: "none" },
      });
    }
  }
  const opening = openingImage(model, buildings);
  if (buildings.length > 1 && opening && !model.marks.some((mark) => mark.kind === "building")) {
    items.push({
      id: "marks-buildings",
      level: "suggestion",
      area: "images",
      title: "Show buyers where each building is",
      detail: "Mark the buildings on your opening picture so buyers can select them there.",
      target: { type: "marks", assetId: opening.assetId },
    });
  }
  for (const building of buildings) {
    const floors = new Set(building.floors.map((floor) => floor.id));
    const image = buildingImage(model, building, buildings);
    const marked =
      model.marks.some((mark) => mark.kind === "floor" && floors.has(mark.targetId)) ||
      parts.some(({ target }) => target.floorId !== undefined && floors.has(target.floorId));
    if (image && image.category === "exterior" && floors.size > 0 && !marked) {
      items.push({
        id: `marks-floors-${building.id}`,
        level: "suggestion",
        area: "images",
        title: buildings.length > 1 ? `Let buyers select floors on ${building.name}` : "Let buyers select floors on the building",
        detail: "Outline the front of the building once and it is divided into floors for you to check. Until then buyers use the floor list.",
        target: { type: "marks", assetId: image.assetId },
      });
    }
  }

  for (const notice of model.notices) {
    items.push({ ...notice, level: "suggestion", area: "details", target: { type: "none" } });
  }

  const dismissed = new Set(model.dismissed);
  const order = { required: 0, confirm: 1, suggestion: 2 };
  return items
    .filter((item) => item.level === "required" || !dismissed.has(item.id))
    .sort((a, b) => order[a.level] - order[b.level]);
}
