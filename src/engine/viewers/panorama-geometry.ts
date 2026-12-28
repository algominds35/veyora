import type { Point } from "../schema";

export type Vector = { x: number; y: number; z: number };

/**
 * Turns a place on an equirectangular image into a direction from the camera. Matches how the
 * image is wrapped on the inside of the sphere, so a marked place stays on what it marks.
 */
export function directionOf({ x, y }: Point): Vector {
  const around = x * 2 * Math.PI;
  const down = y * Math.PI;
  return { x: Math.sin(down) * Math.cos(around), y: Math.cos(down), z: Math.sin(down) * Math.sin(around) };
}

/** Straight up and down are left out, where the picture would spin around the buyer. */
export function turn(look: Point, by: Point): Point {
  const x = look.x + by.x;
  return { x: x - Math.floor(x), y: Math.min(0.94, Math.max(0.06, look.y + by.y)) };
}

export const NARROWEST = 32;
export const WIDEST = 88;

export function clampFov(fov: number): number {
  return Math.min(WIDEST, Math.max(NARROWEST, fov));
}

/** How far a drag turns the view, so the picture stays under the finger. */
export function dragTurn(moved: Point, frameHeight: number, fov: number): Point {
  const degrees = fov / Math.max(frameHeight, 1);
  return { x: (-moved.x * degrees) / 360, y: (-moved.y * degrees) / 180 };
}
