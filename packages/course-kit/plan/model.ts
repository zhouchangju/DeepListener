import { z } from "zod";
import { lessonId, type Progress, type Tab } from "../schema";

export const actions = {
  watch: { label: "精听", verb: "完成精听", minutes: 10 },
  read: { label: "精读", verb: "提交精读自测", minutes: 20 },
  write: { label: "写作", verb: "提交英文首稿", minutes: 20 },
  review: { label: "复习", verb: "复习一张卡片", minutes: 5 },
  custom: { label: "自定", verb: "自定待办", minutes: 15 },
} as const;
export type Action = keyof typeof actions;
const day = z.iso.date();
const mark = z.object({ rev: z.int().positive(), op: z.uuid() });
const item = z
  .strictObject({
    id: z.string().min(1).max(90),
    lesson: lessonId.optional(),
    kind: z.enum(["watch", "read", "write", "review", "custom"]),
    title: z.string().trim().min(1).max(120),
    minutes: z.int().min(1).max(600),
    date: day,
  })
  .refine((t) => t.kind === "custom" || t.lesson != null);
const goal = mark
  .extend({
    id: z.uuid(),
    title: z.string().trim().min(1).max(100),
    start: day,
    due: day,
    archived: z.boolean(),
    tasks: z.array(item).min(1).max(500),
  })
  .refine(
    (g) =>
      g.due >= g.start &&
      g.tasks.every((t) => t.date >= g.start && t.date <= g.due) &&
      new Set(g.tasks.map((t) => t.id)).size === g.tasks.length,
  );
const tick = mark.extend({ goal: z.uuid(), task: z.string().min(1).max(90), date: day.nullable() });
const receipt = z.strictObject({
  lesson: lessonId,
  key: z.string().min(1).max(180),
  date: day,
  kind: z.enum(["read", "write", "review", "watch", "rewrite"]),
  signal: z.enum(["assisted", "again", "good", "reported"]).optional(),
});
export const bookSchema = z.strictObject({
  goals: z.array(goal).max(250),
  checks: z.array(tick).max(20000),
  receipts: z.array(receipt).max(60000),
});
export type Goal = z.infer<typeof goal>;
export type Task = z.infer<typeof item>;
export type Receipt = z.infer<typeof receipt>;
export type Book = z.infer<typeof bookSchema>;
export type Check = z.infer<typeof tick>;
export const emptyBook = (): Book => ({ goals: [], checks: [], receipts: [] });
export const hasData = (book: Book) =>
  !!(book.goals.length || book.checks.length || book.receipts.length);
export function today(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const distance = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
export function studyDays(start: string, due: string, cadence: "daily" | "weekday" | "weekend") {
  const days = distance(start, due);
  if (!Number.isFinite(days) || days < 0 || days > 3652)
    throw Error("请设置有效起止日，跨度不超过十年。");
  const dates = Array.from({ length: days + 1 }, (_, i) => addDays(start, i)).filter((d) => {
    const n = new Date(d).getUTCDay();
    return cadence === "daily" || (cadence === "weekday" ? n > 0 && n < 6 : n === 0 || n === 6);
  });
  if (!dates.length) throw Error("这段时间没有选中的学习日，请调整日期或频率。");
  return dates;
}
export function schedule<T extends Task>(
  tasks: T[],
  start: string,
  due: string,
  cadence: "daily" | "weekday" | "weekend",
) {
  const dates = studyDays(start, due, cadence);
  return tasks.map((t, i) => ({ ...t, date: dates[Math.floor((i * dates.length) / tasks.length)] }));
}
export function revision(previous?: { rev: number }) {
  return { rev: (previous?.rev ?? 0) + 1, op: crypto.randomUUID() };
}
function union<T>(rows: T[], key: (t: T) => string, prefer: (a: T, b: T) => boolean) {
  const result = new Map<string, T>();
  for (const row of rows) {
    const k = key(row),
      last = result.get(k);
    if (!last || prefer(row, last)) result.set(k, row);
  }
  return [...result.values()];
}
function newer(a: { rev: number; op: string }, b: { rev: number; op: string }) {
  return a.rev > b.rev || (a.rev === b.rev && a.op > b.op);
}
export const receiptKey = (r: Receipt) => r.lesson + ":" + r.kind + ":" + r.key;
export const checkKey = (c: Pick<Check, "goal" | "task">) => c.goal + ":" + c.task;
// Goal settings and individual checkboxes are independent versioned edits.
// Evidence is a set, never a running total or the date a file was opened.
export function combine(a: Book, b: Book): Book {
  return {
    goals: union([...a.goals, ...b.goals], (g) => g.id, newer),
    checks: union([...a.checks, ...b.checks], checkKey, newer),
    receipts: union(
      [...a.receipts, ...b.receipts],
      receiptKey,
      (x, y) => x.date < y.date || (x.date === y.date && (x.signal ?? "") > (y.signal ?? "")),
    ),
  };
}
export function evidence(id: string, p: Progress | undefined, date: string): Receipt[] {
  if (!p) return [];
  const f = p.fields,
    result: Receipt[] = [];
  if (f["watch.finished"] === "yes")
    result.push({ lesson: id, key: "listen", date, kind: "watch", signal: "reported" });
  if (f["read.reviewed"] === "yes" && f["read.initial"]?.trim()) {
    result.push({
      lesson: id,
      key: "response",
      date,
      kind: "read",
      ...(f["read.assisted"] === "yes" ? { signal: "assisted" as const } : {}),
    });
    if (f["read.revised"]?.trim() && f["read.revised"].trim() !== f["read.initial"].trim())
      result.push({ lesson: id, key: "reading", date, kind: "rewrite" });
  }
  for (const [key, value] of Object.entries(f)) {
    if (!key.startsWith("write.") || !key.endsWith(".first") || !value.trim()) continue;
    result.push({ lesson: id, key, date, kind: "write" });
    const retry = f[key.slice(0, -6) + ".retry"]?.trim();
    if (retry && retry !== value.trim() && (retry.match(/[a-z]+/gi)?.length ?? 0) >= 3)
      result.push({ lesson: id, key, date, kind: "rewrite" });
  }
  for (const card of p.cards) {
    if (!card.reps) continue;
    const rating = f["rating:" + card.id];
    result.push({
      lesson: id,
      key: card.id + "." + card.reps,
      kind: "review",
      date,
      ...(rating === "again" || rating === "good" ? { signal: rating } : {}),
    });
  }
  return result;
}
export function observations(id: string, before: Progress | undefined, after: Progress, date = today()) {
  const previous = new Set(evidence(id, before, date).map(receiptKey));
  return evidence(id, after, date).filter((r) => !previous.has(receiptKey(r)));
}
export function allEvidence(book: Book, byId: Record<string, Progress>) {
  const found = new Map(book.receipts.map((r) => [receiptKey(r), r]));
  const graded = new Set(
    book.receipts
      .filter((r) => r.kind === "review")
      .map((r) => r.lesson + ":" + r.key.slice(0, r.key.lastIndexOf("."))),
  );
  for (const [id, p] of Object.entries(byId)) {
    const rows = evidence(id, p, "");
    for (const r of rows) {
      if (r.kind === "review" && graded.has(r.lesson + ":" + r.key.slice(0, r.key.lastIndexOf("."))))
        continue;
      if (!found.has(receiptKey(r))) found.set(receiptKey(r), r);
    }
  }
  return [...found.values()];
}
export type Entry = Task & { done: boolean; manual: boolean; finished: string | null; source?: Receipt };
export function entries(g: Goal, book: Book, events: Receipt[]): Entry[] {
  const manual = new Map(book.checks.filter((c) => c.goal === g.id).map((c) => [c.task, c.date]));
  const earliest = new Map<string, Receipt>();
  for (const r of events) {
    const key = r.lesson + ":" + r.kind,
      prev = earliest.get(key);
    if (!prev || r.date < prev.date) earliest.set(key, r);
  }
  return g.tasks
    .map((t) => {
      const source = earliest.get(t.lesson + ":" + t.kind);
      const checked = manual.get(t.id);
      return {
        ...t,
        done: !!(source || checked),
        manual: !!checked && !source,
        finished: source?.date ?? checked ?? null,
        source,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function summarize(items: Entry[], date: string) {
  const complete = items.filter((t) => t.done).length,
    remaining = items.filter((t) => !t.done);
  const elapsed = items.filter((t) => t.date <= date).length;
  return {
    complete,
    total: items.length,
    elapsed,
    remaining: remaining.length,
    late: remaining.filter((t) => t.date < date).length,
    dueToday: remaining.filter((t) => t.date === date).length,
    minutes: remaining.reduce((n, t) => n + t.minutes, 0),
    next: remaining[0],
    percent: !items.length
      ? 0
      : complete === items.length
        ? 100
        : Math.min(99, Math.round((100 * complete) / items.length)),
  };
}
export function guidedTasks(
  ids: string[],
  modes: Tab[],
  minutes: Record<Tab, number>,
  date: string,
): Task[] {
  return ids.flatMap((id) =>
    modes.map((kind) => ({
      id: id + "-" + kind,
      lesson: id,
      kind,
      title: actions[kind].verb,
      minutes: minutes[kind],
      date,
    })),
  );
}

export function record(
  book: Book,
  id: string,
  before: Progress | undefined,
  after: Progress,
  date = today(),
) {
  const receipts = observations(id, before, after, date);
  return receipts.length ? combine(book, { ...emptyBook(), receipts }) : book;
}
export function forExchange(book: Book | undefined, only?: string) {
  if (!book || !only) return book;
  return { ...emptyBook(), receipts: book.receipts.filter((r) => r.lesson === only) };
}

// Keep self-reported work visible, but never use it to satisfy another goal.
export function activities(book: Book, events: Receipt[]) {
  const manual = book.goals.flatMap((goal) =>
    entries(goal, book, events)
      .filter((t) => t.manual && t.finished)
      .map((t) => ({
        kind: "manual" as const,
        lesson: t.lesson ?? "",
        date: t.finished!,
        signal: "reported" as const,
        title: t.title,
        key: goal.id + ":" + t.id,
      })),
  );
  return [...events, ...manual];
}
