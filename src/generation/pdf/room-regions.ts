import sharp from "sharp";
import type { Point } from "@/engine/schema";

const LONGEST = 150;
const WALL_COST = 90;
const OPENING_COST = 14;
/** The widest door or window that still belongs to the wall around it, in cells. */
const OPENING = 18;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const OUTSIDE = -1;
const WALL = -2;

type Grid = { width: number; height: number; cost: Float32Array; inside: Uint8Array };

/** A small copy of the drawing on which walls are expensive to cross and floors are cheap. */
async function readGrid(drawing: Uint8Array): Promise<Grid | null> {
  const { data, info } = await sharp(drawing)
    .flatten({ background: "#ffffff" })
    .greyscale()
    .resize({ width: LONGEST * 4, height: LONGEST * 4, fit: "inside" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const width = Math.floor(info.width / 4);
  const height = Math.floor(info.height / 4);
  const darkest = new Uint8Array(width * height).fill(255);
  const average = new Float32Array(width * height);
  for (let y = 0; y < height * 4; y += 1) {
    for (let x = 0; x < width * 4; x += 1) {
      const cell = Math.floor(y / 4) * width + Math.floor(x / 4);
      const value = data[(y * info.width + x) * info.channels]!;
      darkest[cell] = Math.min(darkest[cell]!, value);
      average[cell]! += value / 16;
    }
  }
  const mean = average.reduce((sum, value) => sum + value, 0) / average.length;
  // Light lines on a dark sheet would read as walls everywhere.
  if (width < 9 || height < 9 || mean < 60) {
    return null;
  }
  // The thin walls of a line drawing show only in the darkest point of a cell. In a furnished plan
  // that point is as likely to be a shadow or the grain of the floor, and walls are thick enough without it.
  const drawnInLines = average.filter((value) => value > 225).length > average.length * 0.5;
  const isWall = (cell: number) => (drawnInLines ? darkest[cell]! < 110 : average[cell]! < 68);
  const walls = Uint8Array.from(darkest, (_, cell) => (isWall(cell) ? 1 : 0));
  return { width, height, cost: costs(walls, width, height), inside: enclosed(walls, width, height) };
}

/** Doors and windows interrupt a wall, so a short gap between two stretches of it is still hard to cross. */
function costs(walls: Uint8Array, width: number, height: number): Float32Array {
  const cost = Float32Array.from(walls, (wall) => (wall ? WALL_COST : 1));
  const bridge = (length: number, cellAt: (position: number) => number) => {
    let run = 0;
    let end = -1;
    for (let position = 0; position < length; position += 1) {
      if (!walls[cellAt(position)]) {
        run = 0;
        continue;
      }
      run += 1;
      if (run < 5) continue;
      const start = position - run + 1;
      if (run === 5 && end >= 0 && start - end <= OPENING) {
        for (let gap = end + 1; gap < start; gap += 1) cost[cellAt(gap)] = Math.max(cost[cellAt(gap)]!, OPENING_COST);
      }
      end = position;
    }
  };
  for (let y = 0; y < height; y += 1) bridge(width, (x) => y * width + x);
  for (let x = 0; x < width; x += 1) bridge(height, (y) => y * width + x);
  return cost;
}

/** A point is outside when walls close it off on one side at most. */
function enclosed(walls: Uint8Array, width: number, height: number): Uint8Array {
  const closed = new Uint8Array(walls.length);
  const near = (x: number, y: number, dx: number, dy: number) =>
    // Two cells to either side, so that a dashed line closes off what is behind it.
    [-2, -1, 0, 1, 2].some((offset) => {
      const [column, row] = [x + (dy ? offset : 0), y + (dx ? offset : 0)];
      return column >= 0 && row >= 0 && column < width && row < height && walls[row * width + column];
    });
  for (const [dx, dy] of SIDES) {
    for (let line = 0; line < (dx ? height : width); line += 1) {
      let seen = false;
      for (let step = 0; step < (dx ? width : height); step += 1) {
        const x = dx ? (dx > 0 ? step : width - 1 - step) : line;
        const y = dy ? (dy > 0 ? step : height - 1 - step) : line;
        seen ||= near(x, y, dx, dy);
        if (seen) closed[y * width + x]! += 1;
      }
    }
  }
  const cells = [...walls.keys()].filter((cell) => walls[cell]);
  const columns = cells.map((cell) => cell % width).sort((a, b) => a - b);
  const within = (cell: number) =>
    cell >= (cells[0] ?? 0) - (cells[0] ?? 0) % width &&
    cell <= (cells.at(-1) ?? 0) &&
    cell % width >= columns[0]! &&
    cell % width <= columns.at(-1)!;
  return closed.map((sides, cell) => (sides >= 2 && within(cell) ? 1 : 0));
}

/** Gives every part of the drawing to the label that reaches it with the fewest walls in between. */
function claim({ width, height, cost, inside }: Grid, labels: Point[]): Int16Array {
  const owner = new Int16Array(width * height).fill(OUTSIDE);
  const distance = new Float32Array(width * height).fill(Infinity);
  const buckets: number[][] = [];
  const reach = (cell: number, from: number, by: number) => {
    if (from < distance[cell]!) {
      distance[cell] = from;
      owner[cell] = by;
      (buckets[from] ??= []).push(cell);
    }
  };
  labels.forEach(({ x, y }, index) =>
    reach(Math.min(height - 1, Math.floor(y * height)) * width + Math.min(width - 1, Math.floor(x * width)), 0, index),
  );
  for (let step = 0; step < buckets.length; step += 1) {
    for (const cell of buckets[step] ?? []) {
      if (distance[cell] !== step) continue;
      const x = cell % width;
      for (const next of [x > 0 ? cell - 1 : -1, x < width - 1 ? cell + 1 : -1, cell - width, cell + width]) {
        if (next >= 0 && next < cost.length && inside[next]) reach(next, step + cost[next]!, owner[cell]!);
      }
    }
  }
  return owner.map((room, cell) => (cost[cell] === WALL_COST ? WALL : room));
}

/** The upright rectangle that covers most of a room while taking the least from its neighbours. */
function bestRectangle(owner: Int16Array, width: number, height: number, room: number, label: Point) {
  const column = Math.min(width - 1, Math.floor(label.x * width));
  const row = Math.min(height - 1, Math.floor(label.y * height));
  let best = { score: 0, left: 0, right: 0, top: 0, bottom: 0 };
  const sums = new Float32Array(width);
  for (let top = 0; top <= row; top += 1) {
    sums.fill(0);
    for (let bottom = top; bottom < height; bottom += 1) {
      for (let x = 0; x < width; x += 1) {
        const found = owner[bottom * width + x];
        sums[x]! += found === room ? 1 : found === WALL ? 0 : -3;
      }
      if (bottom < row) continue;
      // The label has to be inside, so each side is extended from it on its own.
      const extend = (step: 1 | -1) => {
        let sum = 0;
        let gain = 0;
        let edge = column;
        for (let x = column + step; x >= 0 && x < width; x += step) {
          sum += sums[x]!;
          if (sum > gain) {
            gain = sum;
            edge = x;
          }
        }
        return { gain, edge };
      };
      const [before, after] = [extend(-1), extend(1)];
      const score = sums[column]! + before.gain + after.gain;
      if (score > best.score) {
        best = { score, left: before.edge, right: after.edge, top, bottom };
      }
    }
  }
  return best;
}

/**
 * Finds the area each labelled room takes up on a plan, so buyers can press the room and not only
 * its name. Open-plan rooms, which no wall divides, meet halfway between their labels. A room whose
 * area is not clear is left undefined and keeps its label as the only place to press.
 */
export async function outlineRooms(drawing: Uint8Array, labels: Point[]): Promise<Array<Point[] | undefined>> {
  const grid = labels.length > 0 ? await readGrid(drawing) : null;
  if (!grid) {
    return labels.map(() => undefined);
  }
  const { width, height } = grid;
  const owner = claim(grid, labels);
  return labels.map((label, room) => {
    const { score, left, right, top, bottom } = bestRectangle(owner, width, height, room, label);
    const area = (right - left + 1) * (bottom - top + 1);
    if (area < width * height * 0.012 || score < area * 0.4) {
      return undefined;
    }
    const inset = 0.25;
    const x = [(left + inset) / width, (right + 1 - inset) / width] as const;
    const y = [(top + inset) / height, (bottom + 1 - inset) / height] as const;
    return [
      { x: x[0], y: y[0] },
      { x: x[1], y: y[0] },
      { x: x[1], y: y[1] },
      { x: x[0], y: y[1] },
    ];
  });
}
