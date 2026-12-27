import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assembleShowroom } from "./assemble";
import { applyCorrection, CorrectionError, type Correction } from "./corrections";
import { carryConfirmed } from "./generate";
import { propertyModelSchema, type PropertyModel, type Source } from "./model";
import { reviewModel } from "./review";

const page: Source = { kind: "document", assetId: "pdf", filename: "brochure.pdf", page: 2 };
const identity = { organizationId: "org", developmentId: "dev", slug: "quay", fallbackName: "Quay" };

function model(overrides: Partial<PropertyModel> = {}): PropertyModel {
  return propertyModelSchema.parse({
    version: 1,
    method: "rules",
    facts: { name: { value: "Quay House", source: page, confidence: "supported" } },
    residences: [
      { id: "residence-1a", unitNumber: "1A", name: "Residence 1A", bedrooms: 2, source: page, confidence: "supported" },
      { id: "residence-1b", unitNumber: "1B", name: "Residence 1B", source: page, confidence: "supported" },
    ],
    amenities: [],
    images: [
      { assetId: "front", category: "exterior", residenceIds: [], source: page, confidence: "supported" },
      { assetId: "lounge", category: "interior", roomKind: "living", residenceIds: [], source: page, confidence: "supported" },
      { assetId: "mystery", category: "unknown", residenceIds: [], source: page, confidence: "uncertain" },
    ],
    plans: [],
    notices: [],
    ...overrides,
  });
}

const apply = (start: PropertyModel, ...corrections: Correction[]) =>
  corrections.reduce((current, correction) => applyCorrection(current, correction), start);

describe("review corrections", () => {
  it("settles a review item and shows the value to buyers", () => {
    const start = model();
    assert.ok(reviewModel(start).some((item) => item.id === "image-lounge"));
    const next = apply(start, {
      type: "set_image",
      assetId: "lounge",
      category: "interior",
      roomKind: "living",
      residenceIds: ["residence-1a"],
    });
    assert.ok(!reviewModel(next).some((item) => item.id === "image-lounge"));
    const config = assembleShowroom(next, identity);
    assert.deepEqual(config.rooms.map((room) => [room.residenceId, room.name]), [["residence-1a", "Living room"]]);
  });

  it("clears values with null and never fills in the gap", () => {
    const next = apply(model(), {
      type: "update_residences",
      updates: [{ ids: ["residence-1a"], patch: { bedrooms: null, price: 900000, currency: "EUR" } }],
    });
    const [residence] = assembleShowroom(next, identity).residences;
    assert.equal(residence!.bedrooms, undefined);
    assert.equal(residence!.price, 900000);
  });

  it("refuses unknown residences, duplicate units and bad emails", () => {
    const bad: Correction[] = [
      { type: "set_image", assetId: "lounge", category: "interior", residenceIds: ["other-project"] },
      { type: "add_residence", unitNumber: "1a" },
      { type: "set_fact", field: "email", value: "not-an-email" },
    ];
    for (const correction of bad) {
      assert.throws(() => applyCorrection(model(), correction), CorrectionError);
    }
  });

  it("turns an image into a floor plan or an amenity", () => {
    const plan = apply(model(), { type: "set_image", assetId: "mystery", category: "floor_plan", residenceIds: ["residence-1b"] });
    assert.equal(assembleShowroom(plan, identity).floorPlans[0]!.residenceId, "residence-1b");
    const amenity = apply(model(), { type: "set_image", assetId: "mystery", category: "amenity", label: "Pool", residenceIds: [] });
    assert.deepEqual(assembleShowroom(amenity, identity).amenities.map((item) => [item.name, item.assetId]), [["Pool", "mystery"]]);
  });

  it("keeps hidden images out of the published assets", () => {
    const next = apply(model(), { type: "hide_image", assetId: "lounge", hidden: true });
    assert.ok(!assembleShowroom(next, identity).assets.some((asset) => asset.id === "lounge"));
  });

  it("asks again when a dismissed gap affects new residences", () => {
    const start = model();
    const item = reviewModel(start).find((entry) => entry.id.startsWith("residences-availability"))!;
    const dismissed = apply(start, { type: "dismiss", id: item.id });
    const asks = (value: PropertyModel) =>
      reviewModel(value).some((entry) => entry.id.startsWith("residences-availability"));
    assert.equal(asks(dismissed), false);
    assert.equal(asks(apply(dismissed, { type: "add_residence", unitNumber: "2A" })), true);
  });
});

describe("regeneration after corrections", () => {
  const edited = () =>
    apply(
      model(),
      { type: "set_fact", field: "location", value: "Lisbon" },
      { type: "set_fact", field: "name", value: null },
      { type: "remove_residence", id: "residence-1b" },
      { type: "set_image", assetId: "mystery", category: "floor_plan", residenceIds: ["residence-1a"] },
      { type: "set_template", templateId: "riviera" },
      { type: "set_cover", assetId: "lounge" },
    );

  it("keeps every customer decision", () => {
    const next = carryConfirmed(edited(), model());
    assert.equal(next.facts.location?.value, "Lisbon");
    assert.equal(next.facts.name, undefined);
    assert.deepEqual(next.residences.map((residence) => residence.id), ["residence-1a"]);
    assert.deepEqual(next.plans.map((plan) => plan.assetId), ["mystery"]);
    assert.ok(!next.images.some((image) => image.assetId === "mystery"));
    assert.equal(next.templateId, "riviera");
    assert.equal(next.coverAssetId, "lounge");
  });

  it("drops media whose file was removed", () => {
    const next = carryConfirmed(edited(), model({ images: model().images.slice(0, 1) }));
    assert.deepEqual(next.plans, []);
    assert.equal(next.coverAssetId, undefined);
  });

  it("lets a newer inventory file update an edited residence", () => {
    const sheet: Source = { kind: "file", assetId: "sheet", filename: "prices.csv" };
    const mine = applyCorrection(
      model(),
      { type: "update_residences", updates: [{ ids: ["residence-1a"], patch: { name: "The Garden Home", price: 1 } }] },
      "2026-02-01T00:00:00.000Z",
    );
    const reading = model({
      residences: [
        { id: "residence-1a", unitNumber: "1A", name: "Residence 1A", price: 2, currency: "EUR", source: sheet, confidence: "supported" },
      ],
    });
    const at = (uploaded: string) => carryConfirmed(mine, reading, () => uploaded).residences[0]!;
    assert.equal(at("2026-01-01T00:00:00.000Z").price, 1);
    assert.equal(at("2026-03-01T00:00:00.000Z").price, 2);
    assert.equal(at("2026-03-01T00:00:00.000Z").name, "The Garden Home");
  });
});
