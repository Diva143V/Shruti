import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["development", "import", "module", "default"],
  },
  test: {
    globals: false,
    environment: "node",
    include: [
      "apps/**/*.vitest.ts",
      "apps/**/*.vitest.tsx",
      "packages/**/*.vitest.ts",
    ],
    exclude: ["**/node_modules/**", "**/dist/**", "e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["apps/api/src/**/*.ts", "apps/web/src/**/*.{ts,tsx}", "packages/shared/src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.vitest.{ts,tsx}", "**/dist/**"],
    },
  },
});
