import type { Box, PagePicture } from "./layout";

/** Marks a picture that is made of several files and has to be taken from the drawn page. */
export const JOINED = "joined:";

const MIN_IMAGE_WIDTH = 480;
const MIN_PAGE_SHARE = 0.08;
const TOUCHING = 4;

type Placed = PagePicture & { pixels: number };

const near = (a: number, b: number) => Math.abs(a - b) <= TOUCHING;
const isStrip = ({ width, height }: Box) => Math.max(width / height, height / width) > 3;

/** Design software cuts one picture into strips. Whole pictures laid edge to edge stay apart. */
function continues(a: Box, b: Box): boolean {
  if (!isStrip(a) && !isStrip(b)) {
    return false;
  }
  const stacked = near(a.x, b.x) && near(a.width, b.width) && (near(a.y + a.height, b.y) || near(b.y + b.height, a.y));
  const beside = near(a.y, b.y) && near(a.height, b.height) && (near(a.x + a.width, b.x) || near(b.x + b.width, a.x));
  return stacked || beside;
}

function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

function covered(under: Box, over: Box): number {
  const width = Math.min(under.x + under.width, over.x + over.width) - Math.max(under.x, over.x);
  const height = Math.min(under.y + under.height, over.y + over.height) - Math.max(under.y, over.y);
  return width > 0 && height > 0 ? (width * height) / (under.width * under.height) : 0;
}

/** The pictures a reader sees on a page, in the order they are drawn. */
export function joinPictures(images: Placed[], page: { width: number; height: number }): PagePicture[] {
  const groups: Placed[][] = [];
  for (const image of images) {
    const group = groups.find((entries) => entries.some((entry) => continues(entry.box, image.box)));
    if (group) {
      group.push(image);
    } else {
      groups.push([image]);
    }
  }
  const pictures = groups
    .map((group): Placed => {
      const box = around(group.map((image) => image.box));
      return group.length === 1
        ? group[0]!
        : { id: `${JOINED}${group[0]!.id}`, box, pixels: Math.max(...group.map((image) => image.pixels)) };
    })
    .filter(({ box, pixels }) => pixels >= MIN_IMAGE_WIDTH && box.width * box.height >= page.width * page.height * MIN_PAGE_SHARE);
  return pictures
    .filter((picture, index) => !pictures.slice(index + 1).some((later) => covered(picture.box, later.box) > 0.85))
    .map(({ id, box }) => ({ id, box }));
}
