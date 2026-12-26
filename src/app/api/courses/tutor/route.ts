import { isAbsolute } from "node:path";
import { z } from "zod";
import { coachInput, providers } from "@deeplistener/coach";
import { courseHeaders, isCourseRequest } from "@/lib/course-pack";
import { askTutor, BodyTooLarge, readLimitedJson, TutorBusy, tutorModels } from "@/lib/tutor-providers";

import { SubscriptionUnavailable } from "@/lib/tutor-subscriptions";

const submission = z
  .strictObject({
    input: coachInput,
    provider: z.enum(providers),
    consent: z.literal(true),
    goBalanceOff: z.literal(true).optional(),
  })
  .refine((r) => r.provider !== "opencodeGo" || (r.input.mode === "code" && r.goBalanceOff === true));

function allowed(request: Request) {
  return isAbsolute(process.env.DEEPLISTENER_COURSE_PACK ?? "") && isCourseRequest(request);
}

function reply(status: number, value: unknown = null) {
  return Response.json(value, { status, headers: courseHeaders });
}

export async function GET(request: Request) {
  const sameOrigin =
    request.headers.has("origin") || request.headers.get("sec-fetch-site") === "same-origin";
  if (!allowed(request) || !sameOrigin) return reply(403);
  return reply(
    200,
    await tutorModels(request.signal, new URL(request.url).searchParams.get("usage") === "1"),
  );
}

export async function POST(request: Request) {
  if (!allowed(request) || !request.headers.has("origin")) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return reply(415);

  let body: unknown;
  try {
    body = await readLimitedJson(request, 64 * 1024);
  } catch (error) {
    return reply(error instanceof BodyTooLarge ? 413 : 400);
  }
  const parsed = submission.safeParse(body);
  if (!parsed.success) return reply(400);

  try {
    const { input, provider } = parsed.data;
    const feedback = await askTutor(input, provider, request.signal);
    if (!feedback) return reply(503, { error: "所选模型当前不可用，请检查配置或本地服务。" });
    return reply(200, feedback);
  } catch (error) {
    if (error instanceof SubscriptionUnavailable) return reply(412);
    if (error instanceof TutorBusy) return reply(429);
    if (error instanceof Error && error.name === "TimeoutError") return reply(504);
    return reply(502, { error: "未能获取有效反馈，请稍后重试。" });
  }
}
