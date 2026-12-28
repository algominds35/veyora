import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ImageReading } from "./ai/schema";
import { assembleShowroom } from "./assemble";
import { applyCorrection } from "./corrections";
import type { ModelImage, ModelResidence, PropertyModel } from "./model";
import { reviewModel } from "./review";
import { addSuggestions } from "./suggestions";

const source = { kind: "customer" } as const;
const home = (building: string, unitNumber: string, level: number): ModelResidence => ({
  id: `residence-${unitNumber}`, unitNumber, name: `Residence ${unitNumber}`, building, level, source, confidence: "supported",
});
const image = (assetId: string, category: ModelImage["category"], label: string): ModelImage => ({
  assetId, category, label, residenceIds: [], source, confidence: "supported",
});
const model: PropertyModel = {
  version: 1, method: "ai", areaUnit: "sqm", facts: {},
  residences: [home("Larch House", "L1", 1), home("Larch House", "L2", 2), home("Cembra House", "C1", 1)],
  amenities: [], plans: [], models: [], marks: [], notices: [], dismissed: [], removed: [],
  images: [image("aerial", "aerial", "Aerial view"), image("larch", "exterior", "Larch House"), image("living", "interior", "Living room")],
};
const reading = (imageId: string, extra: Partial<ImageReading>): ImageReading => ({
  imageId, category: "unknown", roomKind: null, description: "", certain: true, planRooms: [], outlines: [], features: [], ...extra,
});
const edges = [
  { top: { x: 0.2, y: 0.2 }, ground: { x: 0.2, y: 0.8 } },
  { top: { x: 0.6, y: 0.3 }, ground: { x: 0.6, y: 0.7 } },
];
const readings = [
  reading("aerial", { outlines: [{ building: "larch house", edges }, { building: null, edges }] }),
  reading("larch", { outlines: [{ building: "Larch House", edges }] }),
  reading("living", { features: [{ name: "Fireplace", detail: "Set into the wall.", x: 0.5, y: 0.5 }, { name: "Lamp", detail: null, x: 1.4, y: 0 }] }),
];
const identity = { organizationId: "o", developmentId: "d", slug: "s", fallbackName: "Test" };
const confidences = (value: PropertyModel) =>
  assembleShowroom(value, identity).scenes.flatMap((scene) => scene.hotspots.map((hotspot) => hotspot.confidence));

describe("places suggested by image analysis", () => {
  const suggested = addSuggestions(model, readings);

  it("outlines buildings, divides fronts into floors and points out details", () => {
    assert.deepEqual(
      suggested.marks.map((mark) => `${mark.assetId}/${mark.targetId}`),
      ["aerial/building-larch-house", "larch/building-larch-house-floor-2", "larch/building-larch-house-floor-1", "living/feature-fireplace"],
    );
  });

  it("keeps them from buyers until the customer approves", () => {
    assert.ok(confidences(suggested).length > 0);
    assert.ok(confidences(suggested).every((confidence) => confidence === "suggested"));
    assert.equal(reviewModel(suggested).filter((item) => item.id.startsWith("marks-suggested")).length, 3);
    const approved = applyCorrection(suggested, { type: "confirm_marks", assetId: "larch" });
    assert.equal(confidences(approved).filter((confidence) => confidence === "verified").length, 2);
  });

  it("leaves alone what the customer approved or removed", () => {
    const removed = applyCorrection(suggested, { type: "remove_mark", assetId: "living", kind: "feature", targetId: "feature-fireplace" });
    const settled = applyCorrection(removed, { type: "confirm_marks", assetId: "larch" });
    const again = addSuggestions(settled, readings);
    assert.ok(!again.marks.some((mark) => mark.kind === "feature"));
    assert.ok(again.marks.filter((mark) => mark.assetId === "larch").every((mark) => !mark.suggested));
  });
});
