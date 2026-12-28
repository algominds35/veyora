export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".csv",
  ".xlsx",
  ".glb",
  ".gltf",
] as const;

export type AcceptedExtension = (typeof ACCEPTED_EXTENSIONS)[number];

export type UploadKind =
  | "brochure"
  | "image"
  | "floor_plan"
  | "inventory"
  | "logo"
  | "panorama"
  | "model_3d"
  | "other";

export type ValidatedUpload = {
  originalFilename: string;
  extension: AcceptedExtension;
  mimeType: string;
  byteSize: number;
  kind: string;
  checksumSha256: string;
};

export class UploadValidationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "UploadValidationError";
    this.code = code;
  }
}

const SIZE_LIMITS: Record<string, number> = {
  ".pdf": 100 * 1024 * 1024,
  ".jpg": 20 * 1024 * 1024,
  ".jpeg": 20 * 1024 * 1024,
  ".png": 20 * 1024 * 1024,
  ".webp": 20 * 1024 * 1024,
  ".csv": 10 * 1024 * 1024,
  ".xlsx": 10 * 1024 * 1024,
  ".glb": 80 * 1024 * 1024,
  ".gltf": 20 * 1024 * 1024,
};

export const MAX_UPLOAD_BYTES = Math.max(...Object.values(SIZE_LIMITS));

const MIME_BY_EXTENSION: Record<AcceptedExtension, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".csv": "text/csv",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
};

export function sanitizeFilename(filename: string): string {
  const base = filename.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, "_").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new UploadValidationError("INVALID_FILENAME", "The file name is not allowed.");
  }
  return cleaned.slice(0, 180);
}

export function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index >= 0 ? filename.slice(index).toLowerCase() : "";
}

export function isAcceptedExtension(extension: string): extension is AcceptedExtension {
  return (ACCEPTED_EXTENSIONS as readonly string[]).includes(extension);
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

export function detectMimeType(extension: AcceptedExtension, bytes: Uint8Array): string {
  if (bytes.byteLength < 4) {
    throw new UploadValidationError("EMPTY_FILE", "The file is empty or too small to validate.");
  }

  if (extension === ".pdf") {
    if (ascii(bytes, 0, 4) !== "%PDF") {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid PDF.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    if (!startsWith(bytes, [0xff, 0xd8, 0xff])) {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid JPEG image.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".png") {
    if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid PNG image.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".webp") {
    if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid WebP image.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".xlsx") {
    if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && !startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])) {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid XLSX workbook.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".glb") {
    if (ascii(bytes, 0, 4) !== "glTF") {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid GLB model.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".gltf") {
    const text = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.byteLength, 2048))).trim();
    if (!text.startsWith("{") || !text.includes("\"asset\"")) {
      throw new UploadValidationError("TYPE_MISMATCH", "The file is not a valid glTF document.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  if (extension === ".csv") {
    if (bytes.includes(0)) {
      throw new UploadValidationError("TYPE_MISMATCH", "The CSV file contains binary data.");
    }
    return MIME_BY_EXTENSION[extension];
  }

  throw new UploadValidationError("UNSUPPORTED_TYPE", "This file type is not accepted.");
}

export function classifyUpload(extension: AcceptedExtension, filename: string): string {
  const lower = filename.toLowerCase();
  if (extension === ".glb" || extension === ".gltf") {
    return "model_3d";
  }
  if (extension === ".csv" || extension === ".xlsx") {
    return "inventory";
  }
  if (extension === ".pdf") {
    return lower.includes("plan") ? "floor_plan" : "brochure";
  }
  if (lower.includes("logo")) {
    return "logo";
  }
  if (lower.includes("pano") || lower.includes("360")) {
    return "panorama";
  }
  if (lower.includes("plan")) {
    return "floor_plan";
  }
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(extension)) {
    return "image";
  }
  return "other";
}

export function maxBytesFor(extension: AcceptedExtension): number {
  return SIZE_LIMITS[extension] ?? 10 * 1024 * 1024;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

export async function validateUpload(filename: string, bytes: Uint8Array): Promise<ValidatedUpload> {
  const originalFilename = sanitizeFilename(filename);
  const extension = extensionOf(originalFilename);
  if (!isAcceptedExtension(extension)) {
    throw new UploadValidationError(
      "UNSUPPORTED_TYPE",
      "Accepted files are PDF, JPG, PNG, WebP, CSV, XLSX, GLB, and glTF.",
    );
  }

  if (bytes.byteLength === 0) {
    throw new UploadValidationError("EMPTY_FILE", "The file is empty.");
  }

  const limit = maxBytesFor(extension);
  if (bytes.byteLength > limit) {
    throw new UploadValidationError(
      "FILE_TOO_LARGE",
      `This file exceeds the ${Math.round(limit / (1024 * 1024))} MB limit.`,
    );
  }

  const mimeType = detectMimeType(extension, bytes);
  return {
    originalFilename,
    extension,
    mimeType,
    byteSize: bytes.byteLength,
    kind: classifyUpload(extension, originalFilename),
    checksumSha256: await sha256Hex(bytes),
  };
}

export function isImageMime(mimeType: string): boolean {
  return mimeType === "image/jpeg" || mimeType === "image/png" || mimeType === "image/webp";
}
