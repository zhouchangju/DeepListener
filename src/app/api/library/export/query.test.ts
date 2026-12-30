import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { buildFilteredTracksWhere } from "./query";

function assertDateTimeFilter(
  value: Prisma.TrackWhereInput["createdAt"],
): asserts value is Prisma.DateTimeFilter<"Track"> {
  assert.ok(value && typeof value === "object" && !(value instanceof Date));
}

test("library export uses inclusive local calendar-day boundaries", () => {
  const where = buildFilteredTracksWhere({
    dateFrom: "2026-05-01",
    dateTo: "2026-05-20",
  });

  assertDateTimeFilter(where.createdAt);
  assert.ok(where.createdAt.gte instanceof Date);
  assert.ok(where.createdAt.lte instanceof Date);
  assert.equal(where.createdAt.gte.getHours(), 0);
  assert.equal(where.createdAt.lte.getHours(), 23);
  assert.equal(where.createdAt.lte.getMinutes(), 59);
  assert.equal(where.createdAt.lte.getMilliseconds(), 999);
});
