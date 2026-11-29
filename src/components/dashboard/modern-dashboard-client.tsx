"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  LoaderCircle,
  ReceiptText,
  TrendingUp,
} from "lucide-react";
import { ModernSalesChart } from "./modern-sales-chart";

type Preset = "today" | "yesterday" | "this_month" | "last_month";

interface DashboardData {
  startDate: string;
  endDate: string;
  summary: {
    revenue: string;
    bills: number;
    averageBill: string;
    todayRevenue: string;
    thisMonthRevenue: string;
  };
  daily: Array<{ date: string; label: string; revenue: number; bills: number }>;
  paymentMethods: Array<{ method: string; bills: number; revenue: string }>;
  topItems: Array<{ name: string; category: string; quantity: string; revenue: string }>;
  recentBills: Array<{
    id: string;
    number: string;
    customer: string;
    total: string;
    paymentMethod: string;
    completedAt: string;
  }>;
}

interface ModernDashboardClientProps {
  businessName: string;
  ownerName: string;
}

const presets: Array<{ value: Preset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
];

export function ModernDashboardClient({ businessName, ownerName }: ModernDashboardClientProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [activePreset, setActivePreset] = useState<Preset>("this_month");
  const [customRange, setCustomRange] = useState({ startDate: "", endDate: "" });
  const [appliedCustomRange, setAppliedCustomRange] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const loadData = useCallback(async (query: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/app/dashboard?${query}`, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not load dashboard data.");
      }
      setData(result as DashboardData);
    } catch (loadError) {
      if (loadError instanceof Error && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : "Could not load dashboard data.");
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadData("preset=this_month");
    return () => requestRef.current?.abort();
  }, [loadData]);

  const selectPreset = (preset: Preset) => {
    setActivePreset(preset);
    setAppliedCustomRange(false);
    void loadData(`preset=${preset}`);
  };

  const applyCustomRange = () => {
    if (!customRange.startDate || !customRange.endDate) {
      setError("Choose both a start date and an end date.");
      return;
    }
    if (customRange.startDate > customRange.endDate) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setActivePreset("this_month");
    setAppliedCustomRange(true);
    void loadData(
      `startDate=${encodeURIComponent(customRange.startDate)}&endDate=${encodeURIComponent(customRange.endDate)}`
    );
  };

  const formatMoney = (value: string | number) =>
    `₹${(Number(value) || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const dateRangeLabel = data
    ? `${new Date(`${data.startDate}T00:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })} – ${new Date(`${data.endDate}T00:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`
    : "";

  return (
    <main
      className="no-scrollbar mx-auto h-full min-h-0 w-full max-w-[1440px] overflow-y-auto overscroll-contain px-4 py-5 pb-8 sm:px-6 lg:px-10"
      style={{ backgroundColor: "#f5f7fb" }}
    >
      <div className="space-y-6">
        <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-700">
              Business overview
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-[28px]">Dashboard</h1>
            <p className="mt-1 text-sm text-slate-500">
              {businessName} <span className="px-1 text-slate-300">/</span> Welcome, {ownerName}
            </p>
          </div>
          <p className="mt-2 text-xs font-medium text-slate-400 sm:mt-0">
            A clear view of how your business is doing
          </p>
        </header>

        <section
          aria-label="Dashboard date range"
          className="rounded-2xl border border-slate-200/80 bg-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">Reporting period</h2>
              </div>
              <p className="mt-1 pl-6 text-xs text-slate-500">Choose a period or set your own dates</p>
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl bg-[#f1f4f9] p-1">
              {presets.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => selectPreset(preset.value)}
                  aria-pressed={!appliedCustomRange && activePreset === preset.value}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-4 sm:text-sm ${
                    !appliedCustomRange && activePreset === preset.value
                      ? "bg-[#ffffff] text-blue-700 shadow-[0_1px_4px_rgba(15,23,42,0.12)]"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              From
              <input
                type="date"
                value={customRange.startDate}
                style={{ backgroundColor: "#ffffff" }}
                onChange={(event) =>
                  setCustomRange((range) => ({ ...range, startDate: event.target.value }))
                }
                className="h-10 rounded-lg border border-slate-200 bg-[#ffffff] px-3 text-sm font-medium text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              To
              <input
                type="date"
                value={customRange.endDate}
                style={{ backgroundColor: "#ffffff" }}
                onChange={(event) =>
                  setCustomRange((range) => ({ ...range, endDate: event.target.value }))
                }
                className="h-10 rounded-lg border border-slate-200 bg-[#ffffff] px-3 text-sm font-medium text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <button
              type="button"
              onClick={applyCustomRange}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
            >
              <CalendarDays className="h-4 w-4" />
              Apply dates
            </button>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <div className="flex min-h-64 items-center justify-center rounded-2xl border border-slate-200 bg-[#ffffff] text-sm text-slate-500 shadow-[0_8px_24px_rgba(15,23,42,0.035)]">
            <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-blue-600" />
            Loading dashboard…
          </div>
        ) : data ? (
          <div aria-busy={isLoading} className={isLoading ? "space-y-5 opacity-60" : "space-y-5"}>
            {isLoading && (
              <p role="status" className="flex items-center gap-2 text-xs text-slate-500">
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                Updating dashboard…
              </p>
            )}
            <section aria-label="Revenue summary" className="grid gap-4 sm:grid-cols-2">
              <MetricCard
                label="Today’s revenue"
                value={formatMoney(data.summary.todayRevenue)}
                icon={<TrendingUp className="h-4 w-4" />}
                featured
              />
              <MetricCard
                label="This month’s revenue"
                value={formatMoney(data.summary.thisMonthRevenue)}
                icon={<BarChart3 className="h-4 w-4" />}
              />
            </section>

            <section className="grid gap-4 xl:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/80 bg-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-6 xl:col-span-2">
                <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700">Performance</p>
                    <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Sales overview</h2>
                    <p className="mt-1 text-xs text-slate-500">{dateRangeLabel}</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Revenue in period</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-950">
                      {formatMoney(data.summary.revenue)}
                    </p>
                  </div>
                </div>
                <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl bg-[#f6f8fc] px-4 py-3">
                  <div className="flex items-baseline gap-2">
                    <p className="text-xs text-slate-500">Completed bills</p>
                    <p className="font-semibold tabular-nums text-slate-900">{data.summary.bills}</p>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <p className="text-xs text-slate-500">Average bill</p>
                    <p className="font-semibold tabular-nums text-slate-900">
                      {formatMoney(data.summary.averageBill)}
                    </p>
                  </div>
                </div>
                <ModernSalesChart data={data.daily} formatMoney={formatMoney} />
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-5">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700">Breakdown</p>
                    <h2 className="mt-1 font-semibold text-slate-900">Payment methods</h2>
                    <p className="text-xs text-slate-500">{dateRangeLabel}</p>
                  </div>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf3ff] text-blue-700">
                    <CreditCard className="h-4 w-4" />
                  </span>
                </div>
                {data.paymentMethods.length ? (
                  <div className="mt-2 divide-y divide-slate-100">
                    {data.paymentMethods.map((method) => (
                      <div key={method.method} className="flex items-center justify-between gap-3 py-3.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">{method.method}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {method.bills} {method.bills === 1 ? "bill" : "bills"}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                          {formatMoney(method.revenue)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyMessage>No completed bills in this date range.</EmptyMessage>
                )}
              </section>
            </section>

            <section className="grid gap-4 xl:grid-cols-2">
              <section className="rounded-2xl border border-slate-200/80 bg-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700">What sells</p>
                <h2 className="mt-1 font-semibold text-slate-900">Top-selling items</h2>
                <p className="mt-1 text-xs text-slate-500">Ranked by sales in this date range</p>
                {data.topItems.length ? (
                  <div className="mt-3 divide-y divide-slate-100">
                    {data.topItems.map((item, index) => (
                      <div key={`${item.name}-${index}`} className="flex items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#edf3ff] text-xs font-semibold text-blue-700">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-800">{item.name}</p>
                            <p className="truncate text-xs text-slate-500">{item.category} · Qty {item.quantity}</p>
                          </div>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                          {formatMoney(item.revenue)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyMessage>No item sales in this date range.</EmptyMessage>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200/80 bg-[#ffffff] p-4 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-5">
                <div className="mb-1 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf3ff] text-blue-700">
                    <ReceiptText className="h-4 w-4" />
                  </span>
                  <h2 className="font-semibold text-slate-900">Recent bills</h2>
                </div>
                <p className="text-xs text-slate-500">Latest completed bills in this date range</p>
                {data.recentBills.length ? (
                  <div className="mt-3 divide-y divide-slate-100">
                    {data.recentBills.map((bill) => (
                      <div key={bill.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">
                            {bill.customer} <span className="text-slate-400">· {bill.number}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {bill.completedAt} · {bill.paymentMethod}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                          {formatMoney(bill.total)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyMessage>No completed bills in this date range.</EmptyMessage>
                )}
              </section>
            </section>
          </div>
        ) : !error ? (
          <div className="rounded-2xl border border-slate-200 bg-[#ffffff] p-10 text-center text-sm text-slate-500">
            Select a date range to view dashboard data.
          </div>
        ) : null}
      </div>
    </main>
  );
}

function MetricCard({
  label,
  value,
  icon,
  featured = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  featured?: boolean;
}) {
  return (
    <div
      className={`relative isolate flex min-h-[112px] items-center justify-between gap-3 overflow-hidden rounded-2xl border p-4 shadow-[0_8px_24px_rgba(15,23,42,0.045)] sm:p-5 ${
        featured
          ? "border-blue-950 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 text-white"
          : "border-slate-200/80 bg-[#ffffff]"
      }`}
    >
      {featured && (
        <span
          aria-hidden="true"
          className="absolute -right-8 -top-14 -z-10 h-40 w-40 rounded-full bg-blue-500/20 blur-2xl"
        />
      )}
      <div className="min-w-0">
        <p className={`text-sm font-medium ${featured ? "text-blue-100/80" : "text-slate-500"}`}>{label}</p>
        <p className={`mt-2 truncate text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px] ${featured ? "text-white" : "text-slate-900"}`}>
          {value}
        </p>
      </div>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
        featured ? "border border-white/10 bg-white/10 text-blue-100" : "bg-[#edf3ff] text-blue-700"
      }`}>
        {icon}
      </span>
    </div>
  );
}

function EmptyMessage({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-slate-400">{children}</p>;
}
