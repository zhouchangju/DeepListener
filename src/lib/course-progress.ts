import {
  bookSchema,
  combine,
  emptyBook,
  observations,
  hasData,
  forExchange,
  type Book,
} from "@deeplistener/course-kit/plan";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Progress } from "@deeplistener/course-kit";
import { z } from "zod";
import { resolveDataRoot, runtimeStateDirectory } from "@/lib/runtime-paths";

import {
  active,
  checkpoint,
  historySchema,
  merge,
  preservesFirst,
  transfer,
  type History,
} from "@deeplistener/course-kit/transfer";
import { lessonId, progressSchema } from "@deeplistener/course-kit/schema";

const integer = z.int().nonnegative();
export const progressWrite = z.strictObject({ id: lessonId, progress: progressSchema });
const storedRow = z.object({ id: lessonId, body: z.string(), updated: integer });

function withDatabase<T>(run: (db: DatabaseSync) => T): T {
  const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite") | undefined;
  if (!sqlite) throw new Error("SQLite unavailable");
  const dir = path.join(runtimeStateDirectory(resolveDataRoot()), "course-study");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new sqlite.DatabaseSync(path.join(dir, "progress.sqlite"));
  try {
    db.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS study_plan (id INTEGER PRIMARY KEY CHECK (id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS course_history (
        lesson TEXT PRIMARY KEY, journal TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS progress (
        id TEXT PRIMARY KEY, updated INTEGER NOT NULL, body TEXT NOT NULL
      );
    `);
    return run(db);
  } finally {
    db.close();
  }
}

function readPlan(db: DatabaseSync): Book {
  const row = db.prepare("SELECT data FROM study_plan WHERE id=1").get();
  return row
    ? bookSchema.parse(JSON.parse(z.object({ data: z.string() }).parse(row).data))
    : emptyBook();
}
function writePlan(db: DatabaseSync, book: Book) {
  db.prepare("INSERT OR REPLACE INTO study_plan (id,data) VALUES (1,?)").run(
    JSON.stringify(bookSchema.parse(book)),
  );
}
export function studyPlan(delta?: Book) {
  return withDatabase((db) => {
    if (!delta) return readPlan(db);
    db.exec("BEGIN IMMEDIATE");
    try {
      const next = combine(readPlan(db), delta);
      writePlan(db, next);
      db.exec("COMMIT");
      return next;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
}

export function readCourseProgress() {
  return withDatabase((db) => {
    const rows = db.prepare("SELECT id, updated, body FROM progress ORDER BY updated DESC").all();
    const byId: Record<string, Progress> = {};
    let last: string | null = null;
    for (const row of rows) {
      const { id, body, updated } = storedRow.parse(row);
      byId[id] = progressSchema.parse({ ...JSON.parse(body), updated });
      last ??= id;
    }
    return { last, byId };
  });
}

export function saveCourseProgress({ id, progress }: z.infer<typeof progressWrite>): Progress | null {
  const { updated, ...body } = progress;
  return withDatabase((db) => {
    let before: Progress | undefined;
    if (updated > 0) {
      const row = db
        .prepare("SELECT id, body, updated FROM progress WHERE id = ? AND updated = ?")
        .get(id, updated);
      if (!row) return null;
      before = progressSchema.parse({ ...JSON.parse(storedRow.parse(row).body), updated });
      if (!preservesFirst(before, progress)) return null;
    }
    const receipts = observations(id, before, progress);
    if (receipts.length) db.exec("BEGIN IMMEDIATE");
    try {
      const result = db
        .prepare(
          `
      INSERT OR REPLACE INTO progress (id, updated, body)
      SELECT ?, MAX(?, COALESCE((SELECT MAX(updated) FROM progress), 0) + 1), ?
      WHERE COALESCE((SELECT updated FROM progress WHERE id = ?), 0) = ?
      RETURNING updated
    `,
        )
        .get(id, Date.now(), JSON.stringify(body), id, updated);
      if (result === undefined) {
        if (receipts.length) db.exec("ROLLBACK");
        return null;
      }
      if (receipts.length) {
        writePlan(db, combine(readPlan(db), { ...emptyBook(), receipts }));
        db.exec("COMMIT");
      }
      return { ...body, ...z.object({ updated: integer }).parse(result) };
    } catch (error) {
      if (receipts.length) db.exec("ROLLBACK");
      throw error;
    }
  });
}

// Persist the local checkpoint, imported branches and active draft as one unit.
// Only a descendant may advance the current draft. A second import is a no-op.
export function exchangeProgress(incoming: History[] | null, only?: string, importedPlan?: Book) {
  return withDatabase((db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const byLesson = new Map((incoming ?? []).map((h) => [h.lesson, h]));
      const previous = db
        .prepare("SELECT id, body, updated FROM progress")
        .all()
        .map((row) => storedRow.parse(row));
      const ids = incoming
        ? [...byLesson.keys()]
        : previous.map((row) => row.id).filter((id) => !only || id === only);
      const histories: History[] = [];
      let added = 0;
      for (const id of ids) {
        const row = previous.find((r) => r.id === id);
        const snapshot = row
          ? progressSchema.parse({ ...JSON.parse(row.body), updated: row.updated })
          : null;
        const saved = db.prepare("SELECT journal FROM course_history WHERE lesson=?").get(id);
        let current = saved
          ? historySchema.parse(JSON.parse(z.object({ journal: z.string() }).parse(saved).journal))
          : undefined;
        if (snapshot) current = checkpoint(id, snapshot, "desktop", current);
        const remote = byLesson.get(id);
        if (remote) {
          const result = merge(current, remote);
          added += result.added;
          if (current?.head !== result.history.head) {
            const next = active(result.history);
            if (snapshot && !preservesFirst(snapshot, next)) throw Error("First draft conflict");
            db.prepare(
              `INSERT OR REPLACE INTO progress (id,updated,body)
              SELECT ?,MAX(?,COALESCE(MAX(updated),0)+1),? FROM progress`,
            ).run(
              id,
              Date.now(),
              JSON.stringify({
                ...next,
                time: snapshot?.time ?? next.time,
                tab: snapshot?.tab ?? next.tab,
                paragraph: snapshot?.paragraph ?? next.paragraph,
              }),
            );
          }
          current = result.history;
        }
        if (!current) continue;
        db.prepare("INSERT OR REPLACE INTO course_history (lesson,journal) VALUES (?,?)").run(
          id,
          JSON.stringify(current),
        );
        histories.push(current);
      }
      const previousBook = readPlan(db);
      const plan = importedPlan ? combine(previousBook, importedPlan) : previousBook;
      const planChanged = JSON.stringify(plan) !== JSON.stringify(previousBook);
      if (planChanged) writePlan(db, plan);
      const selected = forExchange(plan, only);
      const file =
        histories.length || (selected && hasData(selected)) ? transfer(histories, selected) : null;
      db.exec("COMMIT");
      return { file, added, planChanged };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
}
