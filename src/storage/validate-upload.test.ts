import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UploadValidationError, sanitizeFilename, validateUpload } from "./validate-upload";

const jpegBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const pdfBytes = new TextEncoder().encode("%PDF-1.4 demo");
const exeBytes = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]);

describe("upload validation", () => {
  it("accepts a JPEG whose bytes match the extension", async () => {
    const result = await validateUpload("harbour-exterior.jpg", jpegBytes);
    assert.equal(result.mimeType, "image/jpeg");
    assert.equal(result.kind, "image");
    assert.equal(result.originalFilename, "harbour-exterior.jpg");
  });

  it("accepts a PDF brochure", async () => {
    const result = await validateUpload("development-brochure.pdf", pdfBytes);
    assert.equal(result.mimeType, "application/pdf");
    assert.equal(result.kind, "brochure");
  });

  it("rejects a renamed executable", async () => {
    await assert.rejects(() => validateUpload("render.jpg", exeBytes), UploadValidationError);
  });

  it("strips path segments from file names", () => {
    assert.equal(sanitizeFilename("../../secret/plan.png"), "plan.png");
  });
});
