import type { Point } from "./schema";

export type Size = {
  width: number;
  height: number;
};

export type ImageFit = "cover" | "contain";

export type ImageAlign = "center" | "start";

export type FittedImageBox = {
  offsetX: number;
  offsetY: number;
  renderedWidth: number;
  renderedHeight: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function fitImageBox(
  container: Size,
  image: Size,
  fit: ImageFit,
  align: ImageAlign = "center",
  focal: Point = { x: 0.5, y: 0.5 },
): FittedImageBox {
  if (container.width <= 0 || container.height <= 0 || image.width <= 0 || image.height <= 0) {
    return { offsetX: 0, offsetY: 0, renderedWidth: 0, renderedHeight: 0 };
  }

  const scale =
    fit === "cover"
      ? Math.max(container.width / image.width, container.height / image.height)
      : Math.min(container.width / image.width, container.height / image.height);

  const renderedWidth = image.width * scale;
  const renderedHeight = image.height * scale;

  if (fit === "cover") {
    const overflowX = renderedWidth - container.width;
    const overflowY = renderedHeight - container.height;
    const unclampedX = container.width / 2 - focal.x * renderedWidth;
    const unclampedY = container.height / 2 - focal.y * renderedHeight;
    return {
      offsetX: overflowX > 0 ? clamp(unclampedX, -overflowX, 0) : (container.width - renderedWidth) / 2,
      offsetY: overflowY > 0 ? clamp(unclampedY, -overflowY, 0) : (container.height - renderedHeight) / 2,
      renderedWidth,
      renderedHeight,
    };
  }

  return {
    offsetX: align === "start" ? 0 : (container.width - renderedWidth) / 2,
    offsetY: align === "start" ? 0 : (container.height - renderedHeight) / 2,
    renderedWidth,
    renderedHeight,
  };
}

export function projectNormalizedPoint(
  point: Point,
  box: FittedImageBox,
): { x: number; y: number } {
  return {
    x: box.offsetX + point.x * box.renderedWidth,
    y: box.offsetY + point.y * box.renderedHeight,
  };
}

export type Region = { minX: number; minY: number; maxX: number; maxY: number };

export function regionBounds(polygon: Point[]): Region {
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** The centre of the area a polygon covers, which stays on an uneven shape better than the average corner. */
export function centreOf(polygon: Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  polygon.forEach((point, index) => {
    const next = polygon[(index + 1) % polygon.length]!;
    const cross = point.x * next.y - next.x * point.y;
    area += cross;
    x += (point.x + next.x) * cross;
    y += (point.y + next.y) * cross;
  });
  if (Math.abs(area) < 1e-9) {
    const bounds = regionBounds(polygon);
    return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  }
  return { x: clamp(x / (3 * area), 0, 1), y: clamp(y / (3 * area), 0, 1) };
}

/** Keeps a picture that is larger than its frame from showing an empty edge. */
export function keepCovered(container: Size, box: FittedImageBox): FittedImageBox {
  const settle = (offset: number, rendered: number, available: number) =>
    rendered <= available ? (available - rendered) / 2 : clamp(offset, available - rendered, 0);
  return {
    ...box,
    offsetX: settle(box.offsetX, box.renderedWidth, container.width),
    offsetY: settle(box.offsetY, box.renderedHeight, container.height),
  };
}

export function zoomBox(container: Size, box: FittedImageBox, zoom: number, center: Point, anchor: Point): FittedImageBox {
  const renderedWidth = box.renderedWidth * zoom;
  const renderedHeight = box.renderedHeight * zoom;
  return keepCovered(container, {
    offsetX: container.width * anchor.x - center.x * renderedWidth,
    offsetY: container.height * anchor.y - center.y * renderedHeight,
    renderedWidth,
    renderedHeight,
  });
}

/** A closer crop the opening camera eases out of, kept inside the picture. */
export function establishBox(
  container: Size,
  rest: FittedImageBox,
  focal: Point = { x: 0.5, y: 0.5 },
): FittedImageBox {
  return zoomBox(container, rest, 1.14, focal, { x: 0.5, y: 0.48 });
}

/** Camera close enough that a marked region fills the frame. */
export function pushBox(
  container: Size,
  box: FittedImageBox,
  region: Region,
  anchor: Point = { x: 0.5, y: 0.46 },
): FittedImageBox {
  return focusBox(container, box, region, { anchor, maxZoom: 2.2, coverage: 0.58 });
}

/** Moves the camera toward part of the picture, as close as it can go while showing all of it. */
export function focusBox(
  container: Size,
  box: FittedImageBox,
  region: Region,
  { anchor = { x: 0.5, y: 0.5 }, maxZoom = 1.8, coverage = 0.94 } = {},
): FittedImageBox {
  if (box.renderedWidth <= 0 || box.renderedHeight <= 0) {
    return box;
  }
  const zoom = clamp(
    Math.min(
      (container.width * coverage) / ((region.maxX - region.minX) * box.renderedWidth),
      (container.height * coverage) / ((region.maxY - region.minY) * box.renderedHeight),
    ),
    1,
    maxZoom,
  );
  const center = { x: (region.minX + region.maxX) / 2, y: (region.minY + region.maxY) / 2 };
  return zoomBox(container, box, zoom, center, anchor);
}

export type Rect = { left: number; top: number; right: number; bottom: number };

/** Moves a label the shortest way up or to the right that takes it off the text on the picture. */
export function clearOf(point: Point, size: { width: number; height: number }, texts: Rect[]): Point {
  const gap = 8;
  const [halfWidth, halfHeight] = [size.width / 2 + gap, size.height / 2 + gap];
  const covers = ({ x, y }: Point) =>
    texts.some((text) => x + halfWidth > text.left && x - halfWidth < text.right && y + halfHeight > text.top && y - halfHeight < text.bottom);
  if (!covers(point)) {
    return point;
  }
  const away = (other: Point) => Math.hypot(other.x - point.x, other.y - point.y);
  const free = texts
    .flatMap((text) => [{ x: point.x, y: text.top - halfHeight }, { x: text.right + halfWidth, y: point.y }])
    .filter((other) => !covers(other))
    .sort((a, b) => away(a) - away(b));
  return free[0] ?? point;
}
