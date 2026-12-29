import type { Point } from "./schema";

export const CAMERA_EASE = "cubic-bezier(0.22, 0.08, 0.12, 1)";
export const CAMERA_EASE_FRAMER = [0.22, 0.08, 0.12, 1] as const;

export const CAMERA_MS = {
  establish: 2600,
  push: 1100,
  travel: 1200,
  highlight: 480,
  quiet: 420,
  flyover: 2600,
} as const;

export function motionMs(duration: number, reduced: boolean): number {
  return reduced ? 0 : duration;
}

export function cameraTransition(reduced: boolean, duration: number = CAMERA_MS.travel): string {
  return reduced ? "none" : `transform ${duration}ms ${CAMERA_EASE}`;
}

export function highlightTransition(reduced: boolean): string {
  return reduced ? "none" : `fill-opacity ${CAMERA_MS.highlight}ms ${CAMERA_EASE}, stroke-opacity ${CAMERA_MS.highlight}ms ${CAMERA_EASE}, stroke-width ${CAMERA_MS.highlight}ms ${CAMERA_EASE}`;
}

/** Unit direction from one marked place to another. A missing mark uses a short forward drift. */
export function travelDirection(from: Point | undefined, to: Point | undefined): Point {
  if (!from || !to) {
    return { x: 0.18, y: 0 };
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.02) {
    return { x: 0.18, y: 0 };
  }
  return { x: dx / length, y: dy / length };
}

export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

export function approach(current: number, target: number, step: number): number {
  if (Math.abs(target - current) <= step) {
    return target;
  }
  return current + Math.sign(target - current) * step;
}

export function loadPicture(src: string): Promise<void> {
  return new Promise((resolve) => {
    if (!src) {
      resolve();
      return;
    }
    const image = new Image();
    const done = () => resolve();
    image.onload = done;
    image.onerror = done;
    image.src = src;
    if (image.complete) {
      done();
    }
  });
}
