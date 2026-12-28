import sharp from "sharp";
import type { Segment } from "../pdf/layout";
import { modelDirectory, modelFile } from "./model-files";

/** Text found in a picture. Positions are fractions of the picture. */
export type WrittenText = Segment & { confidence: number };

export type TextReader = {
  read(picture: Uint8Array): Promise<WrittenText[]>;
};

/** Tesseract's own reading data (Apache 2.0). It runs on this server and sends nothing out. */
const LANGUAGE = {
  url: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
  sha256: "5dc5d8d640a212c9d6184921ba103b186f50e0fed9ee716c53e6b312b400d747",
  filename: "eng.traineddata",
};
const WORKERS = 2;
const LONGEST = 2000;

async function createReader(): Promise<TextReader> {
  await modelFile(LANGUAGE);
  const { createScheduler, createWorker, PSM } = await import("tesseract.js");
  const scheduler = createScheduler();
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      const worker = await createWorker("eng", 1, { langPath: modelDirectory(), cachePath: modelDirectory(), gzip: false });
      // Names stand on their own all over a plan, so there are no paragraphs to look for.
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      scheduler.addWorker(worker);
    }),
  );
  return {
    async read(picture) {
      const { data: png, info } = await sharp(picture)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({ width: LONGEST, height: LONGEST, fit: "inside" })
        .greyscale()
        .png({ compressionLevel: 1 })
        .toBuffer({ resolveWithObject: true });
      const { data } = await scheduler.addJob("recognize", png, {}, { blocks: true, text: false });
      const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
      return lines.flatMap(({ words }) => {
        // Names in neighbouring rooms can sit at the same height, and are then returned as one line.
        const groups: Array<typeof words> = [];
        for (const word of words.filter(({ text }) => text.trim())) {
          const previous = groups.at(-1)?.at(-1);
          const height = word.bbox.y1 - word.bbox.y0;
          if (previous && word.bbox.x0 - previous.bbox.x1 < height * 1.6) {
            groups.at(-1)!.push(word);
          } else {
            groups.push([word]);
          }
        }
        return groups.map((group): WrittenText => {
          const [left, top] = [Math.min(...group.map(({ bbox }) => bbox.x0)), Math.min(...group.map(({ bbox }) => bbox.y0))];
          const [right, bottom] = [Math.max(...group.map(({ bbox }) => bbox.x1)), Math.max(...group.map(({ bbox }) => bbox.y1))];
          return {
            text: group.map(({ text }) => text).join(" "),
            x: left / info.width,
            y: top / info.height,
            width: (right - left) / info.width,
            height: (bottom - top) / info.height,
            confidence: group.reduce((sum, { confidence }) => sum + confidence, 0) / group.length,
          };
        });
      });
    },
  };
}

const shared = globalThis as typeof globalThis & { veyoraTextReader?: Promise<TextReader> };

/** Null when it is switched off or cannot be started; plans drawn as pictures then list their rooms without marking them. */
export async function textReader(): Promise<TextReader | null> {
  if (process.env.VEYORA_PICTURE_RECOGNITION === "off") {
    return null;
  }
  shared.veyoraTextReader ??= createReader();
  try {
    return await shared.veyoraTextReader;
  } catch (error) {
    console.error("Reading text in pictures is not available", error);
    shared.veyoraTextReader = undefined;
    return null;
  }
}
