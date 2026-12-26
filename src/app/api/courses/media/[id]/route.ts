import { parseRangeHeader } from "@/app/api/media/[...path]/range-parser";
import { courseError, courseHeaders, openCourseLesson } from "@/lib/course-pack";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function serve(request: Request, context: Context, includeBody: boolean) {
  const result = await openCourseLesson(request, (await context.params).id);
  if (result instanceof Response) return result;
  if (!result.video) return courseError(404);

  const { file, size } = result.video;
  const headers = new Headers({
    ...courseHeaders,
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
  });
  const range = request.headers.get("range");
  const parsed = parseRangeHeader(range, size);
  if (range !== null && parsed.kind !== "range") {
    await file.close();
    headers.set("Content-Range", `bytes */${size}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }

  const { start, end } = parsed.range ?? { start: 0, end: size - 1 };
  const status = parsed.range ? 206 : 200;
  headers.set("Content-Length", String(end - start + 1));
  if (parsed.range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  if (!includeBody) {
    await file.close();
    return new Response(null, { status, headers });
  }

  // A seek can cancel delivery during a read. Let the web stream own the
  // handle and discard that read instead of enqueueing on a closed controller.
  let position = start;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    request.signal.removeEventListener("abort", abort);
    await file.close();
  };
  const abort = () => { void close(); };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (request.signal.aborted) {
        controller.close();
        return close();
      }
      request.signal.addEventListener("abort", abort, { once: true });
    },
    async pull(controller) {
      if (closed) return controller.close();
      try {
        const buffer = new Uint8Array(Math.min(64 * 1024, end - position + 1));
        const { bytesRead } = await file.read(buffer, 0, buffer.length, position);
        if (closed) return;
        if (bytesRead === 0) throw new Error("Media ended before the requested range");
        controller.enqueue(buffer.subarray(0, bytesRead));
        position += bytesRead;
        if (position > end) {
          controller.close();
          await close();
        }
      } catch (error) {
        if (!closed) controller.error(error);
        await close();
      }
    },
    cancel: close,
  });
  return new Response(body, { status, headers });
}

export function GET(request: Request, context: Context) {
  return serve(request, context, true);
}

export function HEAD(request: Request, context: Context) {
  return serve(request, context, false);
}
