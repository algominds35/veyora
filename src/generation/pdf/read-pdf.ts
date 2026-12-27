import path from "node:path";
import sharp from "sharp";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { joinRuns, type Box, type PageLayout, type Segment } from "./layout";

const MODULE_DIRECTORY = path.join(process.cwd(), "node_modules/pdfjs-dist");
const MIN_IMAGE_WIDTH = 480;
const MIN_PAGE_SHARE = 0.08;

export type PdfReader = {
  pageCount: number;
  readPage(pageNumber: number): Promise<PageLayout>;
  /** The embedded picture at its original resolution, or null when it cannot be decoded. */
  extractImage(pageNumber: number, imageId: string): Promise<Buffer | null>;
  renderPage(pageNumber: number, longestSide: number): Promise<Buffer>;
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
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

export async function openPdf(bytes: Uint8Array): Promise<PdfReader> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { OPS, ImageKind } = pdfjs;
  const document: PDFDocumentProxy = await pdfjs.getDocument({
    data: bytes.slice(),
    standardFontDataUrl: `${MODULE_DIRECTORY}/standard_fonts/`,
    cMapUrl: `${MODULE_DIRECTORY}/cmaps/`,
    wasmUrl: `${MODULE_DIRECTORY}/wasm/`,
    enableXfa: false,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;

  async function findImages(page: PDFPageProxy, viewport: Matrix, pageArea: number) {
    const operators = await page.getOperatorList();
    const images: PageLayout["images"] = [];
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
        const box = boxOf(current, viewport);
        const largeEnough = width >= MIN_IMAGE_WIDTH && box.width * box.height >= pageArea * MIN_PAGE_SHARE;
        if (largeEnough && !images.some((image) => image.id === id)) {
          images.push({ id, box });
        }
      }
    });
    return images;
  }

  return {
    pageCount: document.numPages,

    async readPage(pageNumber) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const runs: Segment[] = content.items.flatMap((item) => {
        if (!("str" in item) || !item.str) {
          return [];
        }
        const [x, baseline] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        const size = Math.hypot(item.transform[2], item.transform[3]) || item.height;
        return [{ text: item.str, x: x!, y: baseline! - size * 0.8, width: item.width, height: size }];
      });
      return {
        number: pageNumber,
        width: viewport.width,
        height: viewport.height,
        segments: joinRuns(runs),
        images: await findImages(page, viewport.transform as Matrix, viewport.width * viewport.height),
      };
    },

    async extractImage(pageNumber, imageId) {
      const page = await document.getPage(pageNumber);
      const store = imageId.startsWith("g_") ? page.commonObjs : page.objs;
      const image = await new Promise<DecodedImage | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 15_000);
        store.get(imageId, (value: DecodedImage | null) => {
          clearTimeout(timer);
          resolve(value);
        });
      });
      return image
        ? encodeImage(image, { rgb: ImageKind.RGB_24BPP, rgba: ImageKind.RGBA_32BPP })
        : null;
    },

    async renderPage(pageNumber, longestSide) {
      const page = await document.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: longestSide / Math.max(base.width, base.height) });
      const { createCanvas } = await import("@napi-rs/canvas");
      const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        canvasContext: canvas.getContext("2d") as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;
      return canvas.toBuffer("image/png");
    },

    async close() {
      await document.loadingTask.destroy();
    },
  };
}
