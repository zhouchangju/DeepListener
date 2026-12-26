import { z } from "zod";

export const courses = {
  CS6750: { prefix: "h", lessons: 27, name: "Human-Computer Interaction", short: "HCI" },
  CS7646: { prefix: "m", lessons: 36, name: "Machine Learning for Trading", short: "ML4T" },
} as const;

const course = z.enum(Object.keys(courses) as [keyof typeof courses, ...(keyof typeof courses)[]]);
export const lessonId = z
  .string()
  .regex(/^[a-z][0-9]{2}$/)
  .refine((id) =>
    Object.values(courses).some(
      (c) => id[0] === c.prefix && Number(id.slice(1)) >= 1 && Number(id.slice(1)) <= c.lessons,
    ),
  );
const text = z.string().min(1);
const unit = z.object({ title: text, body: text, prompt: text, review: text });
const cue = z
  .object({ startTime: z.number().nonnegative(), endTime: z.number().positive(), text })
  .refine((c) => c.startTime < c.endTime);
const summary = z.object({
  id: lessonId,
  course,
  title: text,
  code: text,
  duration: z.number().positive(),
  timed: z.boolean(),
});
function validCourse(s: z.infer<typeof summary>) {
  return courses[s.course].prefix === s.id[0];
}
export const indexSchema = z
  .array(summary.refine(validCourse))
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length);

// The projection strips file paths and any other private fields before serving JSON.
export const publicLesson = summary
  .extend({
    cues: z.array(cue),
    transcript: text,
    reading: unit,
    writing: unit.nullable(),
    workshop: z.int().min(1).max(20),
    variants: z.object({ easy: text, advanced: text, zh: text }).optional(),
  })
  .refine(validCourse)
  .refine(
    (row) =>
      row.timed === row.cues.length > 0 &&
      row.cues.every(
        (c, i) => c.endTime <= row.duration + 1 && (!i || c.startTime >= row.cues[i - 1].startTime),
      ),
  );
export const packRecord = publicLesson.safeExtend({
  version: z.literal(1).default(1),
  videoPath: z.unknown().optional(),
});

const integer = z.int().nonnegative();
const seconds = z.number().min(0).max(86400);
const card = z.strictObject({
  id: text.max(128),
  text: text.max(16384),
  time: seconds.optional(),
  note: z.string().max(16384).optional(),
  created: integer,
  due: integer,
  reps: integer.max(1_000_000),
});
export const progressSchema = z.strictObject({
  tab: z.enum(["watch", "read", "write", "review"]),
  time: seconds,
  paragraph: integer.max(1_000_000),
  notes: z.string().max(100000),
  cards: z.array(card).max(500),
  fields: z.record(text.max(128), z.string().max(100000)).refine((f) => Object.keys(f).length <= 4096),
  updated: integer,
});
export type CourseId = z.infer<typeof course>;
export type LessonSummary = z.infer<typeof summary>;
export type Cue = z.infer<typeof cue>;
export type TextUnit = z.infer<typeof unit>;
export type Lesson = z.infer<typeof publicLesson> & { mediaAvailable: boolean };
export type Card = z.infer<typeof card>;
export type Progress = z.infer<typeof progressSchema>;
export type Tab = Progress["tab"];
