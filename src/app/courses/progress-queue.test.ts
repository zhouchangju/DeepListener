import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyProgress } from "@deeplistener/course-kit";
import { createProgressQueue } from "./progress-queue";

test("edits during an in-flight write retain both the new content and the returned revision", async (t) => {
  const writes: { notes: string; updated: number }[] = [];
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const saved = new Promise<void>((resolve) => {
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
      const { progress } = JSON.parse(String(init.body));
      writes.push({ notes: progress.notes, updated: progress.updated });
      if (writes.length === 1) await pause;
      return Response.json({ ...progress, updated: writes.length });
    });
    const q = createProgressQueue({ h01: emptyProgress() }, (status) => {
      if (status === "saved") resolve();
    });
    q.change("h01", { notes: "draft" });
    q.flush();
    q.change("h01", { notes: "revision" });
    q.stop();
    release();
  });
  await saved;
  assert.deepEqual(writes, [
    { notes: "draft", updated: 0 },
    { notes: "revision", updated: 1 },
  ]);
});
