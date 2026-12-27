import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitImageBox, projectNormalizedPoint } from "./geometry";
import { parseShowroomConfig } from "./parse";
import { aurelisShowroom } from "../data/aurelis";
import { selectVisualizationMode } from "./visualization-mode";

describe("hotspot geometry", () => {
  it("keeps normalized points aligned when a cover image is cropped", () => {
    const box = fitImageBox({ width: 390, height: 844 }, { width: 1376, height: 768 }, "cover");
    const center = projectNormalizedPoint({ x: 0.5, y: 0.5 }, box);
    assert.equal(Math.round(center.x), 195);
    assert.equal(Math.round(center.y), 422);
  });

  it("keeps contained floor-plan points inside the letterboxed image", () => {
    const box = fitImageBox({ width: 1200, height: 800 }, { width: 1200, height: 900 }, "contain");
    const point = projectNormalizedPoint({ x: 0.32, y: 0.78 }, box);
    assert.ok(point.x >= box.offsetX);
    assert.ok(point.x <= box.offsetX + box.renderedWidth);
    assert.ok(point.y >= box.offsetY);
    assert.ok(point.y <= box.offsetY + box.renderedHeight);
  });

  it("keeps a focal cover crop on the requested subject", () => {
    const box = fitImageBox(
      { width: 390, height: 844 },
      { width: 1280, height: 720 },
      "cover",
      "center",
      { x: 0.58, y: 0.42 },
    );
    const point = projectNormalizedPoint({ x: 0.58, y: 0.42 }, box);
    assert.ok(point.x >= 0 && point.x <= 390);
    assert.ok(point.y >= 0 && point.y <= 844);
  });

  it("anchors a contained plan to the top of a tall stage", () => {
    const box = fitImageBox(
      { width: 768, height: 520 },
      { width: 1200, height: 800 },
      "contain",
      "start",
    );
    assert.equal(box.offsetY, 0);
    const point = projectNormalizedPoint({ x: 0.5, y: 0 }, box);
    assert.equal(Math.round(point.y), 0);
  });
});

describe("showroom configuration", () => {
  it("parses the Aurelis demonstration through the shared schema", () => {
    const parsed = parseShowroomConfig(aurelisShowroom);
    assert.equal(parsed.slug, "aurelis-residences");
    assert.equal(parsed.organizationId, "org-veyora-demo");
    assert.ok(parsed.residences.some((residence) => residence.isDuplex));
    const floors = parsed.scenes.find((scene) => scene.id === "scene-floors");
    assert.equal(floors?.hotspots.length, 0);
    assert.match(parsed.specs.fictionalNotice ?? "", /Fictional demonstration/);
  });

  it("selects cinematic image mode when no genuine 3D or panorama assets exist", () => {
    const selection = selectVisualizationMode(aurelisShowroom);
    assert.equal(selection.mode, "image_cinematic");
    assert.equal(selection.genuine3dAvailable, false);
  });
});
