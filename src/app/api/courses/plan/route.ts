import { isAbsolute } from "node:path";
import { bookSchema } from "@deeplistener/course-kit/plan";
import { courseHeaders, isCourseRequest } from "@/lib/course-pack";
import { studyPlan } from "@/lib/course-progress";

const reply = (code: number, body: unknown = null) =>
  Response.json(body, { status: code, headers: courseHeaders });
function allowed(request: Request) {
  return isAbsolute(process.env.DEEPLISTENER_COURSE_PACK ?? "") && isCourseRequest(request);
}
export function GET(request: Request) {
  if (!allowed(request)) return reply(403);
  try {
    return reply(200, studyPlan());
  } catch {
    return reply(500);
  }
}
export async function POST(request: Request) {
  if (!allowed(request) || !request.headers.has("origin")) return reply(403);
  if (Number(request.headers.get("content-length") ?? Infinity) > 512 * 1024) return reply(413);
  const result = bookSchema.safeParse(await request.json().catch(() => null));
  if (
    !result.success ||
    result.data.receipts.length ||
    result.data.goals.length + result.data.checks.length !== 1
  )
    return reply(400);
  try {
    return reply(200, studyPlan(result.data));
  } catch {
    return reply(500);
  }
}
