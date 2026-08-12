#!/usr/bin/env node
/**
 * Cross-platform, non-publishing audit for a generated Desktop standalone
 * staging directory. This is deliberately independent of a specific Prisma
 * engine filename so the same check can run on macOS arm64 and Windows x64.
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.argv[2] && path.resolve(process.argv[2]);
if (!root || !existsSync(root)) {
  console.error("usage: node scripts/desktop-package-audit.mjs <staging-root>");
  process.exit(2);
}

const required = [
  "server.js",
  ".next/static",
  "prisma/migrations",
  "node_modules/@prisma/client/default.js",
  "node_modules/.prisma/client/index.js",
  "node_modules/.prisma/client/schema.prisma",
  "runtime-manifest.json",
];
const failures = [];
for (const relative of required) {
  const target = path.join(root, ...relative.split("/"));
  if (!existsSync(target)) failures.push(`missing required asset: ${relative}`);
}

const prismaClientDir = path.join(root, "node_modules", ".prisma", "client");
if (
  existsSync(prismaClientDir)
  && !readdirSync(prismaClientDir).some((entry) => /^(?:lib)?query_engine.*\.(?:node|dll)$/.test(entry))
) {
  failures.push("missing required Prisma query engine");
}

const migrationsDir = path.join(root, "prisma", "migrations");
const migrationCount = existsSync(migrationsDir)
  ? readdirSync(migrationsDir, { withFileTypes: true }).filter((entry) => (
      entry.isDirectory()
      && existsSync(path.join(migrationsDir, entry.name, "migration.sql"))
    )).length
  : 0;
if (migrationCount === 0) failures.push("no bundled migration.sql files found");

const manifestPath = path.join(root, "runtime-manifest.json");
if (existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.schemaVersion !== 1 || manifest.build?.standalone !== true) {
      failures.push("runtime-manifest.json is not a standalone schemaVersion 1 manifest");
    }
    if (manifest.build?.migrationsBundled !== migrationCount) {
      failures.push(
        `runtime-manifest.json migrationsBundled mismatch: expected ${migrationCount}, got ${String(manifest.build?.migrationsBundled)}`,
      );
    }
  } catch {
    failures.push("runtime-manifest.json is not valid JSON");
  }
}

for (const forbidden of [
  "dev.db",
  "prisma/dev.db",
  "settings/secrets.json",
  "settings/settings.json",
]) {
  if (existsSync(path.join(root, ...forbidden.split("/")))) failures.push(`forbidden user-data asset present: ${forbidden}`);
}
for (const relative of ["public/uploads", "public/videos"]) {
  const directory = path.join(root, ...relative.split("/"));
  if (!existsSync(directory)) continue;
  const unexpected = readdirSync(directory).filter((entry) => entry !== ".gitkeep");
  if (unexpected.length > 0) failures.push(`user media copied into ${relative}: ${unexpected.join(", ")}`);
}

function escapesRoot(target) {
  const relative = path.relative(root, target);
  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

let fileCount = 0;
function inspectTree(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        if (escapesRoot(realpathSync(target))) {
          failures.push(`package link escapes staging root: ${path.relative(root, target)}`);
        }
      } catch {
        failures.push(`package link is broken: ${path.relative(root, target)}`);
      }
    } else if (entry.isDirectory()) {
      inspectTree(target);
    } else if (entry.isFile()) {
      fileCount += 1;
    }
  }
}
inspectTree(root);

if (failures.length > 0) {
  for (const failure of failures) console.error(`[desktop-package-audit] ERROR: ${failure}`);
  process.exit(1);
}
console.log(`[desktop-package-audit] PASS: ${fileCount} files, no traced user data`);
