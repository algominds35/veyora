import sharp from "sharp";
import type { Box } from "./layout";

const GRID = 220;
const BRIDGE = 2;

/**
 * Finds the drawing that surrounds a set of label points on a rendered page, so
 * a plan can be cropped away from its title and page furniture. Coordinates are
 * normalized to the page. Without labels the largest drawing is found instead.
 * Returns null when there is no such drawing.
 */
export async function findDrawing(
  pagePng: Buffer,
  labels: Array<{ x: number; y: number }>,
): Promise<Box | null> {
  const { data, info } = await sharp(pagePng)
    .flatten({ background: "#ffffff" })
    .greyscale()
    .resize({ width: GRID, height: GRID, fit: "fill", kernel: "cubic" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const histogram = new Uint32Array(256);
  for (let index = 0; index < data.length; index += info.channels) {
    histogram[data[index]!]! += 1;
  }
  const background = histogram.indexOf(Math.max(...histogram));
  const marked = new Uint8Array(GRID * GRID);
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      if (Math.abs(data[(y * GRID + x) * info.channels]! - background) < 22) {
        continue;
      }
      for (let dy = -BRIDGE; dy <= BRIDGE; dy += 1) {
        for (let dx = -BRIDGE; dx <= BRIDGE; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < GRID && ny < GRID) {
            marked[ny * GRID + nx] = 1;
          }
        }
      }
    }
  }

  const visited = new Uint8Array(GRID * GRID);
  const unlabelled = labels.length === 0;
  let best: { box: Box; enclosed: number } | null = null;
  for (let start = 0; start < marked.length; start += 1) {
    if (!marked[start] || visited[start]) {
      continue;
    }
    let minX = GRID;
    let minY = GRID;
    let maxX = 0;
    let maxY = 0;
    const queue = [start];
    visited[start] = 1;
    while (queue.length > 0) {
      const cell = queue.pop()!;
      const x = cell % GRID;
      const y = Math.floor(cell / GRID);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (const next of [
        x > 0 ? cell - 1 : -1,
        x < GRID - 1 ? cell + 1 : -1,
        cell - GRID,
        cell + GRID,
      ]) {
        if (next >= 0 && next < marked.length && marked[next] && !visited[next]) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }
    const box = {
      x: minX / GRID,
      y: minY / GRID,
      width: (maxX - minX + 1) / GRID,
      height: (maxY - minY + 1) / GRID,
    };
    if (unlabelled) {
      const size = box.width * box.height;
      if (size > (best?.enclosed ?? 0.04)) {
        best = { box, enclosed: size };
      }
      continue;
    }
    const enclosed = labels.filter(
      (label) =>
        label.x >= box.x && label.x <= box.x + box.width && label.y >= box.y && label.y <= box.y + box.height,
    ).length;
    if (enclosed > (best?.enclosed ?? 1)) {
      best = { box, enclosed };
    }
  }

  if (!best) {
    return null;
  }
  const padding = 0.012;
  const x = Math.max(0, best.box.x - padding);
  const y = Math.max(0, best.box.y - padding);
  return {
    x,
    y,
    width: Math.min(1, best.box.x + best.box.width + padding) - x,
    height: Math.min(1, best.box.y + best.box.height + padding) - y,
  };
}
