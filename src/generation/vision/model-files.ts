import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { dataDirectory } from "@/persistence/paths";

export type RemoteFile = { url: string; sha256: string; filename: string };

export const modelDirectory = () => path.join(dataDirectory(), "models");

/** Models are large, so each is fetched once, checked, and kept beside the other data. */
export async function modelFile({ url, sha256, filename }: RemoteFile): Promise<Uint8Array> {
  const isIntact = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex") === sha256;
  const file = path.join(modelDirectory(), filename);
  const stored = await readFile(file).catch(() => null);
  if (stored && isIntact(stored)) {
    return stored;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) {
    throw new Error(`${filename} could not be fetched (${response.status}).`);
  }
  const received = new Uint8Array(await response.arrayBuffer());
  const bytes = url.endsWith(".gz") ? gunzipSync(received) : received;
  if (!isIntact(bytes)) {
    throw new Error(`${filename} did not match its checksum.`);
  }
  await mkdir(modelDirectory(), { recursive: true });
  const partial = `${file}.${process.pid}`;
  await writeFile(partial, bytes);
  await rename(partial, file);
  return bytes;
}
