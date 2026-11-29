"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { AppLoader } from "@/components/ui/app-loader";
import {
  MAX_RANGE_DAYS,
  addDays,
  isIsoDate,
  validateCustomRange,
  type DashboardPreset,
  type DashboardRange,
} from "@/lib/dashboard-range";

export type DashboardRangeSelection =
  | { preset: Exclude<DashboardPreset, "custom"> }
  | { preset: "custom"; from: string; to: string };

const PRESET_OPTIONS: ReadonlyArray<{ value: DashboardPreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Custom range" },
];

const DATE_INPUT_CLASS =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15";

interface DashboardDateFilterProps {
  /** The range currently applied (resolved by the server from the URL). */
  range: DashboardRange;
  rangeLabel: string;
  isPending: boolean;
  onChange: (selection: DashboardRangeSelection) => void;
}

export function DashboardDateFilter({ range, rangeLabel, isPending, onChange }: DashboardDateFilterProps) {
  const [preset, setPreset] = useState<DashboardPreset>(range.preset);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [error, setError] = useState<string | null>(null);

  // Re-sync the draft whenever the server applies a new range (adjusting state
  // during render keeps focus on the radio, unlike remounting with a key).
  const appliedKey = `${range.preset}|${range.from}|${range.to}`;
  const [syncedKey, setSyncedKey] = useState(appliedKey);
  if (syncedKey !== appliedKey) {
    setSyncedKey(appliedKey);
    setPreset(range.preset);
    setFrom(range.from);
    setTo(range.to);
    setError(null);
  }

  const handlePresetChange = (value: DashboardPreset) => {
    setPreset(value);
    setError(null);
    // Presets apply immediately; a custom range waits for both dates and "Apply".
    if (value !== "custom") onChange({ preset: value });
  };

  const handleCustomSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problem = validateCustomRange(from, to, range.today);
    setError(problem);
    if (!problem) onChange({ preset: "custom", from, to });
  };

  // Native constraints keep the picker inside a valid, bounded window.
  const fromMax = isIsoDate(to) && to < range.today ? to : range.today;
  const fromMin = isIsoDate(to) ? addDays(to, -(MAX_RANGE_DAYS - 1)) : undefined;
  const toMin = isIsoDate(from) ? from : undefined;
  const toMaxByLength = isIsoDate(from) ? addDays(from, MAX_RANGE_DAYS - 1) : range.today;
  const toMax = toMaxByLength < range.today ? toMaxByLength : range.today;

  return (
    <section
      aria-label="Dashboard date filter"
      className="rounded-2xl border border-slate-200 bg-white p-3 sm:px-4"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <fieldset className="min-w-0">
          <legend className="sr-only">Date range</legend>
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
            {PRESET_OPTIONS.map((option) => (
              <label key={option.value} className="flex-auto sm:flex-none">
                <input
                  type="radio"
                  name="dashboard-range"
                  value={option.value}
                  checked={preset === option.value}
                  onChange={() => handlePresetChange(option.value)}
                  className="peer sr-only"
                />
                <span className="block cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-slate-900 peer-checked:shadow-sm peer-checked:ring-1 peer-checked:ring-slate-900/5 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-blue-600">
                  {option.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <p className="flex min-h-5 items-center gap-2 text-xs font-medium text-slate-600" aria-live="polite">
          {isPending ? (
            <>
              <AppLoader size="xs" decorative />
              <span>Updating dashboard…</span>
            </>
          ) : (
            <>
              <CalendarDays className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              <span>{rangeLabel}</span>
            </>
          )}
        </p>
      </div>

      {preset === "custom" && (
        <form
          onSubmit={handleCustomSubmit}
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3"
        >
          <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-500">
            Start date
            <input
              type="date"
              name="from"
              required
              value={from}
              min={fromMin}
              max={fromMax}
              onChange={(event) => setFrom(event.target.value)}
              className={DATE_INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-500">
            End date
            <input
              type="date"
              name="to"
              required
              value={to}
              min={toMin}
              max={toMax}
              onChange={(event) => setTo(event.target.value)}
              className={DATE_INPUT_CLASS}
            />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending && <AppLoader size="xs" tone="current" decorative />}
            Apply
          </button>
          <p className="w-full text-[11px] text-slate-400">Up to {MAX_RANGE_DAYS} days, ending today or earlier.</p>
          {error && (
            <p role="alert" className="w-full text-xs font-semibold text-rose-600">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
