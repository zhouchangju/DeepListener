import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GET, POST } from "./route";
import { emptyProgress } from "@deeplistener/course-kit";
import { emptyBook, revision, type Book } from "@deeplistener/course-kit/plan";
import { exchangeProgress, saveCourseProgress, studyPlan } from "@/lib/course-progress";

test("an isolated plan accepts tasks, denies invented receipts and replays progress only once", async (t) => {
  const prior = {
    DEEPLISTENER_DATA_DIR: process.env.DEEPLISTENER_DATA_DIR,
    DEEPLISTENER_COURSE_PACK: process.env.DEEPLISTENER_COURSE_PACK,
  };
  const dir = mkdtempSync(join(tmpdir(), "dl-goals-"));
  process.env.DEEPLISTENER_DATA_DIR = dir;
  process.env.DEEPLISTENER_COURSE_PACK = dir;
  t.after(() => {
    for (const [key, value] of Object.entries(prior))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    rmSync(dir, { recursive: true, force: true });
  });
  const origin = "http://127.0.0.1:44377",
    url = origin + "/api/courses/plan";
  const post = (plan: Book, source = origin) => {
    const body = JSON.stringify(plan);
    return POST(
      new Request(url, {
        method: "POST",
        headers: { origin: source, "content-length": String(Buffer.byteLength(body)) },
        body,
      }),
    );
  };
  assert.deepEqual(await GET(new Request(url)).json(), emptyBook());
  const day = "2026-12-26",
    plan: Book = {
      ...emptyBook(),
      goals: [
        {
          ...revision(),
          id: crypto.randomUUID(),
          start: day,
          due: day,
          title: "one",
          archived: false,
          tasks: [{ id: "x", kind: "read", lesson: "h01", title: "response", date: day, minutes: 10 }],
        },
      ],
    };
  assert.equal((await post(plan, "https://invalid.example")).status, 403);
  assert.equal((await post(plan)).status, 200);
  assert.equal(
    (await post({ ...plan, receipts: [{ lesson: "h01", kind: "write", date: day, key: "fake" }] }))
      .status,
    400,
  );
  const first = saveCourseProgress({
    id: "h01",
    progress: { ...emptyProgress(), fields: { "read.reviewed": "yes", "read.initial": "test" } },
  })!;
  assert.equal(studyPlan().receipts.length, 1);
  saveCourseProgress({ id: "h01", progress: { ...first, time: 50 } });
  assert.equal(studyPlan().receipts.length, 1);
  const e = exchangeProgress(null);
  assert.equal(e.file?.version, 2);
  if (e.file?.version !== 2) throw Error("missing planner");
  assert.equal(e.file.plan.goals.length, 1);
  assert.equal(exchangeProgress(e.file.histories, undefined, e.file.plan).planChanged, false);
  assert.equal(studyPlan().receipts.length, 1);
});
