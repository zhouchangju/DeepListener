import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { GET as list } from "../app/api/courses/route";
import { GET as detail } from "../app/api/courses/[id]/route";
import { GET as media, HEAD as head } from "../app/api/courses/media/[id]/route";
import { isCourseRequest } from "./course-pack";

const origin = "http://127.0.0.1:4567";
const request = (headers: Record<string, string> = {}, method = "GET") =>
  new Request(origin + "/api/courses", { method, headers });
const context = (id = "h01") => ({ params: Promise.resolve({ id }) });

const summary = { id: "h01", course: "CS6750", code: "1", title: "Intro", duration: 1, timed: true };
const lesson = {
  ...summary,
  cues: [{ startTime: 0, endTime: 1, text: "Intro" }],
  transcript: "Intro",
  reading: { title: "Intro", body: "Read", prompt: "Prompt", review: "Review" },
  writing: null,
  variants: { easy: "Easy", advanced: "Advanced", zh: "介绍" },
  workshop: 1,
  mediaAvailable: true,
};

async function fixture(t: TestContext) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "course-pack-")));
  const previous = process.env.DEEPLISTENER_COURSE_PACK;
  t.after(async () => {
    if (previous === undefined) delete process.env.DEEPLISTENER_COURSE_PACK;
    else process.env.DEEPLISTENER_COURSE_PACK = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const root = join(dir, "pack");
  const videoPath = join(dir, "private.mp4");
  await mkdir(root);
  await writeFile(videoPath, "0123456789");
  await writeFile(join(root, "index.json"), JSON.stringify([{ ...summary, videoPath }]));
  const save = (fields: object) =>
    writeFile(join(root, "h01.json"), JSON.stringify({ ...lesson, videoPath, ...fields }));
  await save({ reading: { ...lesson.reading, videoPath }, source: videoPath });
  process.env.DEEPLISTENER_COURSE_PACK = root;
  return { root, videoPath, save };
}

test("only same-origin loopback requests can read the pack", async () => {
  assert.ok(isCourseRequest(request({ host: "127.0.0.1:4567", origin, "x-forwarded-for": "::ffff:127.0.0.1" })));
  assert.ok(isCourseRequest(new Request("http://localhost:3000")));
  assert.ok(isCourseRequest(new Request("http://[::1]:3000")));
  assert.equal(isCourseRequest(new Request("https://remote.example")), false);
  for (const req of [
    request({ host: "localhost.example" }), request({ origin: "null" }),
    request({ origin: "http://127.0.0.1:9999" }), request({ "sec-fetch-site": "cross-site" }),
    request({ "x-forwarded-host": "remote.example" }), request({ "x-forwarded-for": "192.0.2.1" }),
  ]) {
    for (const res of [await list(req), await detail(req, context()), await media(req, context()), await head(req, context())]) {
      assert.equal(res.status, 403);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
    }
  }
});

test("index and lesson expose only public fields, even in nested objects", async (t) => {
  await fixture(t);
  const index = await list(request());
  assert.equal(index.headers.get("cache-control"), "no-store");
  assert.deepEqual(await index.json(), [summary]);
  const result = await detail(request(), context());
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.deepEqual(await result.json(), lesson);
});

test("unconfigured, relative, missing and malformed packs fail without path disclosure", async (t) => {
  const { root } = await fixture(t);
  await writeFile(join(root, "index.json"), "{");
  for (const value of [undefined, "relative", join(root, "missing"), root]) {
    if (value === undefined) delete process.env.DEEPLISTENER_COURSE_PACK;
    else process.env.DEEPLISTENER_COURSE_PACK = value;
    const result = await list(request());
    assert.equal(result.status, 503);
    assert.equal(await result.text(), "");
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
});

test("only valid IDs with matching, non-symlink lesson records resolve", async (t) => {
  const { root, videoPath, save } = await fixture(t);
  for (const id of ["../h01", "h01/../h01", "%2eh01", "h00", "h28", "m37", "h01.json", "m01 "]) {
    assert.equal((await media(request(), context(id))).status, 404);
  }
  for (const id of ["h27", "m01", "m36"]) {
    const course = id.startsWith("m") ? "CS7646" : "CS6750";
    await writeFile(join(root, id + ".json"), JSON.stringify({ ...lesson, id, course, videoPath }));
    assert.equal((await detail(request(), context(id))).status, 200);
  }
  await save({ id: "h02" });
  assert.equal((await detail(request(), context())).status, 404);
  await symlink(join(root, "h01.json"), join(root, "h02.json"));
  assert.equal((await detail(request(), context("h02"))).status, 404);
});

test("offline, relative, traversal, symlink and non-MP4 media stay unavailable without losing text", async (t) => {
  const { root, videoPath, save } = await fixture(t);
  const link = join(root, "link.mp4");
  await symlink(videoPath, link);
  for (const path of [null, "relative.mp4", root + "/../private.mp4", link, join(root, "index.json"), join(root, "absent.mp4")]) {
    await save({ videoPath: path });
    const result = await detail(request(), context());
    assert.deepEqual(await result.json(), { ...lesson, mediaAvailable: false });
    const missing = await media(request(), context());
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), "");
  }
});

test("GET and HEAD support full, closed, suffix and open ranges and reject invalid ranges", async (t) => {
  await fixture(t);
  for (const [range, status, bytes, contentRange] of [
    ["", 200, "0123456789", null],
    ["bytes=2-4", 206, "234", "bytes 2-4/10"],
    ["bytes=8-99", 206, "89", "bytes 8-9/10"],
    ["bytes=-3", 206, "789", "bytes 7-9/10"],
    ["bytes=9-", 206, "9", "bytes 9-9/10"],
    ["bytes=10-", 416, "", "bytes */10"],
    ["bytes=4-2", 416, "", "bytes */10"],
    ["bytes=0-1,3-4", 416, "", "bytes */10"],
  ] as const) {
    for (const handler of [media, head]) {
      const req = request(range ? { range } : {}, handler === head ? "HEAD" : "GET");
      const result = await handler(req, context());
      assert.equal(result.status, status);
      assert.equal(result.headers.get("content-range"), contentRange);
      assert.equal(result.headers.get("content-length"), String(bytes.length));
      assert.equal(result.headers.get("accept-ranges"), "bytes");
      assert.equal(result.headers.get("cache-control"), "no-store");
      assert.equal(result.headers.get("content-type"), "video/mp4");
      if (handler === head) assert.equal(result.body, null);
      else assert.equal(await result.text(), bytes);
    }
  }
});

test("a player can cancel a stream and seek again", async (t) => {
  const { videoPath } = await fixture(t);
  await writeFile(videoPath, Buffer.alloc(512 * 1024, 42));
  const first = await media(request(), context());
  assert.ok(first.body);
  const reader = first.body.getReader();
  const chunk = await reader.read();
  assert.ok(chunk.value && chunk.value.length < 512 * 1024);
  await reader.cancel();
  const second = await media(request({ range: "bytes=-1" }), context());
  assert.equal(second.status, 206);
  assert.equal(await second.text(), "*");
});
