import { courseHeaders, openCourseLesson } from "@/lib/course-pack";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const result = await openCourseLesson(request, (await context.params).id);
  if (result instanceof Response) return result;
  await result.video?.file.close();
  return Response.json(result.lesson, { headers: courseHeaders });
}
