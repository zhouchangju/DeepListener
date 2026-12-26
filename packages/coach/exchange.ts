import { z } from "zod";
import { coachInput, coachOutput, providers, type CoachInput, type Feedback } from "./index";
export const ticket = z
  .strictObject({
    id: z.uuid(),
    created: z.number().int().nonnegative(),
    task: z.string().max(110),
    input: coachInput,
    feedback: coachOutput
      .extend({
        provider: z.enum(providers),
        model: z.string().max(160),
        at: z.number().int().nonnegative(),
      })
      .optional(),
  })
  .refine(
    ({ input, feedback }) =>
      !feedback ||
      (input.source.includes(feedback.quote) && input.attempt.includes(feedback.learnerQuote)),
  );
export type Ticket = z.infer<typeof ticket>;
export function inbox(fields: Record<string, string>, lesson: string) {
  const rows: Ticket[] = [];
  for (const [key, raw] of Object.entries(fields)) {
    if (!key.startsWith("coach.ticket.")) continue;
    try {
      const row = ticket.safeParse(JSON.parse(raw));
      if (row.success && row.data.input.lessonId === lesson && key === "coach.ticket." + row.data.id)
        rows.push(row.data);
    } catch {
      /* Malformed imported notes never become instructions. */
    }
  }
  return rows.sort((a, b) => b.created - a.created);
}
export function saveTicket(
  fields: Record<string, string>,
  task: string,
  input: CoachInput,
  feedback?: Feedback,
  prior?: Ticket,
) {
  const existing = inbox(fields, input.lessonId);
  const key = JSON.stringify(coachInput.parse(input));
  const same = existing.find(
    (t) =>
      t.task === task &&
      JSON.stringify(t.input) === key &&
      (!t.feedback ||
        (feedback &&
          ((t.id === prior?.id && t.feedback.provider === feedback.provider) ||
            JSON.stringify(t.feedback) === JSON.stringify(ticket.shape.feedback.parse(feedback))))),
  );
  if (!same && existing.length >= 12) throw Error("本课已留存 12 条，请先移除不需要的答疑。");
  const row = ticket.parse({
    task,
    input,
    feedback,
    created: same?.created ?? Date.now(),
    id: same?.id ?? crypto.randomUUID(),
  });
  return { ...fields, ["coach.ticket." + row.id]: JSON.stringify(row) };
}
