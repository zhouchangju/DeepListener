import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { emptyProgress, type Progress } from "@deeplistener/course-kit";
import { GET, PUT } from "./route";

const origin = "http://localhost:3000";
const url = origin + "/api/courses/progress";

function isolate(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), "course-progress-"));
  const previous = {
    DEEPLISTENER_DATA_DIR: process.env.DEEPLISTENER_DATA_DIR,
    DEEPLISTENER_COURSE_PACK: process.env.DEEPLISTENER_COURSE_PACK,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  });
  process.env.DEEPLISTENER_DATA_DIR = root;
  process.env.DEEPLISTENER_COURSE_PACK = path.join(root, "pack");
  return path.join(root, "runtime", "course-study");
}

function put(body: unknown, source: string | null = origin) {
  return PUT(
    new Request(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(source === null ? {} : { origin: source }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function check(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
}

test("only a local course request can read progress and writes require the same origin", async (t) => {
  const dir = isolate(t);
  const body = { id: "h01", progress: emptyProgress() };
  check(GET(new Request("http://example.org/api/courses/progress")), 403);
  check(await put(body, null), 403);
  check(await put(body, "http://localhost:4000"), 403);
  check(await put(body, "null"), 403);
  delete process.env.DEEPLISTENER_COURSE_PACK;
  check(GET(new Request(url)), 404);
  process.env.DEEPLISTENER_COURSE_PACK = "relative";
  check(await put(body), 404);
  assert.equal(existsSync(dir), false);
});

test("progress survives reopening, preserves other lessons and rejects stale saves", async (t) => {
  const dir = isolate(t);
  const first = GET(new Request(url));
  check(first, 200);
  assert.deepEqual(await first.json(), { last: null, byId: {} });
  assert.ok(statSync(path.join(dir, "progress.sqlite")).isFile());
  if (process.platform !== "win32") assert.equal(statSync(dir).mode & 0o077, 0);

  const progress: Progress = {
    tab: "write",
    time: 1.75,
    paragraph: 2,
    notes: "笔记 ' ?",
    updated: 0,
    fields: { draft: "First draft", "review:1": "Edit" },
    cards: [{ id: "abc", text: "Look up", time: 2.5, note: "Check", created: 2, due: 3, reps: 1 }],
  };
  check(await put({ id: "h01", progress: { ...progress, updated: 123 } }), 409);
  const created = await put({ id: "h01", progress });
  check(created, 200);
  const saved: Progress = await created.json();
  assert.ok(saved.updated > 0);
  assert.deepEqual(saved, { ...progress, updated: saved.updated });
  const other = await put({ id: "m36", progress: emptyProgress() });
  check(other, 200);
  const second: Progress = await other.json();
  assert.ok(second.updated > saved.updated);
  check(await put({ id: "h01", progress }), 409);
  assert.deepEqual(await GET(new Request(url)).json(), {
    last: "m36",
    byId: { h01: saved, m36: second },
  });

  const edits = await Promise.all(
    ["A", "B"].map((notes) => put({ id: "h01", progress: { ...saved, notes } })),
  );
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
  const winner = edits.findIndex((r) => r.ok);
  const fresh: Progress = await edits[winner].json();
  assert.ok(fresh.updated > second.updated);
  assert.deepEqual(fresh, { ...saved, notes: ["A", "B"][winner], updated: fresh.updated });
  assert.deepEqual(await GET(new Request(url)).json(), {
    last: "h01",
    byId: { h01: fresh, m36: second },
  });
});

test("invalid or oversized records never reach storage", async (t) => {
  const dir = isolate(t);
  const progress = emptyProgress();
  for (const id of ["h00", "h28", "m00", "m37", "h1", "M01", "h012", "__proto__"]) {
    check(await put({ id, progress }), 400);
  }
  for (const patch of [
    { tab: "other" },
    { time: -1 },
    { paragraph: 1.2 },
    { notes: "a".repeat(100_001) },
    { updated: -1 },
    { updated: "0" },
    { extra: true },
    { cards: [{}] },
    { fields: { a: 1 } },
    ...["__proto__", "constructor", "prototype", "toString"].map((key) => ({
      fields: { [key]: "bad" },
    })),
  ]) {
    check(await put({ id: "m01", progress: { ...progress, ...patch } }), 400);
  }
  check(await put("{"), 400);
  check(await put({ id: "h27", progress: { ...progress, notes: "学".repeat(360_000) } }), 413);
  assert.equal(existsSync(dir), false);
  check(await put({ id: "h27", progress }), 200);
  check(await put({ id: "m01", progress }), 200);
});

test("locked learner evidence survives edits from another client", async (t) => {
  isolate(t);
  const fields = {
    "write.example.first": "initial",
    "read.initial": "my reading",
    "read.reviewed": "yes",
    "read.assisted": "yes",
  };
  const response = await put({ id: "h01", progress: { ...emptyProgress(), fields } });
  check(response, 200);
  const current = await response.json();
  for (const key of Object.keys(fields)) {
    check(
      await put({ id: "h01", progress: { ...current, fields: { ...fields, [key]: "changed" } } }),
      409,
    );
  }
  check(
    await put({
      id: "h01",
      progress: { ...current, fields: { ...fields, "read.revised": "improved" } },
    }),
    200,
  );
});
