#!/usr/bin/env node

/**
 * Replace the narrow class of external links emitted by Next.js standalone
 * tracing with self-contained files/directories before boundary auditing.
 *
 * Next 16.3 preserves traced node_modules symlinks verbatim. On Windows an
 * absolute link is recreated as a junction, which can point from the generated
 * artifact back into the checkout. Only links beneath the generated
 * `.next/node_modules` alias directory are eligible. Targets must stay inside
 * the project or standalone dependency directory they originate from.
 */
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultProjectRoot = path.resolve(scriptDir, "..");

function isWithin(root, target, { allowRoot = true } = {}) {
  const relative = path.relative(root, target);
  if (!allowRoot && relative === "") return false;
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function collectLinks(root, current = root, output = []) {
  if (!existsSync(current)) return output;
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) output.push(absolute);
    else if (entry.isDirectory()) collectLinks(root, absolute, output);
  }
  return output;
}

function disposableSibling(target, label, index) {
  return path.join(
    path.dirname(target),
    `.${path.basename(target)}.${label}-${process.pid}-${Date.now()}-${index}`,
  );
}

function validateReachableSourceTree({ source, projectNodeModules, ancestry = new Set() }) {
  let resolved;
  try {
    resolved = realpathSync(source);
  } catch {
    throw new Error(`standalone link source contains a broken link: ${source}`);
  }
  if (!isWithin(projectNodeModules, resolved, { allowRoot: false })) {
    throw new Error(`standalone link source escapes project node_modules: ${source}`);
  }

  const info = statSync(resolved);
  if (!info.isDirectory()) return;
  if (ancestry.has(resolved)) {
    throw new Error(`standalone link source contains a directory link cycle: ${source}`);
  }

  const nextAncestry = new Set(ancestry);
  nextAncestry.add(resolved);
  for (const entry of readdirSync(resolved, { withFileTypes: true })) {
    validateReachableSourceTree({
      source: path.join(resolved, entry.name),
      projectNodeModules,
      ancestry: nextAncestry,
    });
  }
}

function materializeLink({ link, source, index }) {
  const temporary = disposableSibling(link, "materializing", index);
  const backup = disposableSibling(link, "link-backup", index);
  let linkMoved = false;
  try {
    const sourceInfo = lstatSync(source);
    cpSync(source, temporary, {
      recursive: sourceInfo.isDirectory(),
      dereference: true,
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
    });
    renameSync(link, backup);
    linkMoved = true;
    renameSync(temporary, link);
    rmSync(backup, { recursive: true, force: true });
  } catch (error) {
    rmSync(temporary, { recursive: true, force: true });
    if (linkMoved && existsSync(backup) && !existsSync(link)) renameSync(backup, link);
    throw error;
  } finally {
    if (existsSync(backup) && existsSync(link)) rmSync(backup, { recursive: true, force: true });
  }
}

export function materializeStandaloneLinks({
  projectRoot = defaultProjectRoot,
  standaloneRoot = path.join(projectRoot, ".next", "standalone"),
} = {}) {
  const resolvedProjectRoot = realpathSync(projectRoot);
  const projectNodeModules = realpathSync(path.join(resolvedProjectRoot, "node_modules"));
  const resolvedStandaloneRoot = realpathSync(standaloneRoot);
  const standaloneNodeModules = path.join(resolvedStandaloneRoot, "node_modules");
  const allowedLinkRoot = path.join(resolvedStandaloneRoot, ".next", "node_modules");
  const links = collectLinks(resolvedStandaloneRoot);
  const candidates = [];

  // Validate the entire set before mutating anything, so an unknown link does
  // not leave the artifact partially normalized.
  for (const link of links) {
    if (!isWithin(allowedLinkRoot, link, { allowRoot: false })) {
      throw new Error(`standalone link is outside the allowed alias directory: ${path.relative(resolvedStandaloneRoot, link)}`);
    }
    let source;
    try {
      source = realpathSync(link);
    } catch {
      throw new Error(`standalone link is broken: ${path.relative(resolvedStandaloneRoot, link)}`);
    }
    const dependencyRoot = [projectNodeModules, standaloneNodeModules].find(
      (root) => isWithin(root, source, { allowRoot: false }),
    );
    if (!dependencyRoot) {
      throw new Error(`standalone link target is outside project node_modules and standalone node_modules: ${path.relative(resolvedStandaloneRoot, link)}`);
    }
    validateReachableSourceTree({ source, projectNodeModules: dependencyRoot });
    candidates.push({ link, source });
  }

  mkdirSync(allowedLinkRoot, { recursive: true });
  candidates.forEach((candidate, index) => materializeLink({ ...candidate, index }));

  const remainingLinks = collectLinks(resolvedStandaloneRoot);
  if (remainingLinks.length > 0) {
    throw new Error(
      `standalone still contains links after materialization: ${remainingLinks
        .map((link) => path.relative(resolvedStandaloneRoot, link))
        .join(", ")}`,
    );
  }

  return { materialized: candidates.length };
}

function isDirectExecution() {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isDirectExecution()) {
  try {
    const result = materializeStandaloneLinks();
    console.log(`[standalone-links] PASS: materialized ${result.materialized} link(s)`);
  } catch (error) {
    console.error(`[standalone-links] ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
