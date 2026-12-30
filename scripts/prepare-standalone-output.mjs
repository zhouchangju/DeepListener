import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const defaultFileSystem = { existsSync, renameSync, rmSync };

/**
 * Remove the previous generated standalone tree before starting Next.js.
 *
 * The old tree may predate the boundary audit and contain copied local data.
 * Keep it on the checkout volume, restore it if bounded cleanup cannot finish,
 * and fail before the build starts. This avoids abandoning a sensitive copy in
 * the OS temp directory or silently mixing stale output into a new artifact.
 */
export function prepareStandaloneOutput({
  standaloneOutputDir,
  fileSystem = defaultFileSystem,
  staleOutputDir = path.join(
    path.dirname(standaloneOutputDir),
    `.standalone-stale-${process.pid}-${Date.now()}`,
  ),
} = {}) {
  if (!standaloneOutputDir) throw new Error("standaloneOutputDir is required");
  if (!fileSystem.existsSync(standaloneOutputDir)) return { removed: false };
  if (fileSystem.existsSync(staleOutputDir)) {
    throw new Error(`standalone cleanup path already exists: ${staleOutputDir}`);
  }

  fileSystem.renameSync(standaloneOutputDir, staleOutputDir);
  let cleanupError;
  for (let attempt = 0; attempt < 3 && fileSystem.existsSync(staleOutputDir); attempt += 1) {
    try {
      fileSystem.rmSync(staleOutputDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
      cleanupError = undefined;
    } catch (error) {
      cleanupError = error;
      // Finder can recreate this after the recursive walk has emptied the
      // directory. Remove it explicitly before the next bounded retry.
      try {
        fileSystem.rmSync(path.join(staleOutputDir, ".DS_Store"), { force: true });
      } catch {
        // The main retry owns the final failure decision.
      }
    }
  }

  if (!fileSystem.existsSync(staleOutputDir)) return { removed: true };

  try {
    if (fileSystem.existsSync(standaloneOutputDir)) {
      throw new Error("standalone destination was unexpectedly recreated");
    }
    fileSystem.renameSync(staleOutputDir, standaloneOutputDir);
  } catch (restoreError) {
    throw new Error(
      `failed to clean or restore previous standalone output at ${staleOutputDir}: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`,
      { cause: cleanupError },
    );
  }

  throw new Error(
    `failed to clean previous standalone output; restored it and refused to build: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`,
    { cause: cleanupError },
  );
}
