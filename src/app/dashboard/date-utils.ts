import { localDayDiff, parseLocalDate } from "@/lib/local-day";

export const DEFAULT_TARGET_DATE = "2026-12-31";

/** Resolve a date-only setting without invoking JavaScript's UTC string parser. */
export function parseDashboardTargetDate(value: string): Date {
  return parseLocalDate(value) ?? parseLocalDate(DEFAULT_TARGET_DATE)!;
}

/** Format an internal YYYY-MM-DD key without converting it to a UTC instant. */
export function formatDashboardDateKey(value: string): string {
  const date = parseLocalDate(value);
  if (!date) return value;

  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function getDashboardDateKeyDisplay(value: string): { day: number; month: string } | null {
  const date = parseLocalDate(value);
  if (!date) return null;

  return {
    day: date.getDate(),
    month: date.toLocaleDateString("en-US", { month: "short" }),
  };
}

/**
 * Whole calendar days from today (local) to targetDate (local).
 *
 * Uses local-day keys so the countdown agrees with the dashboard's other
 * local-day-based metrics (overdue/future bins, heatmap). Previously this
 * used UTC midnights, which could disagree with the local "today" bucket by
 * a day for users outside UTC.
 */
export function getCountdownDays(today: Date, targetDate: Date): number {
  return Math.max(0, localDayDiff(today, targetDate));
}
