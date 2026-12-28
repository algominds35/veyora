import path from "node:path";
import sharp from "sharp";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { isBroken, joinRuns, repairText, type Box, type PageLayout, type PagePicture, type Segment } from "./layout";
import { JOINED, joinPictures } from "./pictures";

const MODULE_DIRECTORY = path.join(process.cwd(), "node_modules/pdfjs-dist");
/** Larger pictures than this add download time and nothing a buyer can see. */
const MAX_IMAGE_SIDE = 3200;
const RENDERED_IMAGE_SIDE = 2600;
/** Pages are measured as if their longest side were at most this many points, whatever they were designed at. */
const MAX_PAGE_SIDE = 1200;
const WHOLE: Box = { x: 0, y: 0, width: 1, height: 1 };

export type PdfReader = {
  pageCount: number;
  readPage(pageNumber: number): Promise<PageLayout>;
  /** The embedded picture at its original resolution, or as it is drawn on the page when that is not possible. */
  extractImage(pageNumber: number, image: PagePicture): Promise<Buffer | null>;
  /** Draws the page, or one part of it given in fractions of the page, as a PNG with this longest side. */
  renderPage(pageNumber: number, longestSide: number, part?: Box): Promise<Buffer>;
  close(): Promise<void>;
};

type Matrix = [number, number, number, number, number, number];

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function boxOf(matrix: Matrix, viewport: Matrix): Box {
  const [a, b, c, d, e, f] = multiply(viewport, matrix);
  const xs = [e, e + a, e + c, e + a + c];
  const ys = [f, f + b, f + d, f + b + d];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

type DecodedImage = {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
};

async function encodeImage(image: DecodedImage, kinds: { rgb: number; rgba: number }) {
  const channels = image.kind === kinds.rgb ? 3 : image.kind === kinds.rgba ? 4 : null;
  if (!channels || !image.data) {
    return null;
  }
  return sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength), {
    raw: { width: image.width, height: image.height, channels },
  })
    .flatten({ background: "#ffffff" })
    .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

/** Different words in the same place cannot both be meant to be read. */
function hasOverlaps(runs: Segment[]): boolean {
  return runs.some((run, index) =>
    runs.slice(index + 1).some((other) => {
      const width = Math.min(run.x + run.width, other.x + other.width) - Math.max(run.x, other.x);
      const height = Math.min(run.y + run.height, other.y + other.height) - Math.max(run.y, other.y);
      const smaller = Math.min(run.width * run.height, other.width * other.height);
      return width > 0 && height > 0 && run.text !== other.text && width * height > smaller * 0.6;
    }),
  );
}

export async function openPdf(bytes: Uint8Array): Promise<PdfReader> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { OPS, ImageKind } = pdfjs;
  const textOperations = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
  const unitViewport = (page: PDFPageProxy) => {
    const { width, height } = page.getViewport({ scale: 1 });
    return page.getViewport({ scale: Math.min(1, MAX_PAGE_SIDE / Math.max(width, height)) });
  };
  const document: PDFDocumentProxy = await pdfjs.getDocument({
    data: bytes.slice(),
    standardFontDataUrl: `${MODULE_DIRECTORY}/standard_fonts/`,
    cMapUrl: `${MODULE_DIRECTORY}/cmaps/`,
    wasmUrl: `${MODULE_DIRECTORY}/wasm/`,
    enableXfa: false,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;

  async function findImages(page: PDFPageProxy, viewport: Matrix, size: { width: number; height: number }) {
    const operators = await page.getOperatorList();
    const images: Array<PagePicture & { pixels: number }> = [];
    const stack: Matrix[] = [];
    let current: Matrix = [1, 0, 0, 1, 0, 0];
    operators.fnArray.forEach((operation, index) => {
      const args = operators.argsArray[index] as unknown[];
      if (operation === OPS.save) {
        stack.push(current);
      } else if (operation === OPS.restore) {
        current = stack.pop() ?? current;
      } else if (operation === OPS.transform) {
        current = multiply(current, args as Matrix);
      } else if (operation === OPS.paintFormXObjectBegin) {
        stack.push(current);
        if (Array.isArray(args[0])) {
          current = multiply(current, args[0] as Matrix);
        }
      } else if (operation === OPS.paintFormXObjectEnd) {
        current = stack.pop() ?? current;
      } else if (operation === OPS.paintImageXObject) {
        const [id, width] = args as [string, number];
        if (!images.some((image) => image.id === id)) {
          images.push({ id, box: boxOf(current, viewport), pixels: width });
        }
      }
    });
    return joinPictures(images, size);
  }

  async function draw(pageNumber: number, longestSide: number, { withoutText = false, part = WHOLE }: { withoutText?: boolean; part?: Box } = {}) {
    const page = await document.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const [width, height] = [base.width * part.width, base.height * part.height];
    const scale = longestSide / Math.max(width, height);
    const viewport = page.getViewport({ scale, offsetX: -part.x * base.width * scale, offsetY: -part.y * base.height * scale });
    const { createCanvas } = await import("@napi-rs/canvas");
    const canvas = createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: canvas.getContext("2d") as unknown as CanvasRenderingContext2D,
      viewport,
      operationsFilter: withoutText ? (index, operators) => !textOperations.has(operators.fnArray[index]) : undefined,
    }).promise;
    return canvas;
  }

  /**
   * Design software leaves text in the file that is clipped away or covered. Drawing the page once with
   * and once without its text shows which runs a reader can actually see.
   */
  async function visibleRuns(pageNumber: number, width: number, runs: Segment[]): Promise<Segment[]> {
    const [withText, without] = [await draw(pageNumber, MAX_PAGE_SIDE), await draw(pageNumber, MAX_PAGE_SIDE, { withoutText: true })];
    const scale = withText.width / width;
    return runs.filter((run) => {
      const x = Math.max(0, Math.floor(run.x * scale));
      const y = Math.max(0, Math.floor(run.y * scale));
      const w = Math.min(withText.width - x, Math.ceil(run.width * scale));
      const h = Math.min(withText.height - y, Math.ceil(run.height * scale));
      if (w < 1 || h < 1) {
        return false;
      }
      const [seen, behind] = [withText, without].map((canvas) => canvas.getContext("2d").getImageData(x, y, w, h).data);
      // Text drawn over a hidden run changes one part of its place; the run itself would change all of it.
      const slices = new Uint32Array(Math.max(1, Math.min(8, run.text.trim().length)));
      for (let index = 0; index < seen!.length; index += 4) {
        const difference = Math.abs(seen![index]! - behind![index]!) + Math.abs(seen![index + 1]! - behind![index + 1]!);
        if (difference > 24) {
          slices[Math.floor((((index / 4) % w) / w) * slices.length)]! += 1;
        }
      }
      const enough = Math.max(1, (w * h * 0.03) / slices.length);
      return slices.filter((count) => count >= enough).length >= slices.length * 0.7;
    });
  }

  return {
    pageCount: document.numPages,

    async readPage(pageNumber) {
      const page = await document.getPage(pageNumber);
      const viewport = unitViewport(page);
      const content = await page.getTextContent();
      const runs: Segment[] = content.items.flatMap((item) => {
        if (!("str" in item) || !item.str) {
          return [];
        }
        const [x, baseline] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        const size = (Math.hypot(item.transform[2], item.transform[3]) || item.height) * viewport.scale;
        return [{ text: item.str, x: x!, y: baseline! - size * 0.8, width: item.width * viewport.scale, height: size }];
      });
      // These are signs that text was left behind under the page.
      const outside = (run: Segment) =>
        run.x < -2 || run.y < -2 || run.x > viewport.width || run.y + run.height > viewport.height + 2;
      const written = runs.filter((run) => run.text.trim());
      const visible = written.some((run) => outside(run) || isBroken(run.text)) || hasOverlaps(written)
        ? await visibleRuns(pageNumber, viewport.width, runs)
        : runs;
      return {
        number: pageNumber,
        width: viewport.width,
        height: viewport.height,
        segments: repairText(joinRuns(visible), visible === runs ? [] : joinRuns(runs)),
        images: await findImages(page, viewport.transform as Matrix, viewport),
      };
    },

    async extractImage(pageNumber, { id, box }) {
      const page = await document.getPage(pageNumber);
      const image = id.startsWith(JOINED)
        ? null
        : await new Promise<DecodedImage | null>((resolve) => {
            const timer = setTimeout(() => resolve(null), 15_000);
            (id.startsWith("g_") ? page.commonObjs : page.objs).get(id, (value: DecodedImage | null) => {
              clearTimeout(timer);
              resolve(value);
            });
          });
      const encoded = image && (await encodeImage(image, { rgb: ImageKind.RGB_24BPP, rgba: ImageKind.RGBA_32BPP }));
      if (encoded) {
        return encoded;
      }
      const canvas = await draw(pageNumber, RENDERED_IMAGE_SIDE, { withoutText: true });
      const scale = canvas.width / unitViewport(page).width;
      const left = Math.max(0, Math.round(box.x * scale));
      const top = Math.max(0, Math.round(box.y * scale));
      const width = Math.min(canvas.width, Math.round((box.x + box.width) * scale)) - left;
      const height = Math.min(canvas.height, Math.round((box.y + box.height) * scale)) - top;
      return width < 2 || height < 2
        ? null
        : sharp(await canvas.encode("png")).extract({ left, top, width, height }).flatten({ background: "#ffffff" }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    },

    async renderPage(pageNumber, longestSide, part) {
      return (await draw(pageNumber, longestSide, { part })).encode("png");
    },

    async close() {
      await document.loadingTask.destroy();
    },
  };
}
