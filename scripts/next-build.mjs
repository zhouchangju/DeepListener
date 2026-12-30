#!/usr/bin/env node

import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { rmSync } from "node:fs";
import { assertCleanBundle } from "./private-artifacts.mjs";
import { spawn, spawnSync } from "node:child_process";
import { prepareStandaloneOutput } from "./prepare-standalone-output.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const registerPath = path.join(scriptDir, "lightningcss-wasm-register.cjs");
const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
const swcWasmDir = path.join(projectRoot, "node_modules", "@next", "swc-wasm-nodejs");
const linkMaterializerPath = path.join(scriptDir, "materialize-standalone-links.mjs");
const boundaryAuditPath = path.join(scriptDir, "audit-standalone-boundary.mjs");
const existingNodeOptions = process.env.NODE_OPTIONS?.trim();
const nodeOptions = [existingNodeOptions, "--require", registerPath].filter(Boolean).join(" ");
const standaloneOutputDir = path.join(projectRoot, ".next", "standalone");

prepareStandaloneOutput({ standaloneOutputDir });

// Turbopack uses the native compiler path on supported developer machines.
// Keep the WASM environment fallback below for restricted runtimes and the
// existing CI contract, but avoid Webpack's failing WASM hash implementation.
const child = spawn(process.execPath, [nextBin, "build", "--turbopack"], {
  cwd: projectRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_TEST_WASM_DIR: process.env.NEXT_TEST_WASM_DIR ?? swcWasmDir,
    NODE_OPTIONS: nodeOptions,
  },
});

child.once("error", (error) => {
  console.error(error);
  process.exit(1);
});

child.once("exit", (code, signal) => {
  if (signal) {
    console.error(`Next.js build exited from signal ${signal}.`);
  }
  if (code !== 0) {
    process.exit(code ?? 1);
  }

  // Next copies loaded env files separately from the file trace.
  for (const suffix of ["", ".local", ".production", ".production.local"]) {
    rmSync(path.join(standaloneOutputDir, ".env" + suffix), { force: true });
  }
  assertCleanBundle(standaloneOutputDir);

  const materialize = spawnSync(process.execPath, [linkMaterializerPath], {
    cwd: projectRoot,
    stdio: "inherit",
  });
  if (materialize.error) {
    console.error(materialize.error);
    process.exit(1);
  }
  if (materialize.status !== 0) {
    process.exit(materialize.status ?? 1);
  }

  const audit = spawnSync(process.execPath, [boundaryAuditPath], {
    cwd: projectRoot,
    stdio: "inherit",
  });
  if (audit.error) {
    console.error(audit.error);
    process.exit(1);
  }
  process.exit(audit.status ?? 1);
});
