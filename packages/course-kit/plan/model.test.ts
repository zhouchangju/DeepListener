import { activities } from "./model";
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyProgress } from "../index";
import { active, checkpoint, parsePrivateFile, transfer } from "../transfer";
import {
  actions,
  addDays,
  allEvidence,
  bookSchema,
  combine,
  emptyBook,
  entries,
  evidence,
  forExchange,
  guidedTasks,
  observations,
  record,
  revision,
  schedule,
  summarize,
  today,
  type Goal,
} from "./model";

const start = "2026-12-26",
  due = "2027-01-01";
const tasks = guidedTasks(
  ["h01", "m09"],
  ["read", "write"],
  { watch: 10, read: 20, write: 15, review: 5 },
  start,
);
function sample(): Goal {
  return {
    id: crypto.randomUUID(),
    ...revision(),
    archived: false,
    title: "读写",
    start,
    due,
    tasks: schedule(tasks, start, due, "daily"),
  };
}

test("inclusive dates cross years and use local calendar days", () => {
  assert.equal(today(new Date(2026, 11, 26, 0, 10)), start);
  assert.equal(addDays(start, 6), due);
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(
    schedule(tasks, start, due, "weekend").map((t) => t.date),
    [start, start, "2026-12-27", "2026-12-27"],
  );
  assert.equal(schedule(tasks, start, due, "weekday")[0].date, "2026-12-28");
  assert.throws(() => schedule(tasks, start, start, "weekday"));
  assert.throws(() => schedule(tasks, due, start, "daily"));
});
test("legacy work counts for coverage without making a false activity today", () => {
  const previous = {
    ...emptyProgress(),
    time: 100,
    notes: "partial",
    fields: { "read.initial": "My answer", "read.reviewed": "yes", "read.assisted": "yes" },
  };
  assert.deepEqual(observations("h01", previous, { ...previous, updated: 36, time: 12 }), []);
  const records = allEvidence(emptyBook(), { h01: previous });
  assert.equal(records[0].date, "");
  const result = summarize(entries(sample(), emptyBook(), records), start);
  assert.equal(result.complete, 1);
  assert.equal(result.minutes, 50);
  assert.equal(result.next?.kind, "write");
  assert.equal(result.percent, 25);
  assert.equal(result.late, 0);
});
test("navigation, vocabulary capture and drafts alone cannot create learning receipts", () => {
  const p = {
    ...emptyProgress(),
    fields: { "read.initial": "partial", "write.foo.draft": "I drafted something." },
    time: 400,
    paragraph: 4,
    cards: [{ id: "c", text: "a", due: 0, created: 0, reps: 0 }],
  };
  assert.equal(evidence("h01", p, start).length, 0);
  const first = {
    ...p,
    fields: { ...p.fields, "write.foo.first": "My first paragraph.", "rating:c": "again" },
    cards: [{ ...p.cards[0], reps: 1 }],
  };
  const book = record(emptyBook(), "h01", p, first, start);
  assert.deepEqual(
    book.receipts.map((r) => r.kind),
    ["write", "review"],
  );
  assert.equal(book.receipts[1].signal, "again");
  const second = {
    ...first,
    fields: { ...first.fields, "write.foo.retry": "My second paragraph.", "rating:c": "good" },
    cards: [{ ...p.cards[0], reps: 2 }],
  };
  const revised = record(book, "h01", first, second, due);
  assert.equal(revised.receipts.length, 4);
  assert.deepEqual(
    revised.receipts.map((r) => r.date),
    [start, start, due, due],
  );
  assert.equal(record(revised, "h01", second, second, due), revised);
  assert.equal(allEvidence(revised, { h01: second }).length, 4);
  assert.equal(actions.write.minutes, 20);
});
test("checks and independent edits converge; undo survives repeated imports", () => {
  const goal = sample(),
    tick = { goal: goal.id, task: tasks[0].id, date: start, ...revision() };
  const a = { goals: [goal], checks: [tick], receipts: [] };
  const b = {
    goals: [{ ...goal, title: "改名", ...revision(goal) }],
    checks: [{ ...tick, task: tasks[1].id, ...revision() }],
    receipts: [],
  };
  const merged = combine(a, b);
  assert.equal(merged.goals[0].title, "改名");
  assert.equal(summarize(entries(goal, merged, []), due).complete, 2);
  const undone = combine(merged, {
    ...emptyBook(),
    checks: [{ ...tick, date: null, ...revision(tick) }],
  });
  assert.deepEqual(combine(undone, a), undone);
  assert.equal(summarize(entries(goal, undone, []), due).complete, 1);
  const auto = [{ lesson: "h01", key: "read", kind: "read" as const, date: start }];
  assert.equal(summarize(entries(goal, a, auto), due).complete, 1);
  assert.equal(entries(goal, a, auto)[0].manual, false);
});
test("goals-only transfer, v1 compatibility, one-lesson isolation and validation", () => {
  const plan = { ...emptyBook(), goals: [sample()] };
  const file = transfer([], plan);
  assert.equal(file.version, 2);
  assert.deepEqual(parsePrivateFile(JSON.stringify(file)), file);
  assert.equal(forExchange(plan, "m09")!.goals.length, 0);
  const first = checkpoint("h01", { ...emptyProgress(), notes: "note" }, "desktop")!;
  assert.equal(active(first).notes, "note");
  assert.equal(transfer([first], emptyBook()).version, 1);
  assert.throws(() => bookSchema.parse({ ...plan, goals: [{ ...sample(), start: "2026-12-45" }] }));
  assert.throws(() =>
    bookSchema.parse({ ...plan, goals: [{ ...sample(), tasks: [tasks[0], tasks[0]] }] }),
  );
});
test("large goals never display 100 percent while a task remains", () => {
  const g = sample();
  const list = Array.from({ length: 400 }, (_, i) => ({
    ...entries(g, emptyBook(), [])[0],
    done: i !== 0,
  }));
  assert.equal(summarize(list, start).percent, 99);
});

test("finishing tomorrow's task early does not disguise an unfinished task today", () => {
  const goal = sample();
  const plan = {
    ...emptyBook(),
    checks: [{ goal: goal.id, task: goal.tasks[1].id, date: start, ...revision() }],
  };
  const stats = summarize(entries(goal, plan, []), start);
  assert.equal(stats.complete, stats.elapsed);
  assert.equal(stats.dueToday, 1);
  assert.equal(stats.next?.date, start);
});

test("manual tasks appear in the journal without double-credit after a matching submission", () => {
  const g = sample(),
    book = {
      ...emptyBook(),
      goals: [g],
      checks: [{ goal: g.id, task: g.tasks[0].id, date: start, ...revision() }],
    };
  assert.equal(activities(book, [])[0].kind, "manual");
  const inputs = evidence(
    "h01",
    { ...emptyProgress(), fields: { "read.initial": "I understood", "read.reviewed": "yes" } },
    start,
  );
  const journal = activities(book, inputs);
  assert.deepEqual(
    journal.map((e) => e.kind),
    ["read"],
  );
});
