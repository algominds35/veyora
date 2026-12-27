import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { assetsDirectory } from "@/persistence/paths";

export function localAssetPath(
  organizationId: string,
  developmentId: string,
  assetId: string,
  extension: string,
): string {
  return path.join(assetsDirectory(), organizationId, developmentId, assetId, `original${extension}`);
}

export async function writeLocalAsset(storagePath: string, bytes: Uint8Array): Promise<void> {
  await mkdir(path.dirname(storagePath), { recursive: true });
  await writeFile(storagePath, bytes);
}

export async function readLocalAsset(storagePath: string): Promise<Uint8Array | null> {
  try {
    const buffer = await readFile(storagePath);
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}
