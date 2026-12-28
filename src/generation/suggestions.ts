import type { ImageReading } from "./ai/schema";
import { slugId, type Mark, type PropertyModel } from "./model";
import { centreOf } from "@/engine/geometry";
import type { Point } from "@/engine/schema";
import { splitIntoFloors } from "./split-floors";
import { buildingImage, buildingsOf } from "./structure";

const FEATURES_PER_PICTURE = 4;
const inside = ({ x, y }: Point) => x >= 0 && x <= 1 && y >= 0 && y <= 1;

/** Recorded when the customer removes a mark, so the same kind is not suggested on that picture again. */
export const markGroup = (mark: Pick<Mark, "assetId" | "kind">) => `marks:${mark.assetId}/${mark.kind}`;

function suggestedMarks(model: PropertyModel, reading: ImageReading): Mark[] {
  const image = model.images.find((entry) => entry.assetId === reading.imageId && !entry.hidden && !entry.projection);
  if (!image) {
    return [];
  }
  const { assetId } = image;
  if (image.category === "interior" || image.category === "amenity") {
    const features = reading.features
      .filter((feature) => feature.name.trim() && inside(feature))
      .slice(0, FEATURES_PER_PICTURE)
      .map((feature): Mark => {
        const label = feature.name.trim().slice(0, 60);
        return {
          assetId,
          kind: "feature",
          targetId: slugId("feature", label),
          label,
          detail: feature.detail?.trim().slice(0, 240) || undefined,
          position: { x: feature.x, y: feature.y },
          suggested: true,
        };
      });
    return [...new Map(features.map((mark) => [mark.targetId, mark])).values()];
  }
  if (!["exterior", "aerial", "master_plan"].includes(image.category)) {
    return [];
  }

  const buildings = buildingsOf(model, model.facts.name?.value ?? "");
  const seen = new Set<string>();
  return reading.outlines.flatMap((outline): Mark[] => {
    const name = outline.building?.trim().toLowerCase();
    const building = buildings.length === 1 ? buildings[0] : buildings.find((entry) => entry.name.toLowerCase() === name);
    const points = [...outline.edges.map((edge) => edge.top), ...outline.edges.toReversed().map((edge) => edge.ground)];
    if (!building || seen.has(building.id) || outline.edges.length < 2 || !points.every(inside)) {
      return [];
    }
    seen.add(building.id);
    const mark = (kind: "building" | "floor", targetId: string, polygon: Point[]): Mark => ({
      assetId,
      kind,
      targetId,
      position: centreOf(polygon),
      polygon,
      suggested: true,
    });
    if (image.category === "exterior" && buildingImage(model, building, buildings) === image) {
      const levels = building.floors.toReversed();
      return splitIntoFloors(points, levels.length).map((shape, index) => mark("floor", levels[index]!.id, shape));
    }
    return buildings.length > 1 ? [mark("building", building.id, points)] : [];
  });
}

/**
 * Adds what image analysis pointed out. Suggestions stay hidden from buyers until the customer
 * confirms them, and never touch a picture where the customer has already settled that kind.
 */
export function addSuggestions(model: PropertyModel, readings: ImageReading[]): PropertyModel {
  const settled = new Set([...model.marks.filter((mark) => !mark.suggested).map(markGroup), ...model.removed]);
  const fresh = readings
    .flatMap((reading) => suggestedMarks(model, reading))
    .filter((mark) => !settled.has(markGroup(mark)));
  const replaced = new Set(fresh.map(markGroup));
  return { ...model, marks: [...model.marks.filter((mark) => !replaced.has(markGroup(mark))), ...fresh] };
}
