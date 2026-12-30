#!/usr/bin/env node

/**
 * Metadata-only audit for Next.js standalone output.
 *
 * The audit never opens a traced database, media file, settings document, or
 * credential file. It inspects only generated file names and NFT manifests,
 * then fails the build if mutable local data or repository-only material has
 * crossed into the server artifact.
 */
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultProjectRoot = path.resolve(scriptDir, "..");

const REQUIRED_STANDALONE_FILES = [
  "server.js",
  "node_modules/@prisma/client/default.js",
  "node_modules/.prisma/client/index.js",
  "node_modules/.prisma/client/schema.prisma",
];

function normalizeRelative(value) {
  return value.split(path.sep).join("/").replace(/^\.\//, "");
}

export function isForbiddenProjectPath(relativePath) {
  const relative = normalizeRelative(relativePath);
  if (!relative || relative === ".") return false;

  // Keep this predicate at least as strict as standaloneBoundaryExcludes in
  // next.config.ts. The tracer patterns deliberately treat every suffix after
  // `.env`, `dev.db`, or a nested Prisma `.db` basename as sensitive.
  if (/^\.env[^/]*$/.test(relative)) return true;
  if (/^[^/]*\.db[^/]*$/.test(relative)) return true;
  if (/^prisma\/.*\.db[^/]*$/.test(relative)) return true;
  if (/^settings(?:\/|$)/.test(relative)) return true;
  if (/^(?:public\/uploads|public\/videos|backups|runtime|database|var)(?:\/|$)/.test(relative)) return true;

  if (/^(?:\.agents|\.cursor|\.docs4agents|\.gemini|docs|openspec|tests)(?:\/|$)/.test(relative)) {
    return true;
  }
  if (/^(?:src|desktop|scripts)\/.*\.test\.[^/]+$/.test(relative)) return true;
  return /^(?:AGENTS|CLAUDE|GEMINI)\.md$/.test(relative)
    || /^README[^/]*\.md$/.test(relative)
    || relative === "bugs.md"
    || relative === "open-bugs.md";
}

function escapesRoot(root, target) {
  const relative = path.relative(root, target);
  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

function inspectArtifactTree(
  artifactRoot,
  current = artifactRoot,
  relative = "",
  output = { files: [], failures: [] },
) {
  if (!existsSync(current)) return output;
  const files = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const childRelative = relative ? path.join(relative, entry.name) : entry.name;
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        const resolved = realpathSync(absolute);
        if (escapesRoot(artifactRoot, resolved)) {
          output.failures.push(`standalone link escapes artifact: ${normalizeRelative(childRelative)}`);
        } else {
          const resolvedRelative = path.relative(artifactRoot, resolved);
          if (isForbiddenProjectPath(resolvedRelative)) {
            output.failures.push(`standalone link targets forbidden path: ${normalizeRelative(childRelative)}`);
          }
        }
      } catch {
        output.failures.push(`standalone link is broken: ${normalizeRelative(childRelative)}`);
      }
    } else if (entry.isDirectory()) {
      inspectArtifactTree(artifactRoot, absolute, childRelative, output);
    } else if (entry.isFile()) {
      files.push(childRelative);
    }
  }
  output.files.push(...files);
  return output;
}

function collectNftFilesRecursively(root) {
  if (!existsSync(root)) return [];
  const output = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) output.push(...collectNftFilesRecursively(absolute));
    else if (entry.isFile() && entry.name.endsWith(".nft.json")) output.push(absolute);
  }
  return output;
}

function collectProductionNftFiles(distDir) {
  if (!existsSync(distDir)) return [];
  const rootManifests = readdirSync(distDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".nft.json"))
    .map((entry) => path.join(distDir, entry.name));
  return [...rootManifests, ...collectNftFilesRecursively(path.join(distDir, "server"))];
}

function hasPrismaEngine(files) {
  return files.some((relative) => (
    /^node_modules\/\.prisma\/client\/(?:lib)?query_engine[^/]*\.(?:node|dll)$/.test(
      normalizeRelative(relative),
    )
  ));
}

export function auditStandaloneBoundary({
  projectRoot = defaultProjectRoot,
  distDir = path.join(projectRoot, ".next"),
  standaloneDir = path.join(distDir, "standalone"),
} = {}) {
  const failures = [];
  const nftFiles = collectProductionNftFiles(distDir);
  const instrumentationManifest = path.join(distDir, "server", "instrumentation.js.nft.json");
  let nftEntries = 0;

  if (nftFiles.length === 0) failures.push("production NFT manifests missing");
  if (!nftFiles.includes(instrumentationManifest)) {
    failures.push("required production NFT manifest missing: server/instrumentation.js.nft.json");
  }

  for (const nftFile of nftFiles) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(nftFile, "utf8"));
    } catch {
      failures.push(`invalid NFT manifest: ${normalizeRelative(path.relative(projectRoot, nftFile))}`);
      continue;
    }
    if (!Array.isArray(parsed.files)) {
      failures.push(`NFT manifest has no files array: ${normalizeRelative(path.relative(projectRoot, nftFile))}`);
      continue;
    }
    nftEntries += parsed.files.length;
    for (const traced of parsed.files) {
      if (typeof traced !== "string") continue;
      const absolute = path.resolve(path.dirname(nftFile), traced);
      const relative = path.relative(projectRoot, absolute);
      if (escapesRoot(projectRoot, absolute)) {
        failures.push(
          `trace escapes project root: ${normalizeRelative(traced)} in ${normalizeRelative(path.relative(projectRoot, nftFile))}`,
        );
      } else if (isForbiddenProjectPath(relative)) {
        failures.push(
          `forbidden trace ${normalizeRelative(relative)} in ${normalizeRelative(path.relative(projectRoot, nftFile))}`,
        );
      }
    }
  }

  if (!existsSync(standaloneDir) || !statSync(standaloneDir).isDirectory()) {
    failures.push(`standalone directory missing: ${normalizeRelative(path.relative(projectRoot, standaloneDir))}`);
  }

  const inspected = inspectArtifactTree(standaloneDir);
  const standaloneFiles = inspected.files;
  failures.push(...inspected.failures);
  for (const relative of standaloneFiles) {
    if (isForbiddenProjectPath(relative)) {
      failures.push(`forbidden standalone file: ${normalizeRelative(relative)}`);
    }
  }
  for (const required of REQUIRED_STANDALONE_FILES) {
    if (!existsSync(path.join(standaloneDir, ...required.split("/")))) {
      failures.push(`required standalone runtime file missing: ${required}`);
    }
  }
  if (!hasPrismaEngine(standaloneFiles)) {
    failures.push("required standalone Prisma query engine missing");
  }

  return {
    ok: failures.length === 0,
    failures: [...new Set(failures)].sort(),
    nftFiles: nftFiles.length,
    nftEntries,
    standaloneFiles: standaloneFiles.length,
  };
}

function isDirectExecution() {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isDirectExecution()) {
  const result = auditStandaloneBoundary();
  if (!result.ok) {
    for (const failure of result.failures) {
      console.error(`[standalone-boundary] ERROR: ${failure}`);
    }
    process.exit(1);
  }
  console.log(
    `[standalone-boundary] PASS: ${result.nftFiles} manifests / ${result.nftEntries} entries; `
      + `${result.standaloneFiles} standalone files; no local data or repository-only material`,
  );
}
