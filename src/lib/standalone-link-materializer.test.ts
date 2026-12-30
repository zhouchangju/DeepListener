import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { materializeStandaloneLinks } from "../../scripts/materialize-standalone-links.mjs";

function fixture() {
  const projectRoot = mkdtempSync(path.join(tmpdir(), "deeplistener-materializer-"));
  const standaloneRoot = path.join(projectRoot, ".next", "standalone");
  const aliases = path.join(standaloneRoot, ".next", "node_modules");
  const nodeModules = path.join(projectRoot, "node_modules");
  mkdirSync(aliases, { recursive: true });
  mkdirSync(nodeModules, { recursive: true });
  return {
    projectRoot,
    standaloneRoot,
    aliases,
    nodeModules,
    dispose: () => rmSync(projectRoot, { recursive: true, force: true }),
  };
}

function directoryLink(source: string, destination: string) {
  symlinkSync(source, destination, process.platform === "win32" ? "junction" : "dir");
}

test("standalone link materializer replaces an allowed alias with real content", () => {
  const env = fixture();
  try {
    const source = path.join(env.nodeModules, "@prisma", "client");
    const link = path.join(env.aliases, "@prisma", "client-fixture");
    mkdirSync(source, { recursive: true });
    mkdirSync(path.dirname(link), { recursive: true });
    writeFileSync(path.join(source, "default.js"), "module.exports = 'fixture';");
    directoryLink(source, link);

    const result = materializeStandaloneLinks(env);
    assert.deepEqual(result, { materialized: 1 });
    assert.equal(lstatSync(link).isSymbolicLink(), false);
    assert.equal(readFileSync(path.join(link, "default.js"), "utf8"), "module.exports = 'fixture';");
    assert.equal(existsSync(source), true, "source node_modules must remain untouched");
  } finally {
    env.dispose();
  }
});

test("standalone link materializer accepts Prisma aliases targeting bundled dependencies", () => {
  const env = fixture();
  try {
    const source = path.join(env.standaloneRoot, "node_modules", "@prisma", "client");
    const link = path.join(env.aliases, "@prisma", "client-fixture");
    mkdirSync(source, { recursive: true });
    mkdirSync(path.dirname(link), { recursive: true });
    writeFileSync(path.join(source, "default.js"), "fixture");
    directoryLink(source, link);

    assert.deepEqual(materializeStandaloneLinks(env), { materialized: 1 });
    assert.equal(lstatSync(link).isSymbolicLink(), false);
    assert.equal(readFileSync(path.join(link, "default.js"), "utf8"), "fixture");
  } finally {
    env.dispose();
  }
});

test("standalone link materializer rejects links outside the alias directory before mutation", () => {
  const env = fixture();
  try {
    const source = path.join(env.nodeModules, "allowed-package");
    const allowed = path.join(env.aliases, "allowed-package");
    const unknown = path.join(env.standaloneRoot, "unknown-package");
    mkdirSync(source, { recursive: true });
    writeFileSync(path.join(source, "index.js"), "fixture");
    directoryLink(source, allowed);
    directoryLink(source, unknown);

    assert.throws(
      () => materializeStandaloneLinks(env),
      /outside the allowed alias directory/,
    );
    assert.equal(lstatSync(allowed).isSymbolicLink(), true, "prevalidation must avoid partial mutation");
  } finally {
    env.dispose();
  }
});

test("standalone link materializer rejects targets outside project node_modules", () => {
  const env = fixture();
  const outside = mkdtempSync(path.join(tmpdir(), "deeplistener-materializer-outside-"));
  try {
    const link = path.join(env.aliases, "outside-package");
    directoryLink(outside, link);
    assert.throws(
      () => materializeStandaloneLinks(env),
      /outside project node_modules/,
    );
    assert.equal(lstatSync(link).isSymbolicLink(), true);
  } finally {
    env.dispose();
    rmSync(outside, { recursive: true, force: true });
  }
});

test("standalone link materializer rejects nested links that escape project node_modules", () => {
  const env = fixture();
  const outside = mkdtempSync(path.join(tmpdir(), "deeplistener-materializer-nested-outside-"));
  try {
    const source = path.join(env.nodeModules, "package-with-nested-link");
    const link = path.join(env.aliases, "package-with-nested-link");
    mkdirSync(source, { recursive: true });
    writeFileSync(path.join(outside, "secret.txt"), "must not be copied");
    directoryLink(outside, path.join(source, "nested-outside"));
    directoryLink(source, link);

    assert.throws(
      () => materializeStandaloneLinks(env),
      /source escapes project node_modules/,
    );
    assert.equal(lstatSync(link).isSymbolicLink(), true, "validation must happen before mutation");
    assert.equal(existsSync(path.join(link, "nested-outside", "secret.txt")), true, "fixture link remains intact");
  } finally {
    env.dispose();
    rmSync(outside, { recursive: true, force: true });
  }
});

test("standalone link materializer rejects nested directory-link cycles", () => {
  const env = fixture();
  try {
    const source = path.join(env.nodeModules, "package-with-cycle");
    const link = path.join(env.aliases, "package-with-cycle");
    mkdirSync(source, { recursive: true });
    directoryLink(source, path.join(source, "cycle"));
    directoryLink(source, link);

    assert.throws(
      () => materializeStandaloneLinks(env),
      /directory link cycle/,
    );
    assert.equal(lstatSync(link).isSymbolicLink(), true);
  } finally {
    env.dispose();
  }
});

test("standalone link materializer rejects broken links", () => {
  const env = fixture();
  try {
    const missing = path.join(env.nodeModules, "missing-package");
    const link = path.join(env.aliases, "broken-package");
    mkdirSync(missing, { recursive: true });
    directoryLink(missing, link);
    rmSync(missing, { recursive: true, force: true });
    assert.throws(() => materializeStandaloneLinks(env), /link is broken/);
  } finally {
    env.dispose();
  }
});
