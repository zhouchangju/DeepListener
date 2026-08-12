import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Note: this file previously held several readFileSync + assert.match tests
// that pinned specific regex fragments against the packager/preflight source
// text. Those were source-coupling tautologies — they broke on any reformat or
// rename while asserting nothing about runtime behavior — and have been
// removed. Only the behavioral test below, which actually executes the
// preflight script, is retained.

test("public preflight still fails closed when vendor FFmpeg assets are missing", () => {
  const result = spawnSync(
    process.execPath,
    [path.join(process.cwd(), "scripts", "desktop-preflight.mjs")],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        // Force a disposable target so a developer machine's vendor directory
        // cannot accidentally make this release-gate test pass.
        DEEPLISTENER_TARGET_PLATFORM: "contract-test",
        DEEPLISTENER_TARGET_ARCH: "contract-test",
      },
    },
  );
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;

  assert.notEqual(result.status, 0, "public preflight must fail without target assets");
  assert.doesNotMatch(output, /bundled demo is still synthetic or has incomplete provenance/i);
  assert.match(output, /redistributable vendor\/ffmpeg\/contract-test-contract-test/i);
});

function desktopAuditFixture() {
  const base = mkdtempSync(path.join(tmpdir(), "deeplistener-desktop-audit-"));
  const root = path.join(base, "staging");
  const migration = "20260101000000_fixture";
  for (const [relative, contents] of [
    ["server.js", "runtime"],
    [".next/static/.keep", ""],
    [`prisma/migrations/${migration}/migration.sql`, "-- fixture"],
    ["node_modules/@prisma/client/default.js", "runtime"],
    ["node_modules/.prisma/client/index.js", "runtime"],
    ["node_modules/.prisma/client/schema.prisma", "runtime"],
    ["node_modules/.prisma/client/query_engine-fixture.dll.node", "runtime"],
    [
      "runtime-manifest.json",
      JSON.stringify({
        schemaVersion: 1,
        build: { standalone: true, migrationsBundled: 1 },
      }),
    ],
  ] as const) {
    const target = path.join(root, ...relative.split("/"));
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
  return {
    base,
    root,
    dispose: () => rmSync(base, { recursive: true, force: true }),
  };
}

function runDesktopAudit(root: string) {
  return spawnSync(
    process.execPath,
    [path.join(process.cwd(), "scripts", "desktop-package-audit.mjs"), root],
    { cwd: process.cwd(), encoding: "utf8" },
  );
}

test("Desktop package audit accepts a complete synthetic package", () => {
  const env = desktopAuditFixture();
  try {
    const result = runDesktopAudit(env.root);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    env.dispose();
  }
});

test("Desktop package audit requires Prisma schema and non-empty matching migrations", () => {
  const missingSchema = desktopAuditFixture();
  try {
    rmSync(path.join(missingSchema.root, "node_modules", ".prisma", "client", "schema.prisma"));
    const result = runDesktopAudit(missingSchema.root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /schema\.prisma/);
  } finally {
    missingSchema.dispose();
  }

  const emptyMigrations = desktopAuditFixture();
  try {
    rmSync(path.join(emptyMigrations.root, "prisma", "migrations"), { recursive: true, force: true });
    mkdirSync(path.join(emptyMigrations.root, "prisma", "migrations"), { recursive: true });
    const result = runDesktopAudit(emptyMigrations.root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /no bundled migration\.sql files found/i);
    assert.match(`${result.stdout}\n${result.stderr}`, /migrationsBundled mismatch/i);
  } finally {
    emptyMigrations.dispose();
  }
});

test("Desktop package audit rejects links that escape staging", () => {
  const env = desktopAuditFixture();
  const outside = mkdtempSync(path.join(tmpdir(), "deeplistener-desktop-outside-"));
  try {
    symlinkSync(
      outside,
      path.join(env.root, "linked-runtime"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const result = runDesktopAudit(env.root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /link escapes staging root/i);
  } finally {
    env.dispose();
    rmSync(outside, { recursive: true, force: true });
  }
});
