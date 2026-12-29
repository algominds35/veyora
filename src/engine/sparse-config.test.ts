import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aurelisShowroom } from "../data/aurelis";
import { formatPrice, residenceFacts } from "./format";
import { indexShowroom } from "./index-config";
import { mediaForView, residenceEntryView, residenceView, targetView } from "./navigation";
import { parseShowroomConfig } from "./parse";
import { modeForMedia, modesForMedia } from "./visualization-mode";

const sparse = {
  schemaVersion: 1,
  organizationId: "org-test",
  developmentId: "dev-test",
  slug: "sparse-house",
  publicationStatus: "draft",
  templateId: "modern",
  branding: {
    displayName: "Sparse House",
    wordmark: "SPARSE",
    accent: "#1f3a2e",
    ink: "#1c1c1a",
    paper: "#f6f2e9",
  },
  contact: {},
  specs: {},
  assets: [{ id: "a1", kind: "exterior", src: "/x.jpg", alt: "Exterior" }],
  scenes: [
    {
      id: "opening",
      type: "exterior",
      title: "Sparse House",
      mediaAssetId: "a1",
      visualizationMode: "image_cinematic",
    },
  ],
  entrySceneId: "opening",
};

describe("showrooms built from incomplete brochures", () => {
  it("accepts a property with only a name and one image", () => {
    const config = parseShowroomConfig(sparse);
    assert.equal(config.specs.residenceCount, undefined);
    assert.equal(config.specs.fictionalNotice, undefined);
    assert.equal(residenceEntryView(config), null);
  });

  it("lists residences directly when their floors and plans are unknown", () => {
    const config = parseShowroomConfig({
      ...sparse,
      residences: [{ id: "r1", unitNumber: "4B", name: "Residence 4B", bedrooms: 1 }],
    });
    const index = indexShowroom(config);
    const residence = config.residences[0]!;
    assert.deepEqual(residenceEntryView(config), { kind: "residences" });
    assert.deepEqual(residenceFacts(residence), ["1 bedroom"]);
    assert.equal(formatPrice(residence), null);
    assert.equal(mediaForView(residenceView(residence), config, index), null);
    assert.equal(mediaForView({ kind: "residences" }, config, index)?.src, "/x.jpg");
  });

  it("rejects dangling references and duplicate ids", () => {
    assert.throws(
      () =>
        parseShowroomConfig({
          ...sparse,
          residences: [
            { id: "r1", unitNumber: "1", name: "One", floorId: "nowhere" },
            { id: "r1", unitNumber: "2", name: "Two" },
          ],
        }),
      /duplicate residence id r1.*references missing floor nowhere/,
    );
  });

  it("follows hotspots by target rather than by scene id", () => {
    const index = indexShowroom(aurelisShowroom);
    const { hotspots } = index.scenes.get("scene-floors")!;
    const target = (id: string) => targetView(hotspots.find((entry) => entry.id === id)!.target, aurelisShowroom, index);
    assert.deepEqual(target("hs-floor-3"), { kind: "residences", floorId: "floor-3" });
    assert.deepEqual(target("hs-res-3a"), { kind: "plan", residenceId: "res-3a", planId: "res-3a-plan", floorId: undefined });
  });

  it("offers 360° and 3D only for real files, and only where they can be drawn", () => {
    const base = parseShowroomConfig(sparse);
    const config = parseShowroomConfig({
      ...sparse,
      assets: [
        ...base.assets,
        { id: "m1", kind: "model_3d", src: "/tower.glb", alt: "Model" },
        { id: "p1", kind: "panorama", src: "/roof.jpg", alt: "Roof" },
      ],
      scenes: [
        { ...sparse.scenes[0], model: { assetId: "m1" } },
        { id: "roof", type: "gallery", title: "Roof", panoramaAssetId: "p1", visualizationMode: "panorama" },
      ],
    });
    const index = indexShowroom(config);
    const outside = mediaForView({ kind: "exterior" }, config, index);
    const roof = mediaForView({ kind: "gallery", sceneId: "roof" }, config, index);
    assert.deepEqual(modesForMedia(outside, { webgl: true }), ["image_cinematic", "realtime_3d"]);
    assert.deepEqual(modesForMedia(outside, { webgl: false }), ["image_cinematic"]);
    assert.deepEqual(modesForMedia(roof, { webgl: true }), ["panorama"]);
    assert.equal(modeForMedia(outside, { webgl: true }, "realtime_3d"), "realtime_3d");
    assert.equal(modeForMedia(roof, { webgl: true }, "realtime_3d"), "panorama");

    const pictures = mediaForView({ kind: "exterior" }, base, indexShowroom(base));
    assert.deepEqual(modesForMedia(pictures, { webgl: true }), ["image_cinematic"]);
  });

  it("offers an approved film and keeps the still when the film is not approved", () => {
    const pending = parseShowroomConfig({
      ...sparse,
      assets: [
        ...sparse.assets,
        { id: "film", kind: "cinematic_video", src: "/front.mp4", alt: "Film" },
      ],
      scenes: [{ ...sparse.scenes[0], cinematicVideoAssetId: "film", cinematicApproved: false }],
    });
    const approved = parseShowroomConfig({
      ...pending,
      scenes: [{ ...pending.scenes[0], cinematicApproved: true }],
    });
    assert.equal(mediaForView({ kind: "exterior" }, pending, indexShowroom(pending))?.cinematic, undefined);
    assert.deepEqual(modesForMedia(mediaForView({ kind: "exterior" }, pending, indexShowroom(pending)), { webgl: false }), [
      "image_cinematic",
    ]);
    assert.equal(mediaForView({ kind: "exterior" }, approved, indexShowroom(approved))?.cinematic?.src, "/front.mp4");
    assert.deepEqual(modesForMedia(mediaForView({ kind: "exterior" }, approved, indexShowroom(approved)), { webgl: false }), [
      "image_cinematic",
      "cinematic_film",
    ]);
  });
});
