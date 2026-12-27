import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./apps/api/src/db/schema.ts",
  out: "./apps/api/src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.MEMORY_DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
