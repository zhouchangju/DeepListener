import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("edit vault modal guards save when no item is selected", () => {
  const source = readFileSync(new URL("./EditVaultModal.tsx", import.meta.url), "utf8");

  assert.match(source, /const handleSave = async \(\) => \{\s*if \(!item\) return;/);
});

test("edit vault modal delegates load and save response parsing to the shared helper", () => {
  const source = readFileSync(new URL("./EditVaultModal.tsx", import.meta.url), "utf8");

  assert.match(source, /@\/lib\/client-response/);
  assert.match(source, /requireOkResponse\(res,\s*t\("loadNoteFailed"\)\)/);
  assert.match(source, /requireOkResponse\(res,\s*t\("updateFailed"\)\)/);
  assert.doesNotMatch(source, /if \(!res\.ok\) throw new Error\("Failed to load note"\)/);
  assert.doesNotMatch(source, /if \(!res\.ok\) throw new Error\("Failed to update"\)/);
});

test("edit vault modal keeps parsed server errors visible in toasts", () => {
  const source = readFileSync(new URL("./EditVaultModal.tsx", import.meta.url), "utf8");

  assert.match(
    source,
    /catch\(\(error\) => \{\s*if \(!cancelled\) toast\.error\(error instanceof Error \? error\.message : t\("loadNoteFailed"\)\);/,
  );
  assert.match(
    source,
    /catch \(error\) \{\s*toast\.error\(error instanceof Error \? error\.message : t\("saveFailed"\)\);/,
  );
});

test("edit vault modal owns one keyed editing session without mirroring item props", () => {
  const source = readFileSync(new URL("./EditVaultModal.tsx", import.meta.url), "utf8");
  const vaultParent = readFileSync(new URL("../../app/vault/VaultListClient.tsx", import.meta.url), "utf8");
  const reviewParent = readFileSync(new URL("../../app/review/ReviewClient.tsx", import.meta.url), "utf8");

  assert.match(source, /useState<string\[\]>\(\(\) => item\?\.tags/);
  assert.match(source, /useState\(\(\) => item\?\.difficulty/);
  assert.doesNotMatch(source, /setSelectedTags\(item\.tags/);
  assert.match(vaultParent, /<EditVaultModal[\s\S]*key=\{editingItem\.id\}[\s\S]*isOpen/);
  assert.match(reviewParent, /<EditVaultModal[\s\S]*key=\{current\.id\}[\s\S]*isOpen/);
});
