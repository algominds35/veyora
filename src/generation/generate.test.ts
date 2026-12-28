import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import type { AssetRecord } from "@/domain/project";
import { generateShowroom, type DerivedAsset, type GenerationDependencies } from "./generate";
import { reviewModel } from "./review";

const BROCHURES = path.join(process.cwd(), "fixtures/brochures");

export function record(filename: string, mimeType: string, kind: string, bytes: Uint8Array): AssetRecord {
  const checksum = createHash("sha256").update(bytes).digest("hex");
  return {
    id: `asset-${checksum.slice(0, 12)}`,
    organizationId: "org-test",
    developmentId: "dev-test",
    kind,
    originalFilename: filename,
    mimeType,
    byteSize: bytes.byteLength,
    checksumSha256: checksum,
    storagePath: filename,
    alt: filename,
    sourceAssetId: null,
    sourcePage: null,
    removedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

async function run(
  files: Array<{ name: string; mimeType: string; kind: string; bytes: Uint8Array }>,
  overrides: Partial<GenerationDependencies> = {},
) {
  const stored = new Map<string, Uint8Array>();
  const derived: DerivedAsset[] = [];
  const stages: string[] = [];
  const assets = files.map((file) => {
    const asset = record(file.name, file.mimeType, file.kind, file.bytes);
    stored.set(asset.id, file.bytes);
    return asset;
  });
  const result = await generateShowroom({
    identity: { organizationId: "org-test", developmentId: "dev-test", slug: "test", fallbackName: "Untitled" },
    assets,
    previous: null,
    analyst: null,
    readAsset: async (asset) => stored.get(asset.id) ?? null,
    saveDerived: async (asset) => {
      derived.push(asset);
      return record(asset.filename, asset.mimeType, asset.kind, asset.bytes);
    },
    report: async (stage) => {
      if (stages.at(-1) !== stage) stages.push(stage);
    },
    ...overrides,
  });
  return { ...result, derived, stages, review: reviewModel(result.model) };
}

async function brochure(name: string) {
  return {
    name: `${name}.pdf`,
    mimeType: "application/pdf",
    kind: "brochure",
    bytes: new Uint8Array(await readFile(path.join(BROCHURES, `${name}.pdf`))),
  };
}

describe("showroom generation from brochures", () => {
  it("builds a city building from a schedule and typed floor plans", async () => {
    const { config, model, review, derived } = await run([await brochure("northlight-house")]);

    assert.equal(config.branding.displayName, "Northlight House");
    assert.equal(config.specs.locationLabel, "Alder Row, Harrowgate Park, London");
    assert.equal(config.specs.completionLabel, "Q3 2027");
    assert.equal(config.specs.developerName, "Alder & Finch Estates");
    assert.equal(config.specs.residenceCount, 12);
    assert.equal(config.specs.areaUnit, "sqft");
    assert.equal(config.contact.email, "sales@northlight.example");
    assert.equal(config.templateId, "metropolitan");
    assert.equal(config.floors.length, 6);
    assert.equal(config.residences.length, 12);

    const unit = (number: string) => config.residences.find((item) => item.unitNumber === number)!;
    assert.deepEqual(
      [unit("3A").price, unit("3A").currency, unit("3A").availability, unit("3A").floorId],
      [1205000, "GBP", "reserved", "floor-3"],
    );
    assert.equal(unit("5A").price, undefined);
    assert.equal(unit("5A").priceOnRequest, true);
    assert.equal(unit("5B").availability, undefined);

    const plan = config.scenes.find((scene) => scene.id === `${unit("1A").id}-plan-1-scene`)!;
    assert.deepEqual(plan.hotspots.map((hotspot) => hotspot.label), ["Living room", "Kitchen", "Principal bedroom"]);
    const pictured = (name: string) => config.rooms.find((room) => room.residenceId === unit("1A").id && room.name === name)!;
    assert.equal(pictured("Living room").representative, undefined);
    assert.equal(pictured("Kitchen").representative, true, "a picture tied to no home is offered as representative only");
    const living = plan.hotspots[0]!.position;
    // Drawn at (200, 115) on a 660 x 360 outline that starts at (20, 20).
    assert.ok(Math.abs(living.x - 180 / 660) < 0.03, `x ${living.x}`);
    assert.ok(Math.abs(living.y - 95 / 360) < 0.04, `y ${living.y}`);
    assert.equal(unit("1B").roomIds.length, 4);
    assert.equal(derived.filter((asset) => asset.kind === "floor_plan").length, 2);

    assert.deepEqual(config.amenities.map((amenity) => amenity.name), ["Residents' library", "Roof garden"]);
    const titles = review.map((item) => item.title);
    assert.ok(titles.includes("Which residences does “Kitchen” show?"), titles.join("; "));
    assert.ok(review.some((item) => item.id.startsWith("residences-availability") && item.detail.includes("5B")));
    assert.ok(config.scenes.some((scene) => scene.type === "gallery" && scene.title === "Kitchen"));
    assert.equal(model.method, "rules");
  });

  it("builds hillside villas from fact cards with no floors", async () => {
    const { config, review } = await run([await brochure("casa-miralta")]);

    assert.equal(config.branding.displayName, "Casa Miralta");
    assert.equal(config.templateId, "riviera");
    assert.equal(config.specs.areaUnit, "sqm");
    assert.equal(config.specs.completionLabel, undefined);
    assert.equal(config.contact.whatsapp, "34600000000");
    assert.deepEqual(config.floors, []);
    assert.deepEqual(config.residences.map((item) => item.name), ["Villa 1", "Villa 2", "Villa 3", "Villa 4"]);

    const [one, two, three, four] = config.residences;
    assert.deepEqual([one!.price, one!.currency, one!.interiorSqm, one!.exteriorSqm], [2450000, "EUR", 286, 120]);
    assert.equal(two!.availability, "reserved");
    assert.deepEqual([three!.price, three!.priceOnRequest, three!.availability], [undefined, true, undefined]);
    assert.deepEqual([four!.bathrooms, four!.exteriorSqm, four!.availability], [undefined, undefined, "coming_soon"]);

    const pictured = config.rooms.filter(
      (room) => room.residenceId === one!.id && room.galleryAssetIds.length > 0 && !room.representative,
    );
    assert.deepEqual(pictured.map((room) => room.name).sort(), ["Kitchen", "Living room", "Pool terrace"]);
    assert.equal(one!.floorPlanIds.length, 1);
    assert.equal(two!.floorPlanIds.length, 0);
    assert.ok(review.some((item) => item.title === "Which residences does “Bedroom” show?"));
  });

  it("reads a development of two buildings with a furnished plan for each type of home", async () => {
    const { config, model, review } = await run([await brochure("solenne-alpine")]);

    assert.equal(config.branding.displayName, "Solenne Alpine Residences");
    assert.deepEqual(config.buildings.map((building) => [building.name, building.floorIds.length]), [["Larch House", 4], ["Cembra House", 3]]);
    assert.equal(config.residences.length, 10);
    assert.ok(config.residences.every((home) => home.price && home.currency === "CHF" && home.availability));
    // The brochure's font leaves the "+" out of its text, so the number needs the customer's check.
    assert.equal(model.facts.phone?.confidence, "uncertain");
    assert.match(config.specs.disclaimer ?? "", /fictional development/i);
    assert.notEqual(config.templateId, "metropolitan");
    assert.equal(model.plans.length, 2);

    for (const home of config.residences) {
      const rooms = config.rooms.filter((room) => room.residenceId === home.id);
      assert.equal(new Set(rooms.map((room) => room.name)).size, rooms.length, `${home.name} lists a room twice`);
      assert.deepEqual(rooms.filter((room) => room.galleryAssetIds.length === 0).map((room) => room.name), [], home.name);
      const plan = config.scenes.find((scene) => scene.type === "floor_plan" && scene.residenceId === home.id)!;
      assert.equal(plan.hotspots.length, rooms.length);
      for (const { polygon, position, label } of plan.hotspots) {
        const xs = polygon!.map((point) => point.x);
        const ys = polygon!.map((point) => point.y);
        assert.ok(position.x > Math.min(...xs) && position.x < Math.max(...xs), label);
        assert.ok(position.y > Math.min(...ys) && position.y < Math.max(...ys), label);
      }
    }
    assert.ok(!review.some((item) => item.area === "residences"), review.map((item) => item.title).join("; "));
  });

  it("gives the same result when run twice", async () => {
    const file = await brochure("casa-miralta");
    const first = await run([file]);
    const second = await run([file]);
    assert.deepEqual(first.config, second.config);
  });
});
