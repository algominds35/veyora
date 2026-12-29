import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approach, cameraTransition, easeOutCubic, motionMs, travelDirection } from "./camera";
import { establishBox, fitImageBox, keepCovered, pushBox, regionBounds } from "./geometry";

describe("camera timing", () => {
  it("drops durations when the buyer prefers reduced motion", () => {
    assert.equal(motionMs(1200, false), 1200);
    assert.equal(motionMs(1200, true), 0);
    assert.equal(cameraTransition(true), "none");
    assert.match(cameraTransition(false), /transform 1200ms/);
  });

  it("eases from rest to a stop", () => {
    assert.equal(easeOutCubic(0), 0);
    assert.equal(easeOutCubic(1), 1);
    assert.ok(easeOutCubic(0.5) > 0.5);
  });

  it("approaches a highlight without overshooting", () => {
    assert.equal(approach(0, 1, 0.3), 0.3);
    assert.equal(approach(0.9, 1, 0.3), 1);
    assert.ok(Math.abs(approach(0.4, 0, 0.3) - 0.1) < 1e-9);
  });
});

describe("directed travel", () => {
  it("points from one marked room toward the next", () => {
    const direction = travelDirection({ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 });
    assert.ok(direction.x > 0.9);
    assert.ok(Math.abs(direction.y) < 0.05);
  });

  it("uses a short forward drift when a room has no mark", () => {
    assert.deepEqual(travelDirection(undefined, { x: 0.4, y: 0.4 }), { x: 0.18, y: 0 });
    assert.deepEqual(travelDirection({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }), { x: 0.18, y: 0 });
  });
});

describe("establishing and push framing", () => {
  const container = { width: 1440, height: 810 };
  const fitted = fitImageBox(container, { width: 1920, height: 1080 }, "cover", "center", { x: 0.62, y: 0.42 });

  it("opens closer than the resting crop and stays inside the picture", () => {
    const start = establishBox(container, fitted, { x: 0.62, y: 0.42 });
    assert.ok(start.renderedWidth > fitted.renderedWidth);
    const covered = keepCovered(container, start);
    assert.equal(covered.offsetX, start.offsetX);
    assert.equal(covered.offsetY, start.offsetY);
  });

  it("pushes into a marked region without inventing area beyond the picture", () => {
    const region = regionBounds([
      { x: 0.4, y: 0.3 },
      { x: 0.7, y: 0.3 },
      { x: 0.7, y: 0.55 },
      { x: 0.4, y: 0.55 },
    ]);
    const pushed = pushBox(container, fitted, region);
    assert.ok(pushed.renderedWidth > fitted.renderedWidth);
    assert.ok(pushed.offsetX <= 0 && pushed.offsetX + pushed.renderedWidth >= container.width);
    assert.ok(pushed.offsetY <= 0 && pushed.offsetY + pushed.renderedHeight >= container.height);
  });

  it("still covers the frame when a mark has no area", () => {
    const empty = pushBox(container, fitted, { minX: 0.5, minY: 0.5, maxX: 0.5, maxY: 0.5 });
    assert.ok(empty.offsetX <= 0 && empty.offsetX + empty.renderedWidth >= container.width);
    assert.ok(empty.offsetY <= 0 && empty.offsetY + empty.renderedHeight >= container.height);
  });
});
