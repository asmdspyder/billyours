/**
 * Date-range model for the dashboard filter.
 *
 * Pure and dependency-free so it runs identically on the server (resolving the
 * URL into SQL bounds) and in the browser (validating the custom-range form).
 * All dates are calendar dates in the business time zone, as `YYYY-MM-DD`.
 */

export const DASHBOARD_PRESETS = ["today", "yesterday", "this_month", "last_month", "custom"] as const;

export type DashboardPreset = (typeof DASHBOARD_PRESETS)[number];

export const DEFAULT_DASHBOARD_PRESET: DashboardPreset = "today";

/** Longest custom range accepted, which keeps the query and the chart bounded. */
export const MAX_RANGE_DAYS = 366;

export interface DashboardRange {
  preset: DashboardPreset;
  /** First day of the range (inclusive). */
  from: string;
  /** Last day of the range (inclusive). */
  to: string;
  /** Number of calendar days in the range. */
  days: number;
  /** Today's date in the business time zone. */
  today: string;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcMs(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value) && fromUtcMs(toUtcMs(value)) === value;
}

export function addDays(iso: string, amount: number): string {
  return fromUtcMs(toUtcMs(iso) + amount * DAY_MS);
}

/** Whole days from `from` to `to` (0 when they are the same day). */
export function diffDays(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Today's calendar date in `timeZone`, falling back to IST for an unknown zone. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
  } catch {
    return todayInTimeZone("Asia/Kolkata", now);
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function buildRange(preset: DashboardPreset, from: string, to: string, today: string): DashboardRange {
  return { preset, from, to, today, days: diffDays(from, to) + 1 };
}

/** Why a custom range is unusable, or `null` when it is valid. */
export function validateCustomRange(from: string, to: string, today: string): string | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return "Choose both a start and an end date.";
  if (from > to) return "The start date must be on or before the end date.";
  if (to > today) return "The end date cannot be in the future.";
  if (diffDays(from, to) + 1 > MAX_RANGE_DAYS) return `Choose a range of ${MAX_RANGE_DAYS} days or fewer.`;
  return null;
}

type SearchParamValue = string | string[] | undefined;

function firstValue(value: SearchParamValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Resolves untrusted URL search params into a valid range; anything invalid falls back to today. */
export function resolveDashboardRange(
  params: { range?: SearchParamValue; from?: SearchParamValue; to?: SearchParamValue },
  today: string
): DashboardRange {
  const preset = firstValue(params.range);

  switch (preset) {
    case "yesterday": {
      const day = addDays(today, -1);
      return buildRange("yesterday", day, day, today);
    }
    case "this_month":
      return buildRange("this_month", startOfMonth(today), today, today);
    case "last_month": {
      const lastDayOfPreviousMonth = addDays(startOfMonth(today), -1);
      return buildRange("last_month", startOfMonth(lastDayOfPreviousMonth), lastDayOfPreviousMonth, today);
    }
    case "custom": {
      const from = firstValue(params.from) ?? "";
      const to = firstValue(params.to) ?? "";
      if (validateCustomRange(from, to, today) === null) {
        return buildRange("custom", from, to, today);
      }
      break;
    }
  }

  return buildRange("today", today, today, today);
}

/** The equally long period immediately before `range`, used for trend comparison. */
export function previousPeriod(range: Pick<DashboardRange, "from" | "days">): { from: string; to: string } {
  return { from: addDays(range.from, -range.days), to: addDays(range.from, -1) };
}

const dateLabel = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Human label such as "1 Nov 2026 – 23 Nov 2026" (deterministic on server and client). */
export function formatRangeLabel(from: string, to: string): string {
  const start = dateLabel.format(toUtcMs(from));
  return from === to ? start : `${start} – ${dateLabel.format(toUtcMs(to))}`;
}
