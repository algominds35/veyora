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

export function fitImageBox(
  container: Size,
  image: Size,
  fit: ImageFit,
  align: ImageAlign = "center",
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

export function polygonToSvgPoints(points: Point[], box: FittedImageBox): string {
  return points
    .map((point) => {
      const projected = projectNormalizedPoint(point, box);
      return `${projected.x},${projected.y}`;
    })
    .join(" ");
}
