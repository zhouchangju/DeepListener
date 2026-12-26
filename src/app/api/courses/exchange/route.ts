import { isAbsolute } from "node:path";
import { courseHeaders, isCourseRequest } from "@/lib/course-pack";
import { exchangeProgress } from "@/lib/course-progress";
import { lessonId } from "@deeplistener/course-kit/schema";
import { maxTransferBytes, parsePrivateFile } from "@deeplistener/course-kit/transfer";

export async function POST(request: Request) {
  const reply = (code: number, value: unknown) =>
    Response.json(value, { status: code, headers: courseHeaders });
  if (!isCourseRequest(request) || !request.headers.has("origin")) return reply(403, null);
  if (!isAbsolute(process.env.DEEPLISTENER_COURSE_PACK ?? "")) return reply(404, null);
  try {
    const params = new URL(request.url).searchParams;
    if (params.get("action") === "export") {
      const id = params.get("id");
      return reply(200, exchangeProgress(null, id === null ? undefined : lessonId.parse(id)));
    }
    if (params.get("action") !== "import" || !request.body) return reply(400, null);
    const reader = request.body.getReader(),
      decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "",
      size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxTransferBytes) {
          await reader.cancel();
          return reply(413, null);
        }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
    const parsed = parsePrivateFile(text + decoder.decode());
    if (parsed.kind !== "deeplistener.attempts") return reply(400, null);
    return reply(
      200,
      exchangeProgress(parsed.histories, undefined, parsed.version === 2 ? parsed.plan : undefined),
    );
  } catch {
    return reply(400, { error: "交换未完成。请检查文件版本、大小和作答历史。" });
  }
}
