import type { MemoryAdapter } from "../errors.js";

export function createNoopAdapter(): MemoryAdapter {
  return {
    mode: "off",
    async retain() {},
    async recall() {
      return [];
    },
    async reflect() {
      return "";
    },
    async clear() {},
    async count() {
      return 0;
    },
  };
}
