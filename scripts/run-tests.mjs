import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const searchRoots = [join(rootDir, "apps"), join(rootDir, "packages")];
const ignoredDirs = new Set(["node_modules", "dist", "coverage", ".git"]);

function discoverTests(dir, found = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (ignoredDirs.has(entry.name)) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      discoverTests(fullPath, found);
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      found.push(relative(rootDir, fullPath).replaceAll("\\", "/"));
    }
  }
  return found;
}

const filters = process.argv.slice(2);
let testFiles = searchRoots.flatMap((dir) => discoverTests(dir)).sort();

if (filters.length > 0) {
  testFiles = testFiles.filter((file) => filters.some((filter) => file.includes(filter)));
}

if (testFiles.length === 0) {
  console.error("No test files found.");
  process.exit(1);
}

console.log(`Running ${testFiles.length} test file(s)...`);

const result = spawnSync(
  process.execPath,
  ["--conditions=development", "--import", "tsx", "--test", ...testFiles],
  { cwd: rootDir, stdio: "inherit" }
);

if (result.error) {
  console.error("Failed to run test runner:", result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
