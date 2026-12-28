import type { MarkKind, ModelImage, ModelResidence, PropertyModel } from "./model";
import { slugId } from "./model";

export type StructureFloor = { id: string; buildingId: string; level: number; label: string; residenceIds: string[] };
export type StructureBuilding = { id: string; name: string; floors: StructureFloor[]; residenceIds: string[] };

/** Every floor a home is offered on. */
export const floorsOfHome = ({ level, levels }: ModelResidence): number[] => levels ?? (level === undefined ? [] : [level]);

function floorLabel(level: number): string {
  return level === 0 ? "Ground floor" : `Floor ${level}`;
}

/**
 * Buildings and floors as they follow from the residences. The same ids are used by the showroom,
 * the marks a customer draws and the parts of a 3D model, so all of them stay in step.
 */
export function buildingsOf(model: PropertyModel, developmentName: string): StructureBuilding[] {
  const groups = new Map<string, ModelResidence[]>();
  for (const residence of model.residences) {
    const name = residence.building ?? "";
    groups.set(name, [...(groups.get(name) ?? []), residence]);
  }
  const single = groups.size < 2;
  return [...groups].map(([name, residences]) => {
    const id = single || !name ? "building-main" : slugId("building", name);
    const levels = [...new Set(residences.flatMap(floorsOfHome))];
    return {
      id,
      name: name || developmentName,
      residenceIds: residences.map((residence) => residence.id),
      floors: levels
        .sort((a, b) => a - b)
        .map((level) => ({
          id: single ? `floor-${level}` : `${id}-floor-${level}`,
          buildingId: id,
          level,
          label: floorLabel(level),
          residenceIds: residences.filter((residence) => floorsOfHome(residence).includes(level)).map((residence) => residence.id),
        })),
    };
  });
}

const HERO_ORDER: Array<ModelImage["category"]> = ["exterior", "aerial", "surroundings", "amenity", "interior"];
const isWide = ({ width, height }: ModelImage) => !width || !height || width >= height * 1.2;
/** The best picture to fill a screen with: one we are sure about, wide enough, and then the sharpest. */
const largest = (images: ModelImage[]) =>
  images.toSorted(
    (a, b) =>
      Number(a.confidence === "uncertain") - Number(b.confidence === "uncertain") ||
      Number(isWide(b)) - Number(isWide(a)) ||
      (b.width ?? 0) - (a.width ?? 0),
  )[0];
const ofCategory = (images: ModelImage[], category: ModelImage["category"]) =>
  images.filter((image) => image.category === category);

function marksOn(model: PropertyModel, image: ModelImage, kinds: MarkKind[]) {
  return model.marks.filter((mark) => !mark.suggested && mark.assetId === image.assetId && kinds.includes(mark.kind));
}

/** The picture a showroom opens with: the customer's choice, then the one that shows most of the site. */
export function openingImage(model: PropertyModel, buildings: StructureBuilding[]): ModelImage | undefined {
  const visible = model.images.filter((image) => !image.hidden);
  const chosen = visible.find((image) => image.assetId === model.coverAssetId);
  const pictures = visible.filter((image) => !image.projection);
  const aerials = ofCategory(pictures, "aerial");
  const first = (images: ModelImage[]) => HERO_ORDER.map((category) => largest(ofCategory(images, category))).find(Boolean);
  return (
    chosen ??
    aerials.find((image) => marksOn(model, image, ["building", "amenity"]).length > 0) ??
    (buildings.length > 1 ? largest(aerials) : undefined) ??
    ofCategory(pictures, "exterior").find((image) => marksOn(model, image, ["floor"]).length > 0) ??
    first(pictures) ??
    first(visible)
  );
}

/** The picture buyers choose a floor on: the one it is marked on, or one that shows this building. */
export function buildingImage(
  model: PropertyModel,
  building: StructureBuilding,
  buildings: StructureBuilding[],
): ModelImage | undefined {
  const pictures = model.images.filter((image) => !image.hidden && !image.projection);
  const targets = new Set([...building.floors.map((floor) => floor.id), ...building.residenceIds]);
  const marked = pictures
    .map((image) => ({
      image,
      count: marksOn(model, image, ["floor", "residence"]).filter((mark) => targets.has(mark.targetId)).length,
    }))
    .toSorted((a, b) => b.count - a.count)[0];
  if (marked && marked.count > 0) {
    return marked.image;
  }
  const outside = ofCategory(pictures, "exterior");
  if (buildings.length > 1) {
    return outside.find((image) => image.label?.toLowerCase().includes(building.name.toLowerCase()));
  }
  const opening = openingImage(model, buildings);
  return opening?.category === "exterior" && !opening.projection ? opening : (largest(outside) ?? opening);
}
