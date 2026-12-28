import type { Point } from "@/engine/schema";

const between = (from: Point, to: Point, share: number): Point => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
});

/**
 * Divides the front of a building into floors of equal height, top floor first. The outline runs
 * along the top of the building and back along the ground, with a point above and below each
 * corner, so every floor follows the perspective of the walls it is on.
 */
export function splitIntoFloors(outline: Point[], count: number): Point[][] {
  const half = outline.length / 2;
  if (count < 1 || half < 2 || !Number.isInteger(half)) {
    return [];
  }
  const top = outline.slice(0, half);
  const ground = outline.slice(half).toReversed();
  const edge = (floor: number) => top.map((point, index) => between(point, ground[index]!, floor / count));
  return Array.from({ length: count }, (_, floor) => [...edge(floor), ...edge(floor + 1).toReversed()]);
}
