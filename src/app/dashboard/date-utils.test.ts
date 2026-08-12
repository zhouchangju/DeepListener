import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDashboardDateKey,
  getCountdownDays,
  getDashboardDateKeyDisplay,
  parseDashboardTargetDate,
} from "./date-utils";

test("getCountdownDays returns days remaining for future target dates", () => {
  const today = new Date(2026, 4, 17, 10);
  const target = new Date(2026, 4, 20);

  assert.equal(getCountdownDays(today, target), 3);
});

test("getCountdownDays returns zero after the target date has passed", () => {
  const today = new Date(2026, 4, 17, 10);
  const target = new Date(2026, 4, 16);

  assert.equal(getCountdownDays(today, target), 0);
});

test("dashboard date-only values stay on the requested local calendar date", () => {
  const target = parseDashboardTargetDate("2026-12-31");

  assert.equal(target.getFullYear(), 2026);
  assert.equal(target.getMonth(), 11);
  assert.equal(target.getDate(), 31);
  assert.equal(formatDashboardDateKey("2026-03-01"), "03-01");
  assert.deepEqual(getDashboardDateKeyDisplay("2026-03-01"), {
    day: 1,
    month: "Mar",
  });
});

test("invalid target settings fall back to the default local date", () => {
  const target = parseDashboardTargetDate("not-a-date");

  assert.equal(target.getFullYear(), 2026);
  assert.equal(target.getMonth(), 11);
  assert.equal(target.getDate(), 31);
});
