import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clearOf, fitImageBox, focusBox, projectNormalizedPoint, regionBounds, zoomBox } from "./geometry";
import { parseShowroomConfig } from "./parse";
import { aurelisShowroom } from "../data/aurelis";

describe("labels beside text", () => {
  const texts = [
    { left: 30, top: 440, right: 300, bottom: 500 },
    { left: 30, top: 510, right: 350, bottom: 640 },
  ];
  const size = { width: 180, height: 48 };

  it("leaves a label where it is when nothing is in the way", () => {
    assert.deepEqual(clearOf({ x: 900, y: 460 }, size, texts), { x: 900, y: 460 });
  });

  it("moves a label up or aside, whichever is nearer", () => {
    assert.deepEqual(clearOf({ x: 200, y: 450 }, size, texts), { x: 200, y: 408 });
    assert.deepEqual(clearOf({ x: 420, y: 600 }, size, texts), { x: 448, y: 600 });
  });
});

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

  it("moves the camera to a floor and keeps all of it in the frame", () => {
    const container = { width: 1440, height: 900 };
    const fitted = fitImageBox(container, { width: 1280, height: 720 }, "cover");
    const floor = regionBounds([{ x: 0.35, y: 0.3 }, { x: 0.85, y: 0.28 }, { x: 0.85, y: 0.38 }, { x: 0.35, y: 0.4 }]);
    const box = focusBox(container, fitted, floor);
    assert.ok(box.renderedWidth > fitted.renderedWidth);
    const start = projectNormalizedPoint({ x: floor.minX, y: floor.minY }, box);
    const end = projectNormalizedPoint({ x: floor.maxX, y: floor.maxY }, box);
    assert.ok(start.x >= 0 && end.x <= container.width && start.y >= 0 && end.y <= container.height);
  });

  it("never uncovers the edge of the picture", () => {
    const container = { width: 400, height: 300 };
    const fitted = fitImageBox(container, { width: 800, height: 600 }, "cover");
    for (const corner of [{ x: 0, y: 0 }, { x: 1, y: 1 }]) {
      const box = zoomBox(container, fitted, 1.5, corner, { x: 0.5, y: 0.5 });
      assert.ok(box.offsetX <= 0 && box.offsetX + box.renderedWidth >= container.width);
      assert.ok(box.offsetY <= 0 && box.offsetY + box.renderedHeight >= container.height);
    }
  });
});

describe("showroom configuration", () => {
  it("parses the Aurelis demonstration through the shared schema", () => {
    const parsed = parseShowroomConfig(aurelisShowroom);
    assert.equal(parsed.slug, "aurelis-residences");
    assert.equal(parsed.organizationId, "org-veyora-demo");
    assert.ok(parsed.residences.some((residence) => residence.isDuplex));
    const regions = parsed.scenes.filter((scene) => scene.type === "floor_explorer").flatMap((scene) => scene.hotspots);
    for (const floor of parsed.floors) {
      assert.ok(regions.some((region) => region.target.floorId === floor.id && region.polygon));
    }
    for (const residence of parsed.residences) {
      assert.ok(regions.some((region) => region.target.residenceId === residence.id && region.polygon));
    }
    assert.match(parsed.specs.fictionalNotice ?? "", /Fictional demonstration/);
  });
});
