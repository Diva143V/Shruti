import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const srcDir = resolve(rootDir, "apps/api/src/db/migrations");
const destDir = resolve(rootDir, "apps/api/dist/db/migrations");

mkdirSync(destDir, { recursive: true });
cpSync(srcDir, destDir, { recursive: true });
console.log("Copied SQL migrations to apps/api/dist/db/migrations");
