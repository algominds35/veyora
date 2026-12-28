import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import sharp from "sharp";
import { splitIntoFloors } from "./split-floors";
import { assembleShowroom } from "./assemble";
import { applyCorrection, CorrectionError } from "./corrections";
import { carryConfirmed, generateShowroom } from "./generate";
import { propertyModelSchema, type PropertyModel, type Source } from "./model";
import { matchParts, readModelFile } from "./model-file";
import { readPanorama, withoutPanoramaWords } from "./panorama";
import { reviewModel } from "./review";
import { buildingsOf } from "./structure";

const file: Source = { kind: "file", assetId: "f", filename: "f.csv" };
const identity = { organizationId: "org", developmentId: "dev", slug: "quay", fallbackName: "Quay" };
const home = (unitNumber: string, level: number, building?: string) => ({
  id: `residence-${unitNumber.toLowerCase()}${building ? `-${building[0]!.toLowerCase()}` : ""}`,
  unitNumber,
  name: `Residence ${unitNumber}`,
  level,
  building,
  source: file,
  confidence: "supported" as const,
});
const image = (assetId: string, category: string, extra: object = {}) => ({
  assetId, category, residenceIds: [], source: file, confidence: "supported", ...extra,
});

function model(overrides: object = {}): PropertyModel {
  return propertyModelSchema.parse({
    version: 1, method: "rules", facts: {}, residences: [home("1A", 1), home("2A", 2)], amenities: [],
    images: [image("front", "exterior")], plans: [], notices: [], ...overrides,
  });
}

const twoBuildings = {
  residences: [home("1A", 1, "Harbour House"), home("2A", 2, "Harbour House"), home("1A", 1, "Quay House")],
  images: [
    image("site", "aerial"),
    image("harbour", "exterior", { label: "Harbour House exterior" }),
    image("quay", "exterior", { label: "Quay House exterior" }),
  ],
};

function glb(document: object): Uint8Array {
  const json = Buffer.from(JSON.stringify(document));
  const header = Buffer.alloc(20);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16);
  return new Uint8Array(Buffer.concat([header, json]));
}

describe("open spaces", () => {
  it("show a picture of any room they combine, and never one they do not mention", () => {
    const rooms = (name: string, kind: string) => {
      const config = assembleShowroom(
        model({
          residences: [{ ...home("1A", 1), rooms: [{ name, kind }] }, home("2A", 2)],
          images: [image("front", "exterior"), image("cooking", "interior", { label: "Kitchen", roomKind: "kitchen", roomName: "Kitchen" })],
        }),
        identity,
      );
      return config.rooms.filter((room) => room.name === name).map((room) => [room.galleryAssetIds, room.representative]);
    };
    assert.deepEqual(rooms("Kitchen & dining", "dining"), [[["cooking"], true]]);
    assert.deepEqual(rooms("Dining", "dining"), [[[], undefined]]);
  });
});

describe("developments with several buildings", () => {
  it("opens on the whole site and gives each building its own floors and picture", () => {
    const config = assembleShowroom(model(twoBuildings), identity);
    const entry = config.scenes.find((scene) => scene.id === config.entrySceneId)!;
    assert.deepEqual([entry.type, entry.mediaAssetId], ["development", "site"]);
    assert.deepEqual(config.buildings.map((building) => [building.name, building.floorIds.length]), [["Harbour House", 2], ["Quay House", 1]]);
    assert.equal(new Set(config.floors.map((floor) => floor.id)).size, 3);
    const explorers = config.scenes.filter((scene) => scene.type === "floor_explorer");
    assert.deepEqual(explorers.map((scene) => scene.mediaAssetId), ["harbour", "quay"]);
  });

  it("keeps two homes with the same number apart when the inventory names their building", async () => {
    const csv = "Building,Unit,Floor,Beds\nHarbour House,1A,1,2\nQuay House,1A,1,3\n";
    const picture = new Uint8Array(await sharp({ create: { width: 60, height: 40, channels: 3, background: "#888" } }).jpeg().toBuffer());
    const { config } = await generate([
      { id: "csv", name: "homes.csv", mimeType: "text/csv", kind: "inventory", bytes: new TextEncoder().encode(csv) },
      { id: "front", name: "Harbour House exterior.jpg", mimeType: "image/jpeg", kind: "image", bytes: picture },
    ]);
    assert.deepEqual(config.residences.map((residence) => residence.bedrooms), [2, 3]);
    assert.notEqual(config.residences[0]!.floorId, config.residences[1]!.floorId);
  });

  it("keeps the building a customer chose when the showroom is generated again", () => {
    const reading = model();
    const edited = applyCorrection(reading, {
      type: "update_residences", updates: [{ ids: ["residence-1a"], patch: { building: "North" } }],
    });
    const next = carryConfirmed(edited, reading);
    assert.deepEqual(next.residences.map((residence) => residence.building), ["North", undefined]);
  });
});

describe("marks on pictures", () => {
  const triangle = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.4, y: 0.5 }];
  const position = { x: 0.4, y: 0.3 };

  it("become regions buyers can select, and survive a new reading", () => {
    const start = model();
    assert.ok(reviewModel(start).some((item) => item.id === "marks-floors-building-main"));
    const marked = applyCorrection(start, {
      type: "set_marks", assetId: "front",
      marks: [{ kind: "floor", targetId: "floor-2", position, polygon: triangle }],
    });
    assert.ok(!reviewModel(marked).some((item) => item.id.startsWith("marks-floors")));
    const config = assembleShowroom(carryConfirmed(marked, start), identity);
    const [region] = config.scenes.find((scene) => scene.type === "floor_explorer")!.hotspots;
    assert.deepEqual([region!.target.floorId, region!.label, region!.confidence], ["floor-2", "Floor 2", "verified"]);
    assert.deepEqual(region!.polygon, triangle);
  });

  it("are replaced, removed, and dropped with the home they point at", () => {
    const mark = (x: number) => ({
      type: "set_marks" as const, assetId: "front", marks: [{ kind: "residence" as const, targetId: "residence-1a", position: { x, y: 0.5 } }],
    });
    const twice = applyCorrection(applyCorrection(model(), mark(0.1)), mark(0.9));
    assert.deepEqual(twice.marks.map((entry) => entry.position.x), [0.9]);
    const sold = applyCorrection(twice, { type: "remove_residence", id: "residence-1a" });
    assert.ok(assembleShowroom(sold, identity).scenes.every((scene) => scene.hotspots.length === 0));
    const cleared = applyCorrection(twice, { type: "remove_mark", assetId: "front", kind: "residence", targetId: "residence-1a" });
    assert.deepEqual(cleared.marks, []);
    assert.throws(
      () => applyCorrection(model(), { type: "set_marks", assetId: "front", marks: [{ kind: "floor", targetId: "floor-9", position }] }),
      CorrectionError,
    );
  });

  it("make the rooms of an unlabelled plan selectable", () => {
    const start = model({
      images: [image("front", "exterior"), image("lounge", "interior", { roomKind: "living", residenceIds: ["residence-1a"] })],
      plans: [{ assetId: "plan", residenceIds: ["residence-1a"], rooms: [], source: file, confidence: "supported" }],
    });
    const marked = applyCorrection(start, {
      type: "set_marks", assetId: "plan", marks: [{ kind: "room", label: "Living room", roomKind: "living", position, polygon: triangle }],
    });
    const config = assembleShowroom(marked, identity);
    const [region] = config.scenes.find((scene) => scene.type === "floor_plan")!.hotspots;
    const room = config.rooms.find((entry) => entry.id === region!.target.roomId)!;
    assert.deepEqual([room.name, room.galleryAssetIds, region!.polygon], ["Living room", ["lounge"], triangle]);
  });

  it("divide a front with two faces so that neighbouring floors share an edge", () => {
    const outline = [
      { x: 0.1, y: 0.2 }, { x: 0.5, y: 0.1 }, { x: 0.9, y: 0.3 },
      { x: 0.9, y: 0.7 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.8 },
    ];
    const floors = splitIntoFloors(outline, 4);
    assert.equal(floors.length, 4);
    assert.deepEqual(floors[0]!.slice(0, 3), outline.slice(0, 3));
    assert.deepEqual(floors[0]!.slice(3).toReversed(), floors[1]!.slice(0, 3));
    assert.deepEqual(splitIntoFloors(outline.slice(0, 5), 4), []);
  });
});

describe("360° panoramas", () => {
  const picture = async (width: number, height: number) =>
    new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#888" } }).jpeg().toBuffer());

  it("are accepted only when they cover the full sphere", async () => {
    assert.equal(await readPanorama(await picture(400, 200), true), "panorama");
    assert.equal(await readPanorama(await picture(400, 200), false), "picture");
    assert.equal(await readPanorama(await picture(400, 100), true), "claimed");
    assert.equal(withoutPanoramaWords("Residence 2A living room 360"), "Residence 2A living room");
    assert.equal(withoutPanoramaWords("Roof garden 360° pano"), "Roof garden");
  });

  it("join the room or amenity they were taken in, beside its picture", () => {
    const pano = { projection: "equirectangular" };
    const config = assembleShowroom(
      model({
        amenities: [{ id: "amenity-pool", name: "Pool", imageAssetId: "pool", source: file, confidence: "supported" }],
        images: [
          image("lounge-360", "interior", { roomKind: "living", residenceIds: ["residence-1a"], ...pano }),
          image("lounge", "interior", { roomKind: "living", residenceIds: ["residence-1a"] }),
          image("pool", "amenity", { label: "Pool" }),
          image("pool-360", "amenity", { label: "Pool", ...pano }),
          image("front", "exterior"),
        ],
      }),
      identity,
    );
    const media = (type: string) => {
      const scene = config.scenes.find((entry) => entry.type === type)!;
      return [scene.mediaAssetId, scene.panoramaAssetId];
    };
    assert.deepEqual(media("room"), ["lounge", "lounge-360"]);
    assert.deepEqual(media("amenity"), ["pool", "pool-360"]);
    assert.equal(config.rooms.length, 1);
    assert.equal(config.assets.find((asset) => asset.id === "pool-360")!.kind, "panorama");
    assert.ok(!config.scenes.some((scene) => scene.type === "gallery"));
  });
});

describe("3D models", () => {
  it("tie parts to buildings, floors, homes and amenities by name, and leave doubtful ones alone", () => {
    const single = model({ amenities: [{ id: "amenity-pool", name: "Pool", source: file, confidence: "supported" }] });
    const parts = matchParts(["Ground", "Level_01", "Floor 2", "Apartment-2A", "Pool", "Wall.003"], buildingsOf(single, "Quay"), single);
    assert.deepEqual(parts, [
      { node: "Level_01", target: { floorId: "floor-1" } },
      { node: "Floor 2", target: { floorId: "floor-2" } },
      { node: "Apartment-2A", target: { residenceId: "residence-2a" } },
      { node: "Pool", target: { amenityId: "amenity-pool" } },
    ]);
    const several = model(twoBuildings);
    const targets = matchParts(["Level 1", "Harbour House", "Quay House Level 1"], buildingsOf(several, "Quay"), several);
    assert.deepEqual(targets.map((part) => part.node), ["Harbour House", "Quay House Level 1"]);
  });

  it("refuse files the viewer could not open, and say why", () => {
    assert.deepEqual(readModelFile(glb({ nodes: [{ name: "Level 1" }, {}, { name: "Level 1" }] })), { nodes: ["Level 1"] });
    const problem = (document: object) => {
      const reading = readModelFile(glb(document));
      return "problem" in reading ? reading.problem : "";
    };
    assert.match(problem({ buffers: [{ uri: "scene.bin" }] }), /one GLB file/);
    assert.match(problem({ extensionsRequired: ["KHR_texture_basisu"] }), /KHR_texture_basisu/);
    assert.ok("problem" in readModelFile(new Uint8Array([1, 2, 3])));
  });

  it("read the model that ships with the demonstration", async () => {
    const reading = readModelFile(new Uint8Array(await readFile(path.join(process.cwd(), "public/demo/aurelis/development.glb"))));
    assert.ok("nodes" in reading && reading.nodes.includes("Level 4"));
  });
});

type Upload = { id: string; name: string; mimeType: string; kind: string; bytes: Uint8Array };

function generate(uploads: Upload[]) {
  return generateShowroom({
    identity,
    assets: uploads.map(({ id, name, mimeType, kind, bytes }) => ({
      id, kind, mimeType, originalFilename: name, organizationId: "org", developmentId: "dev", byteSize: bytes.length,
      checksumSha256: id, storagePath: id, alt: name, sourceAssetId: null, sourcePage: null, removedAt: null, createdAt: "2026-01-01",
    })),
    previous: null,
    analyst: null,
    readAsset: async (asset) => uploads.find((upload) => upload.id === asset.id)!.bytes,
    saveDerived: () => Promise.reject(new Error("nothing is derived here")),
    report: async () => undefined,
  });
}
