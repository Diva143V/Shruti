import assert from "node:assert/strict";
import test from "node:test";
import { detectFileFormat, validateMagicBytes } from "./fileValidation.js";

test("fileValidation accepts valid PDF, PNG, JPEG, and WEBP magic signatures", () => {
  const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "ascii");
  const pdfWithPreamble = Buffer.concat([Buffer.alloc(16, 0x20), pdf]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const webp = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "latin1");

  assert.equal(detectFileFormat(pdf)?.kind, "pdf");
  assert.equal(validateMagicBytes(pdf, "pdf"), true);
  assert.equal(validateMagicBytes(pdfWithPreamble, "pdf"), true);
  assert.equal(detectFileFormat(png)?.mime, "image/png");
  assert.equal(validateMagicBytes(png, ["png", "jpeg"]), true);
  assert.equal(detectFileFormat(jpeg)?.ext, "jpg");
  assert.equal(validateMagicBytes(jpeg, "jpeg"), true);
  assert.equal(detectFileFormat(webp)?.mime, "image/webp");
  assert.equal(validateMagicBytes(webp, "webp"), true);
});

test("fileValidation rejects truncated, spoofed, and unrelated magic bytes", () => {
  const empty = Buffer.alloc(0);
  const fakePdfLateHeader = Buffer.concat([Buffer.alloc(1030, 0x41), Buffer.from("%PDF-1.7")]);
  const spoofedPdfMarker = Buffer.from("<html>%PDF-fake</html>", "utf8");
  const pdf2 = Buffer.from("%PDF-2.0\n", "ascii");
  const truncatedPng = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const htmlSpoof = Buffer.from("<html><body>not a pdf</body></html>", "utf8");
  const badJpegMarker = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const wavNotWebp = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "latin1");

  assert.equal(detectFileFormat(empty), null);
  assert.equal(validateMagicBytes(fakePdfLateHeader, "pdf"), false);
  assert.equal(validateMagicBytes(spoofedPdfMarker, "pdf"), false);
  assert.equal(validateMagicBytes(pdf2, "pdf"), true);
  assert.equal(validateMagicBytes(truncatedPng, "png"), false);
  assert.equal(validateMagicBytes(htmlSpoof, "pdf"), false);
  assert.equal(validateMagicBytes(badJpegMarker, "jpeg"), false);
  assert.equal(validateMagicBytes(wavNotWebp, "webp"), false);
  assert.equal(validateMagicBytes(Buffer.from("%PDF-1.4"), "png"), false);
});
