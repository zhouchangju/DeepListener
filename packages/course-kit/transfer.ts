import { bookSchema, hasData, type Book } from "./plan/model";
import { z } from "zod";
import { emptyProgress } from "./index";
import { lessonId, progressSchema, publicLesson, type Progress } from "./schema";

export const maxTransferBytes = 12 * 1024 * 1024;
export const maxPackBytes = 32 * 1024 * 1024;
const stamp = z.int().nonnegative();
const revision = z.strictObject({
  id: z.uuid(),
  parent: z.uuid().nullable(),
  origin: z.enum(["desktop", "mobile"]),
  at: stamp,
  progress: progressSchema,
});
export type Revision = z.infer<typeof revision>;
export const historySchema = z
  .strictObject({
    lesson: lessonId,
    head: z.uuid(),
    entries: z.array(revision).min(1).max(4096),
  })
  .refine((h) => {
    const known = new Map<string, Revision>();
    for (const rev of h.entries) {
      if (known.has(rev.id)) return false;
      if (rev.parent) {
        const prev = known.get(rev.parent);
        if (!prev || !preservesFirst(prev.progress, rev.progress)) return false;
      }
      known.set(rev.id, rev);
    }
    return known.has(h.head) && !h.entries.some((item) => item.parent === h.head);
  });
export type History = z.infer<typeof historySchema>;
export const transferSchema = z
  .strictObject({
    kind: z.literal("deeplistener.attempts"),
    version: z.literal(1),
    histories: z.array(historySchema).min(1).max(100),
  })
  .refine((x) => new Set(x.histories.map((h) => h.lesson)).size === x.histories.length);
const plannedTransfer = z
  .strictObject({
    kind: z.literal("deeplistener.attempts"),
    version: z.literal(2),
    histories: z.array(historySchema).max(100),
    plan: bookSchema,
  })
  .refine(
    (x) =>
      new Set(x.histories.map((h) => h.lesson)).size === x.histories.length &&
      (x.histories.length > 0 || hasData(x.plan)),
  );
export function transfer(histories: History[], plan?: Book) {
  const result =
    plan && hasData(plan)
      ? plannedTransfer.parse({ kind: "deeplistener.attempts", version: 2, histories, plan })
      : transferSchema.parse({ kind: "deeplistener.attempts", version: 1, histories });
  if (new TextEncoder().encode(JSON.stringify(result)).length > maxTransferBytes)
    throw Error("请分课节导出记录");
  return result;
}

export const pocketLesson = z
  .strictObject({
    content: publicLesson,
    excerpt: z
      .strictObject({
        offset: z.number().nonnegative(),
        duration: z.number().positive().max(300),
        mp3: z
          .string()
          .min(1)
          .max(5_000_000)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      })
      .nullable(),
    sourceVersion: z.string().min(1).max(120),
  })
  .refine(({ content, excerpt }) =>
    excerpt
      ? content.timed &&
        excerpt.offset + excerpt.duration <= content.duration + 1 &&
        content.cues.every(
          (c) => c.startTime >= excerpt.offset && c.endTime <= excerpt.offset + excerpt.duration + 0.1,
        )
      : !content.timed,
  );
export type PocketLesson = z.infer<typeof pocketLesson>;
export const pocketSchema = z
  .strictObject({
    kind: z.literal("deeplistener.lessons"),
    version: z.literal(1),
    lessons: z.array(pocketLesson).min(1).max(100),
  })
  .refine((x) => new Set(x.lessons.map((r) => r.content.id)).size === x.lessons.length);

export function parsePrivateFile(text: string) {
  if (new TextEncoder().encode(text).byteLength > maxPackBytes) throw Error("文件超出容量限制");
  const raw = JSON.parse(text, (key, item) => {
    if (key === "prototype" || Object.hasOwn(Object.prototype, key)) throw Error("不支持的字段");
    return item;
  });
  if (raw?.kind === "deeplistener.lessons") return pocketSchema.parse(raw);
  if (new TextEncoder().encode(text).length > maxTransferBytes) throw Error("学习记录过大");
  return raw?.version === 2 ? plannedTransfer.parse(raw) : transferSchema.parse(raw);
}
export function preservesFirst(before: Progress, after: Progress) {
  return Object.entries(before.fields).every(([key, value]) => {
    const locked =
      key.endsWith(".first") ||
      (before.fields["read.reviewed"] === "yes" &&
        (key === "read.initial" || key === "read.reviewed")) ||
      (key === "read.assisted" && value === "yes");
    return !locked || after.fields[key] === value;
  });
}
function comparable(p: Progress) {
  return JSON.stringify({
    ...p,
    tab: "watch",
    time: 0,
    paragraph: 0,
    updated: 0,
    fields: Object.fromEntries(
      Object.entries(p.fields).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  });
}
export function active(history: History) {
  return history.entries.find((e) => e.id === history.head)!.progress;
}
export function forks(history: History) {
  const previous = new Set(history.entries.map((e) => e.parent));
  return history.entries.filter((e) => !previous.has(e.id) && e.id !== history.head);
}
// Permanent identities are created at exchange boundaries, never on each keystroke.
export function checkpoint(
  lesson: string,
  progress: Progress,
  origin: Revision["origin"],
  history?: History,
): History | undefined {
  const previous = history ? active(history) : emptyProgress();
  if (comparable(previous) === comparable(progress)) return history;
  if (!preservesFirst(previous, progress)) throw Error("不能覆盖已提交的首稿");
  const row: Revision = {
    id: crypto.randomUUID(),
    parent: history?.head ?? null,
    origin,
    at: Date.now(),
    progress: { ...progress, updated: 0 },
  };
  return historySchema.parse({ lesson, head: row.id, entries: [...(history?.entries ?? []), row] });
}
export function merge(local: History | undefined, remote: History) {
  if (!local) return { history: remote, added: remote.entries.length };
  if (local.lesson !== remote.lesson) throw Error("课节不匹配");
  const all = new Map(local.entries.map((e) => [e.id, e]));
  for (const e of remote.entries) {
    const old = all.get(e.id);
    if (old && JSON.stringify(old) !== JSON.stringify(e)) throw Error("记录编号冲突");
    all.set(e.id, e);
  }
  // Advance a branch only via causal ancestry. Clocks on two devices can disagree.
  const children = new Set([...all.values()].map((e) => e.parent));
  let head = local.head;
  if (children.has(head)) {
    const candidates = [...all.values()].filter((e) => !children.has(e.id));
    const descendant = candidates.find((e) => {
      let r: Revision | undefined = e;
      while (r?.parent && r.parent !== local.head) r = all.get(r.parent);
      return r?.parent === local.head;
    });
    if (descendant) head = descendant.id;
  }
  return {
    history: historySchema.parse({ lesson: local.lesson, head, entries: [...all.values()] }),
    added: all.size - local.entries.length,
  };
}
