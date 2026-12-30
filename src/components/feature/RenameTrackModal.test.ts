import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("rename track modal delegates update response parsing to the shared helper", () => {
  const source = readFileSync(new URL("./RenameTrackModal.tsx", import.meta.url), "utf8");

  assert.match(source, /@\/lib\/client-response/);
  assert.match(source, /requireOkResponse\(res,\s*t\("updateFailed"\)\)/);
  assert.doesNotMatch(source, /if \(!res\.ok\) throw new Error\("Failed"\)/);
});

test("rename track modal keeps parsed server errors visible in the toast", () => {
  const source = readFileSync(new URL("./RenameTrackModal.tsx", import.meta.url), "utf8");

  assert.match(
    source,
    /catch \(error\) \{\s*toast\.error\(error instanceof Error \? error\.message : t\("updateFailed"\)\);/,
  );
});

test("rename modal drafts are initialized by keyed parent sessions", () => {
  const source = readFileSync(new URL("./RenameTrackModal.tsx", import.meta.url), "utf8");
  const libraryParent = readFileSync(new URL("../../app/library/TrackList.tsx", import.meta.url), "utf8");
  const practiceParent = readFileSync(new URL("../../app/practice/[id]/PracticeClient.tsx", import.meta.url), "utf8");

  assert.match(source, /useState\(track\.title\)/);
  assert.doesNotMatch(source, /setTitle\(track\.title\)/);
  assert.match(libraryParent, /<RenameTrackModal[\s\S]*key=\{renamingTrack\.id\}[\s\S]*isOpen/);
  assert.match(practiceParent, /<RenameTrackModal[\s\S]*key=\{track\.id\}[\s\S]*isOpen/);
});
