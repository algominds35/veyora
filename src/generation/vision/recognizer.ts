import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { InferenceSession, Tensor } from "onnxruntime-web";
import { dataDirectory } from "@/persistence/paths";
import { likelihoodsOf, recognize, type Recognition } from "./subjects";

export type PictureRecognizer = {
  /** What a picture shows, or null when that is not clear. */
  recognize(picture: Uint8Array): Promise<Recognition | null>;
};

/** CLIP ViT-B/32 by OpenAI (MIT), the half that reads pictures. It runs on this server and sends nothing out. */
const MODEL = {
  url: "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_quantized.onnx",
  sha256: "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
  filename: "clip-vit-base-patch32-vision.onnx",
};
const SIDE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const DEVIATION = [0.26862954, 0.26130258, 0.27577711];

const isIntact = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex") === MODEL.sha256;

/** The model is 89 MB, so it is fetched once and kept beside the other data. */
async function loadModel(): Promise<Uint8Array> {
  const directory = path.join(dataDirectory(), "models");
  const file = path.join(directory, MODEL.filename);
  const stored = await readFile(file).catch(() => null);
  if (stored && isIntact(stored)) {
    return stored;
  }
  const response = await fetch(MODEL.url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) {
    throw new Error(`The picture model could not be fetched (${response.status}).`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!isIntact(bytes)) {
    throw new Error("The picture model did not match its checksum.");
  }
  await mkdir(directory, { recursive: true });
  const partial = `${file}.${process.pid}`;
  await writeFile(partial, bytes);
  await rename(partial, file);
  return bytes;
}

async function createRecognizer(): Promise<PictureRecognizer> {
  const ort = await import("onnxruntime-web");
  // More threads were slower than one in measurements, and leave less for everyone else.
  ort.env.wasm.numThreads = 1;
  const session: InferenceSession = await ort.InferenceSession.create(await loadModel());
  return {
    async recognize(picture) {
      const pixels = await sharp(picture)
        .rotate()
        .flatten({ background: "#ffffff" })
        .toColourspace("srgb")
        .resize(SIDE, SIDE, { fit: "cover", kernel: "cubic" })
        .removeAlpha()
        .raw()
        .toBuffer();
      const area = SIDE * SIDE;
      const input = new Float32Array(3 * area);
      for (let index = 0; index < area; index += 1) {
        for (let channel = 0; channel < 3; channel += 1) {
          input[channel * area + index] = (pixels[index * 3 + channel]! / 255 - MEAN[channel]!) / DEVIATION[channel]!;
        }
      }
      const results = await session.run({ pixel_values: new ort.Tensor("float32", input, [1, 3, SIDE, SIDE]) });
      return recognize(likelihoodsOf((results.image_embeds as Tensor).data as Float32Array));
    },
  };
}

const shared = globalThis as typeof globalThis & { veyoraRecognizer?: Promise<PictureRecognizer> };

/** Null when the model is switched off or cannot be fetched; captions and file names are then all there is. */
export async function pictureRecognizer(): Promise<PictureRecognizer | null> {
  if (process.env.VEYORA_PICTURE_RECOGNITION === "off") {
    return null;
  }
  shared.veyoraRecognizer ??= createRecognizer();
  try {
    return await shared.veyoraRecognizer;
  } catch (error) {
    console.error("Picture recognition is not available", error);
    shared.veyoraRecognizer = undefined;
    return null;
  }
}
