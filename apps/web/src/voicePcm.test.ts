import assert from "node:assert/strict";
import test from "node:test";
import { mergePcm16Bytes } from "./voice.js";

test("mergePcm16Bytes preserves exact Int16 samples across odd-byte frame splits", () => {
  const original = new Int16Array([0, 1024, -2048, 32767, -32768, 42]);
  const bytes = new Uint8Array(original.buffer);

  // Split intentionally on odd offsets (3 bytes, 4 bytes, 1 byte, rest).
  const chunks = [
    bytes.slice(0, 3),
    bytes.slice(3, 7),
    bytes.slice(7, 8),
    bytes.slice(8),
  ];

  let pending: number | null = null;
  const decoded: number[] = [];
  for (const chunk of chunks) {
    const res = mergePcm16Bytes(pending, chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength));
    pending = res.pendingByte;
    for (let i = 0; i < res.samples.length; i += 1) {
      decoded.push(res.samples[i]);
    }
  }

  assert.equal(pending, null);
  assert.deepEqual(decoded, Array.from(original));
});
