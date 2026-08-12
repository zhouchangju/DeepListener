import test from "node:test";
import assert from "node:assert/strict";
import {
  addLocalDays,
  endOfLocalDate,
  endOfLocalDay,
  isLocalDateString,
  localDateKey,
  parseLocalDate,
  startOfLocalDate,
  startOfLocalDay,
} from "./local-day";

test("local day helpers preserve calendar dates in local time", () => {
  const date = new Date(2026, 5, 6, 15, 45, 30, 123);

  assert.equal(localDateKey(date), "2026-06-06");
  assert.equal(startOfLocalDay(date).getHours(), 0);
  assert.equal(startOfLocalDay(date).getMinutes(), 0);
  assert.equal(endOfLocalDay(date).getHours(), 23);
  assert.equal(endOfLocalDay(date).getMinutes(), 59);
});

test("addLocalDays moves by local calendar days", () => {
  const date = new Date(2026, 0, 31, 10, 0, 0, 0);
  const next = addLocalDays(date, 1);

  assert.equal(localDateKey(next), "2026-02-01");
  assert.equal(next.getHours(), 10);
});

test("strict local dates reject impossible calendar values", () => {
  assert.equal(isLocalDateString("2024-02-29"), true);
  assert.equal(isLocalDateString("2026-02-29"), false);
  assert.equal(isLocalDateString("2026-02-31"), false);
  assert.equal(isLocalDateString("2026-13-01"), false);
  assert.equal(isLocalDateString("2026-2-01"), false);
});

test("strict local dates preserve years below 100", () => {
  const date = parseLocalDate("0099-12-31");

  assert.ok(date);
  assert.equal(date.getFullYear(), 99);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 31);
});

test("local date boundaries cover the entire requested local day", () => {
  const start = startOfLocalDate("2026-05-25");
  const end = endOfLocalDate("2026-05-25");

  assert.ok(start);
  assert.ok(end);
  assert.equal(localDateKey(start), "2026-05-25");
  assert.equal(start.getHours(), 0);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
  assert.equal(end.getSeconds(), 59);
  assert.equal(end.getMilliseconds(), 999);
});

test("local date boundaries follow daylight-saving day length", () => {
  if (process.env.TZ !== "America/New_York") return;

  const springStart = startOfLocalDate("2026-03-08");
  const springEnd = endOfLocalDate("2026-03-08");
  const fallStart = startOfLocalDate("2026-11-01");
  const fallEnd = endOfLocalDate("2026-11-01");

  assert.ok(springStart && springEnd && fallStart && fallEnd);
  assert.equal(springEnd.getTime() - springStart.getTime() + 1, 23 * 60 * 60 * 1000);
  assert.equal(fallEnd.getTime() - fallStart.getTime() + 1, 25 * 60 * 60 * 1000);
});
