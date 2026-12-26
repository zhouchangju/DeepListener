import test from "node:test";
import assert from "node:assert/strict";
import { emptyProgress, type LessonSummary } from "@deeplistener/course-kit";
import { allEvidence, combine, emptyBook, entries, today } from "@deeplistener/course-kit/plan";
import { conceptPaths, goalDelta, recapInput, reflection } from "./reflection-model";

const now = new Date(2026, 11, 26, 14).getTime();
const date = today(new Date(now));
const row: LessonSummary = {
  id: "h01",
  title: "Synthetic lesson",
  course: "CS6750",
  code: "test",
  duration: 120,
  timed: true,
};
const other = { ...row, id: "h05", title: "Other lesson" };
const reading = {
  ...emptyProgress(),
  fields: { "read.initial": "Private response", "read.reviewed": "yes" },
};

test("rolling week is inclusive, scoped to available lessons and excludes undated or future work", () => {
  const book = emptyBook();
  book.receipts = [
    { lesson: "h01", kind: "read", signal: "assisted", date: "2026-12-20", key: "response" },
    { lesson: "h01", kind: "review", signal: "again", date, key: "private-key" },
    { lesson: "h01", kind: "watch", date: "2026-12-19", key: "listen" },
    { lesson: "h01", kind: "write", date: "2026-12-27", key: "future" },
    { lesson: "m01", kind: "read", date, key: "unavailable" },
  ];
  const state = reflection([row, other], { h01: reading, h05: reading }, book, "h01", now);
  assert.deepEqual(state.counts, {
    days: 2,
    lessons: 1,
    read: 1,
    assisted: 1,
    review: 1,
    again: 1,
    write: 0,
    rewrite: 0,
    watch: 0,
  });
  assert.equal(state.totals.get("h01"), 3);
  assert.equal(state.totals.get("h05"), 1);
  const input = recapInput("h01", state.counts);
  assert.equal(input.mode, "recap");
  assert.equal(input.previous + input.attempt, "");
  assert.doesNotMatch(JSON.stringify(input), /private|synthetic|2026|h05/i);
});

test("curated paths preserve relation order and only link to supplied titles and ids", () => {
  const groups = conceptPaths([row, other, { ...row, id: "m31", course: "CS7646" }]);
  assert.deepEqual(groups[0].lessons, [other, row]);
  assert.ok(groups[0].total > 2);
  assert.ok(groups.find((g) => g.name.includes("强化学习"))?.lessons.some((r) => r.id === "m31"));
  assert.deepEqual(conceptPaths([]), []);
});

test("no practice implied by AI fields or manual ticks, no goal with an empty catalog", () => {
  const book = emptyBook();
  const byId = { h01: { ...emptyProgress(), fields: { "coach.result": "excellent" } } };
  assert.equal(reflection([], byId, book, row.id, now).step, undefined);
  const state = reflection([row], byId, book, row.id, now);
  assert.equal(state.counts.days, 0);
  assert.equal(state.step?.tab, "read");
  const delta = goalDelta(state.step!, date);
  const goal = delta.goals[0];
  delta.checks.push({ goal: goal.id, task: goal.tasks[0].id, rev: 1, op: crypto.randomUUID(), date });
  assert.equal(reflection([row], byId, delta, row.id, now).counts.days, 0);
  assert.deepEqual(book, emptyBook());
});

test("new first draft goal is a one-item delta and an existing plan suppresses a duplicate", () => {
  const byId = { h01: reading };
  const state = reflection([row], byId, emptyBook(), row.id, now);
  assert.equal(state.step?.tab, "write");
  const delta = goalDelta(state.step!, date);
  assert.deepEqual(delta.receipts, []);
  assert.deepEqual(delta.checks, []);
  assert.equal(delta.goals.length, 1);
  assert.equal(delta.goals[0].tasks.length, 1);
  assert.equal(delta.goals[0].tasks[0].minutes, 20);
  const planned = reflection([row], byId, combine(emptyBook(), delta), row.id, now);
  assert.equal(planned.step?.existing, true);
  assert.throws(() => goalDelta(planned.step!, date));
});

test("due card wins over a fresh lesson, prior reviews cannot auto-complete a new retrieval", () => {
  const byId = {
    h05: { ...reading, cards: [{ id: "c", created: 1, text: "private", reps: 2, due: now }] },
  };
  const state = reflection([row, other], byId, emptyBook(), row.id, now);
  assert.equal(state.step?.row.id, "h05");
  assert.equal(state.step?.tab, "review");
  assert.equal(state.step?.task.kind, "custom");
  const delta = goalDelta(state.step!, date);
  assert.equal(entries(delta.goals[0], delta, allEvidence(delta, byId))[0].done, false);
  assert.equal(reflection([row, other], byId, delta, row.id, now).step?.existing, true);
});

test("old work leads to a delayed manual transfer task, no fabricated mastery", () => {
  const byId = {
    h01: { ...reading, fields: { ...reading.fields, "write.demo.first": "My first response." } },
  };
  const { step, counts } = reflection([row], byId, emptyBook(), row.id, now);
  assert.equal(counts.days, 0);
  assert.equal(step?.task.kind, "custom");
  assert.equal(step?.task.date, "2026-12-28");
  const delta = goalDelta(step!, date);
  assert.equal(entries(delta.goals[0], delta, allEvidence(delta, byId))[0].done, false);
});

test("honor an existing due task before suggesting unrelated new work", () => {
  const existing = reflection([other], {}, emptyBook(), other.id, now).step!;
  const plan = goalDelta(existing, date);
  const { step } = reflection([row, other], {}, plan, row.id, now);
  assert.equal(step?.row.id, other.id);
  assert.equal(step?.existing, true);
  assert.throws(() => goalDelta(step!, date));
  plan.goals[0].archived = true;
  assert.equal(reflection([row, other], {}, plan, row.id, now).step?.row.id, row.id);
});
