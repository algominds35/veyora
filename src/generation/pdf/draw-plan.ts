import sharp from "sharp";
import type { PlanRoom } from "../model";
import { planLabels, toPlanRooms } from "../rules/media";
import { halvesOf, type Box, type PageLayout } from "./layout";
import { findDrawing } from "./plan-region";
import type { PdfReader } from "./read-pdf";
import { outlineRooms } from "./room-regions";

/** The drawing is found on a small copy of the page and then drawn again on its own, which keeps it sharp. */
const SEARCH_SIDE = 1100;
const PLAN_SIDE = 2000;

export type PlanDrawing = { bytes: Buffer; width: number; height: number; rooms: PlanRoom[] };

/** The largest picture on the page, which is the plan when no room is named on it. */
function pictureOn(page: PageLayout): Box | null {
  const [largest] = page.images.map(({ box }) => box).sort((a, b) => b.width * b.height - a.width * a.height);
  if (!largest) {
    return null;
  }
  const x = Math.max(0, largest.x / page.width);
  const y = Math.max(0, largest.y / page.height);
  return {
    x,
    y,
    width: Math.min(1, (largest.x + largest.width) / page.width) - x,
    height: Math.min(1, (largest.y + largest.height) / page.height) - y,
  };
}

async function crop(image: Buffer, region: Box): Promise<Buffer> {
  const { width, height } = await sharp(image).metadata();
  const left = Math.floor(region.x * width);
  const top = Math.floor(region.y * height);
  return sharp(image)
    .extract({
      left,
      top,
      width: Math.min(width - left, Math.ceil(region.width * width)),
      height: Math.min(height - top, Math.ceil(region.height * height)),
    })
    .png()
    .toBuffer();
}

/** Cuts the plan out of its page, or out of one half of a spread, and places the rooms named on it. */
export async function drawPlan(
  reader: PdfReader,
  page: PageLayout,
  area: { x: number; width: number } = { x: 0, width: 1 },
): Promise<PlanDrawing | null> {
  const part = area.width < 1 ? halvesOf(page)[area.x > 0 ? 1 : 0]!.page : page;
  const onPage = (box: Box): Box => ({ ...box, x: area.x + box.x * area.width, width: box.width * area.width });
  const sheet = await reader.renderPage(page.number, SEARCH_SIDE, onPage({ x: 0, y: 0, width: 1, height: 1 }));

  const labels = planLabels(part);
  const points = labels.map((label) => ({ x: label.x / part.width, y: label.y / part.height }));
  let region = points.length >= 2 ? await findDrawing(sheet, points) : null;
  if (!region) {
    const picture = pictureOn(part);
    const within = picture && (await findDrawing(await crop(sheet, picture), []));
    region = within
      ? {
          x: picture.x + within.x * picture.width,
          y: picture.y + within.y * picture.height,
          width: within.width * picture.width,
          height: within.height * picture.height,
        }
      : await findDrawing(sheet, []);
  }
  if (!region) {
    return null;
  }

  const bytes = await reader.renderPage(page.number, PLAN_SIDE, onPage(region));
  const { width, height } = await sharp(bytes).metadata();
  const rooms = toPlanRooms(labels, part, region);
  const outlines = await outlineRooms(bytes, rooms);
  return { bytes, width, height, rooms: rooms.map((room, index) => ({ ...room, polygon: outlines[index] })) };
}
