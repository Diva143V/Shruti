export type MagicFileKind = "pdf" | "png" | "jpeg" | "webp";

export interface DetectedFileFormat {
  kind: MagicFileKind;
  ext: "pdf" | "png" | "jpg" | "webp";
  mime: "application/pdf" | "image/png" | "image/jpeg" | "image/webp";
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function isValidJpegStart(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return false;
  const marker = bytes[3];
  return (
    (marker >= 0xe0 && marker <= 0xef) ||
    marker === 0xdb ||
    (marker >= 0xc0 && marker <= 0xc4) ||
    marker === 0xdd ||
    marker === 0xfe
  );
}

function isValidWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

function isValidPng(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIG.length) return false;
  for (let i = 0; i < PNG_SIG.length; i += 1) {
    if (bytes[i] !== PNG_SIG[i]) return false;
  }
  return true;
}

function isValidPdf(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const headerLen = Math.min(bytes.length, 1024);
  for (let i = 0; i <= headerLen - 8; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d && // -
      (bytes[i + 5] === 0x31 || bytes[i + 5] === 0x32) && // 1 or 2
      bytes[i + 6] === 0x2e && // .
      bytes[i + 7] >= 0x30 &&
      bytes[i + 7] <= 0x39 // 0-9
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects file magic bytes (never trusting extensions or Content-Type headers).
 */
export function detectFileFormat(bytes: Uint8Array): DetectedFileFormat | null {
  if (bytes.length === 0) return null;
  if (isValidPng(bytes)) return { kind: "png", ext: "png", mime: "image/png" };
  if (isValidJpegStart(bytes)) return { kind: "jpeg", ext: "jpg", mime: "image/jpeg" };
  if (isValidWebp(bytes)) return { kind: "webp", ext: "webp", mime: "image/webp" };
  if (isValidPdf(bytes)) return { kind: "pdf", ext: "pdf", mime: "application/pdf" };
  return null;
}

export function validateMagicBytes(
  bytes: Uint8Array,
  expected: MagicFileKind | readonly MagicFileKind[]
): boolean {
  const detected = detectFileFormat(bytes);
  if (!detected) return false;
  const allowed = Array.isArray(expected) ? expected : [expected];
  return allowed.includes(detected.kind);
}
