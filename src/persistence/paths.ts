import path from "node:path";

export function dataDirectory(): string {
  return process.env.VEYORA_DATA_DIR?.trim() || path.join(process.cwd(), ".data");
}

export function storeFilePath(): string {
  return path.join(dataDirectory(), "veyora-store.json");
}

export function assetsDirectory(): string {
  return path.join(dataDirectory(), "assets");
}

export function sessionSecretPath(): string {
  return path.join(dataDirectory(), "session-secret");
}
