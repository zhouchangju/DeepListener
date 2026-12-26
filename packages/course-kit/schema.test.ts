import test from "node:test";
import assert from "node:assert/strict";
import { indexSchema, packRecord } from "./schema";

test("the importer and runtime reject swapped courses, duplicated lessons and damaged cues", () => {
  const lesson = { id: "h01", course: "CS6750", title: "One", code: "2.2", duration: 10, timed: true };
  const record = {
    ...lesson,
    cues: [{ startTime: 1, endTime: 2, text: "Hello" }],
    transcript: "Hello",
    reading: { title: "a", body: "b", prompt: "c", review: "d" },
    writing: null,
    workshop: 1,
  };
  assert.ok(packRecord.safeParse(record).success);
  assert.equal(indexSchema.safeParse([lesson, lesson]).success, false);
  for (const bad of [
    { version: 2 },
    { course: "CS7646" },
    { timed: false },
    { duration: 0.1 },
    { cues: [{ startTime: 5, endTime: 3, text: "x" }] },
  ]) {
    assert.equal(packRecord.safeParse({ ...record, ...bad }).success, false);
  }
});
