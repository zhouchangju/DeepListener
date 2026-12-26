import path from "node:path";
import { courseHeaders, isCourseRequest } from "@/lib/course-pack";
import { progressWrite, readCourseProgress, saveCourseProgress } from "@/lib/course-progress";

const maxBytes = 1024 * 1024;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: courseHeaders });
}

function denied(request: Request) {
  if (!isCourseRequest(request)) return json({ error: "请求来源不受信任" }, 403);
  if (!path.isAbsolute(process.env.DEEPLISTENER_COURSE_PACK ?? "")) {
    return json({ error: "课程不可用" }, 404);
  }
}

export function GET(request: Request) {
  const rejection = denied(request);
  if (rejection) return rejection;
  try {
    return json(readCourseProgress());
  } catch {
    return json({ error: "无法读取学习进度" }, 500);
  }
}

async function readBody(request: Request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return json({ error: "学习进度过大" }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode(), (key, item) => {
      if (key === "prototype" || Object.hasOwn(Object.prototype, key)) {
        throw new Error("Invalid field");
      }
      return item;
    });
    return progressWrite.safeParse(value).data ?? null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function PUT(request: Request) {
  const rejection = denied(request);
  if (rejection) return rejection;
  if (!request.headers.has("origin")) {
    return json({ error: "仅允许同源写入" }, 403);
  }
  const input = await readBody(request);
  if (input instanceof Response) return input;
  if (!input) return json({ error: "学习进度格式有误" }, 400);
  try {
    const saved = saveCourseProgress(input);
    return saved ? json(saved) : json({ error: "进度已变更，请重新加载" }, 409);
  } catch {
    return json({ error: "无法保存学习进度" }, 500);
  }
}
