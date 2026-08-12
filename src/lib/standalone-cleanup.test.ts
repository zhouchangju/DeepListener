import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { prepareStandaloneOutput } from "../../scripts/prepare-standalone-output.mjs";

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "deeplistener-standalone-cleanup-"));
  const standaloneOutputDir = path.join(root, ".next", "standalone");
  const staleOutputDir = path.join(root, ".next", ".standalone-stale-test");
  mkdirSync(standaloneOutputDir, { recursive: true });
  writeFileSync(path.join(standaloneOutputDir, "sensitive-copy.txt"), "fixture");
  return {
    root,
    standaloneOutputDir,
    staleOutputDir,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("standalone cleanup removes the previous artifact inside the checkout", () => {
  const env = fixture();
  try {
    assert.deepEqual(prepareStandaloneOutput(env), { removed: true });
    assert.equal(existsSync(env.standaloneOutputDir), false);
    assert.equal(existsSync(env.staleOutputDir), false);
  } finally {
    env.dispose();
  }
});

test("standalone cleanup restores the artifact and fails closed after persistent deletion failure", () => {
  const env = fixture();
  const fileSystem = {
    existsSync,
    renameSync,
    rmSync(target: Parameters<typeof rmSync>[0], options?: Parameters<typeof rmSync>[1]) {
      if (path.resolve(String(target)) === path.resolve(env.staleOutputDir)) {
        throw new Error("fixture cleanup denied");
      }
      rmSync(target, options);
    },
  };

  try {
    assert.throws(
      () => prepareStandaloneOutput({ ...env, fileSystem }),
      /restored it and refused to build: fixture cleanup denied/,
    );
    assert.equal(existsSync(path.join(env.standaloneOutputDir, "sensitive-copy.txt")), true);
    assert.equal(existsSync(env.staleOutputDir), false);
  } finally {
    env.dispose();
  }
});
