import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { emptyProgress } from "@deeplistener/course-kit";
import { active, checkpoint, forks, transfer } from "@deeplistener/course-kit/transfer";
import { readCourseProgress, saveCourseProgress } from "@/lib/course-progress";
import { POST } from "./route";

test("exchange uses isolated transactions, preserves first submissions and rejects foreign requests", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dl-bridge-"));
  const old = {
    DEEPLISTENER_DATA_DIR: process.env.DEEPLISTENER_DATA_DIR,
    DEEPLISTENER_COURSE_PACK: process.env.DEEPLISTENER_COURSE_PACK,
  };
  process.env.DEEPLISTENER_DATA_DIR = dir;
  process.env.DEEPLISTENER_COURSE_PACK = dir;
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  function post(action: string, file?: unknown, origin = "http://localhost:9000") {
    return POST(
      new Request("http://localhost:9000/api/courses/exchange?action=" + action, {
        method: "POST",
        headers: { origin },
        body: JSON.stringify(file),
      }),
    );
  }
  assert.equal((await post("export", undefined, "http://example.org")).status, 403);
  assert.equal((await post("import", { version: 3 })).status, 400);
  assert.equal((await (await post("export")).json()).file, null);
  const first = checkpoint("h01", { ...emptyProgress(), notes: "one" }, "mobile")!;
  assert.equal((await (await post("import", transfer([first]))).json()).added, 1);
  const saved = readCourseProgress().byId.h01;
  assert.equal(saved.notes, "one");
  assert.equal((await (await post("import", transfer([first]))).json()).added, 0);
  assert.deepEqual(readCourseProgress().byId.h01, saved);
  assert.ok(saveCourseProgress({ id: "h01", progress: { ...saved, notes: "Mac" } }));
  const fork = checkpoint("h01", { ...active(first), notes: "Phone" }, "mobile", first)!;
  const result = await (await post("import", transfer([fork]))).json();
  assert.equal(result.added, 1);
  assert.equal(readCourseProgress().byId.h01.notes, "Mac");
  assert.equal(forks(result.file.histories[0])[0].progress.notes, "Phone");
  const invalid = structuredClone(first);
  invalid.entries[0].progress.notes = "collision";
  const other = checkpoint("m09", { ...emptyProgress(), notes: "rollback" }, "mobile")!;
  assert.equal((await post("import", transfer([other, invalid]))).status, 400);
  assert.equal(readCourseProgress().byId.m09, undefined);
});
