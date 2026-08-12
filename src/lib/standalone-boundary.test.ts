import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { standaloneBoundaryExcludes } from "../../next.config";

type AuditResult = {
  ok: boolean;
  failures: string[];
};

type BoundaryModule = {
  isForbiddenProjectPath(path: string): boolean;
  auditStandaloneBoundary(input: {
    projectRoot: string;
    distDir: string;
    standaloneDir: string;
  }): AuditResult;
};

async function loadAudit(): Promise<BoundaryModule> {
  return await import("../../scripts/audit-standalone-boundary.mjs") as BoundaryModule;
}

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "deeplistener-standalone-boundary-"));
  const distDir = path.join(root, ".next");
  const standaloneDir = path.join(distDir, "standalone");
  const routeDir = path.join(distDir, "server", "app", "api", "health");
  mkdirSync(routeDir, { recursive: true });
  for (const required of [
    "server.js",
    "node_modules/@prisma/client/default.js",
    "node_modules/.prisma/client/index.js",
    "node_modules/.prisma/client/schema.prisma",
    "node_modules/.prisma/client/query_engine-fixture.dll.node",
  ]) {
    const target = path.join(standaloneDir, ...required.split("/"));
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, "runtime");
  }
  const instrumentationNft = path.join(distDir, "server", "instrumentation.js.nft.json");
  writeFileSync(instrumentationNft, JSON.stringify({ version: 1, files: [] }));
  return {
    root,
    projectRoot: root,
    distDir,
    standaloneDir,
    instrumentationNft,
    nft: path.join(routeDir, "route.js.nft.json"),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("standalone boundary accepts the required runtime without repository data", async () => {
  const env = fixture();
  try {
    writeFileSync(env.nft, JSON.stringify({ version: 1, files: ["../../../../../node_modules/zod/index.js"] }));
    const { auditStandaloneBoundary } = await loadAudit();
    const result = auditStandaloneBoundary(env);
    assert.equal(result.ok, true, result.failures.join("\n"));
  } finally {
    env.dispose();
  }
});

test("Next tracing applies the same boundary to routes and instrumentation", async () => {
  const { default: configured } = await import("../../next.config");
  const tracedConfig = configured as {
    experimental?: { turbopackFileSystemCacheForBuild?: boolean };
    outputFileTracingExcludes?: Record<string, string[]>;
  };

  assert.equal(tracedConfig.experimental?.turbopackFileSystemCacheForBuild, false);
  assert.equal(tracedConfig.outputFileTracingExcludes?.["/*"], standaloneBoundaryExcludes);
  assert.equal(
    tracedConfig.outputFileTracingExcludes?.instrumentation,
    standaloneBoundaryExcludes,
  );
  for (const required of ["dev.db*", "prisma/**/*.db*", "settings/**", "public/videos/**"]) {
    assert.ok(standaloneBoundaryExcludes.includes(required), required);
  }
});

test("standalone boundary rejects credential, database, test, and documentation traces", async () => {
  const env = fixture();
  try {
    const relativeToNft = (target: string) => path.relative(path.dirname(env.nft), path.join(env.root, target));
    writeFileSync(env.nft, JSON.stringify({
      version: 1,
      files: [
        relativeToNft("dev.db-wal"),
        relativeToNft("dev.db3"),
        relativeToNft("prisma/dev.db"),
        relativeToNft("prisma/snapshots/archive.db.backup"),
        relativeToNft("prisma/snapshots/archive.dbfoo"),
        relativeToNft("settings/secrets.json"),
        relativeToNft("settings/provider-cache.json"),
        relativeToNft("src/lib/private.test.ts"),
        relativeToNft("docs/architecture.md"),
        relativeToNft("README.old.md"),
      ],
    }));
    const leaked = path.join(env.standaloneDir, "settings", "settings.json");
    mkdirSync(path.dirname(leaked), { recursive: true });
    writeFileSync(leaked, "do not inspect");

    const { auditStandaloneBoundary } = await loadAudit();
    const result = auditStandaloneBoundary(env);
    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes("dev.db-wal")));
    assert.ok(result.failures.some((failure) => failure.includes("dev.db3")));
    assert.ok(result.failures.some((failure) => failure.includes("prisma/dev.db")));
    assert.ok(result.failures.some((failure) => failure.includes("prisma/snapshots/archive.db.backup")));
    assert.ok(result.failures.some((failure) => failure.includes("prisma/snapshots/archive.dbfoo")));
    assert.ok(result.failures.some((failure) => failure.includes("settings/secrets.json")));
    assert.ok(result.failures.some((failure) => failure.includes("settings/provider-cache.json")));
    assert.ok(result.failures.some((failure) => failure.includes("private.test.ts")));
    assert.ok(result.failures.some((failure) => failure.includes("docs/architecture.md")));
    assert.ok(result.failures.some((failure) => failure.includes("README.old.md")));
    assert.ok(result.failures.some((failure) => failure.includes("settings/settings.json")));
  } finally {
    env.dispose();
  }
});

test("standalone boundary requires current production NFT manifests", async () => {
  const env = fixture();
  try {
    rmSync(env.instrumentationNft);
    const devNft = path.join(env.distDir, "dev", "server", "instrumentation.js.nft.json");
    mkdirSync(path.dirname(devNft), { recursive: true });
    writeFileSync(devNft, JSON.stringify({ version: 1, files: [] }));

    const { auditStandaloneBoundary } = await loadAudit();
    const result = auditStandaloneBoundary(env);
    assert.equal(result.ok, false);
    assert.ok(result.failures.includes("production NFT manifests missing"));
    assert.ok(result.failures.some((failure) => failure.includes("server/instrumentation.js.nft.json")));
  } finally {
    env.dispose();
  }
});

test("standalone boundary rejects traces and links that escape their roots", async () => {
  const env = fixture();
  const outside = mkdtempSync(path.join(tmpdir(), "deeplistener-outside-boundary-"));
  try {
    const linked = path.join(env.standaloneDir, "linked-runtime");
    symlinkSync(outside, linked, process.platform === "win32" ? "junction" : "dir");
    writeFileSync(env.instrumentationNft, JSON.stringify({
      version: 1,
      files: [path.relative(path.dirname(env.instrumentationNft), outside)],
    }));

    const { auditStandaloneBoundary } = await loadAudit();
    const result = auditStandaloneBoundary(env);
    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes("trace escapes project root")));
    assert.ok(result.failures.some((failure) => failure.includes("link escapes artifact")));
  } finally {
    env.dispose();
    rmSync(outside, { recursive: true, force: true });
  }
});

test("standalone auditor is not weaker than configured exclusion examples", async () => {
  const { isForbiddenProjectPath } = await loadAudit();
  for (const forbidden of [
    ".env.production.local",
    "dev.db3",
    "prisma/snapshots/archive.dbfoo",
    "settings/cache.json",
    "public/uploads/private.mp3",
    "README.old.md",
    "src/lib/private.test.ts",
  ]) {
    assert.equal(isForbiddenProjectPath(forbidden), true, forbidden);
  }
  for (const required of [
    "prisma/migrations/20260101_init/migration.sql",
    "prisma/schema.prisma",
    "node_modules/.prisma/client/index.js",
    "node_modules/.prisma/client/query_engine-windows.dll.node",
  ]) {
    assert.equal(isForbiddenProjectPath(required), false, required);
  }
});
