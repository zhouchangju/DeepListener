import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("practice records the visible review handoff in the save transition", () => {
  const source = readFileSync(new URL("./PracticeClient.tsx", import.meta.url), "utf8");

  assert.match(
    source,
    /setCaptureHandoffVisible\(true\);\s*recordDemoEvent\("saved"\);\s*recordDemoEvent\("reviewHandoffSeen"\);/,
  );
  assert.doesNotMatch(source, /captureHandoffVisible\) \{\s*recordDemoEvent\("reviewHandoffSeen"\)/);
});

test("practice note editor consumes the server note directly", () => {
  const source = readFileSync(new URL("./PracticeClient.tsx", import.meta.url), "utf8");

  assert.match(source, /<NoteEditor[\s\S]*initialNote=\{track\.note\}/);
  assert.doesNotMatch(source, /setNote\(track\.note/);
});
