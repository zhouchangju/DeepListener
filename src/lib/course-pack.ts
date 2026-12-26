import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { Lesson, LessonSummary } from "@deeplistener/course-kit";
import { indexSchema, lessonId, packRecord, publicLesson } from "@deeplistener/course-kit/schema";

export const courseHeaders = {
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

// The desktop launch-token check still runs in src/proxy.ts. Next can rebuild
// request.url with the server's bind address, so use the browser's Host first.
export function isCourseRequest(request: Request): boolean {
  const { headers } = request;
  const url = new URL(request.url);
  const host = headers.get("host") ?? url.host;
  if (!/^https?:$/.test(url.protocol) || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host)) return false;

  const forwarded = headers.get("x-forwarded-host");
  if (forwarded !== null && forwarded.toLowerCase() !== host.toLowerCase()) return false;
  const client = headers.get("x-forwarded-for");
  if (client !== null && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(client)) return false;

  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") return false;
  const origin = headers.get("origin");
  return origin === null || origin === url.protocol + "//" + host.toLowerCase();
}

export function courseError(status: number) {
  return new Response(null, { status, headers: courseHeaders });
}

async function readRecord(name: string): Promise<unknown> {
  const root = process.env.DEEPLISTENER_COURSE_PACK;
  if (!root || !isAbsolute(root)) throw new Error("Course pack unavailable");
  const file = await open(/* turbopackIgnore: true */ join(root, name),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new Error("Invalid course file");
    return JSON.parse(await file.readFile("utf8"));
  } finally {
    await file.close();
  }
}

export async function courseIndex(request: Request): Promise<Response> {
  if (!isCourseRequest(request)) return courseError(403);
  try {
    const summaries: LessonSummary[] = indexSchema.parse(await readRecord("index.json"));
    return Response.json(summaries, { headers: courseHeaders });
  } catch {
    return courseError(503);
  }
}

// Media may live on a separate volume outside the pack. Only the trusted JSON
// can name a file. An unplugged volume must leave reading and writing usable.
async function openVideo(path: unknown) {
  if (typeof path !== "string" || !isAbsolute(path) || !/\.mp4$/i.test(path)) return null;
  try {
    if (await realpath(/* turbopackIgnore: true */ path) !== path) return null;
    const file = await open(/* turbopackIgnore: true */ path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (stat.isFile() && stat.size > 0) return { file, size: stat.size };
    } catch {
      // The volume may have disappeared after open.
    }
    await file.close();
  } catch {
    return null;
  }
  return null;
}

// Caller closes the file or transfers ownership to an auto-closing stream.
export async function openCourseLesson(request: Request, id: string) {
  if (!isCourseRequest(request)) return courseError(403);
  if (!lessonId.safeParse(id).success) return courseError(404);
  try {
    const record = packRecord.parse(await readRecord(id + ".json"));
    const { videoPath } = record;
    const fields = publicLesson.parse(record);
    if (fields.id !== id) return courseError(404);
    const video = await openVideo(videoPath);
    const lesson: Lesson = { ...fields, mediaAvailable: video !== null };
    return { lesson, video };
  } catch {
    return courseError(404);
  }
}
