"use client";

interface DailyDataPoint {
  date: string;
  label: string;
  revenue: number;
  bills: number;
}

interface ModernSalesChartProps {
  data: DailyDataPoint[];
  formatMoney: (value: string | number) => string;
}

export function ModernSalesChart({ data, formatMoney }: ModernSalesChartProps) {
  const maxRevenue = Math.max(...data.map((point) => point.revenue), 1);
  const labelIndexes = new Set([
    0,
    Math.floor((data.length - 1) / 2),
    data.length - 1,
  ]);

  if (data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl bg-[#f7f9fc] text-sm text-slate-400">
        No sales in this date range
      </div>
    );
  }

  return (
    <div className="pt-1">
      <div
        role="img"
        aria-label={`Daily sales chart with ${data.length} days`}
        className="relative flex h-44 items-end gap-1 overflow-hidden rounded-xl border-b border-slate-100 bg-[#f8faff] px-2 pt-3 sm:gap-2 sm:px-4"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, transparent calc(100% - 1px), rgba(148,163,184,0.12) calc(100% - 1px))",
          backgroundSize: "100% 25%",
        }}
      >
        {data.map((point) => {
          const height = point.revenue > 0 ? Math.max((point.revenue / maxRevenue) * 100, 4) : 0;
          return (
            <div
              key={point.date}
              title={`${point.label}: ${formatMoney(point.revenue)} · ${point.bills} bills`}
              className="group flex h-full min-w-0 flex-1 items-end justify-center px-px"
            >
              <div
                className="w-full max-w-9 rounded-t-md bg-gradient-to-t from-blue-700 to-blue-400 shadow-[0_3px_8px_rgba(37,99,235,0.15)] transition-[filter,opacity] duration-150 group-hover:brightness-110"
                style={{ height: `${height}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between px-1 text-[11px] font-medium text-slate-400">
        {data.map((point, index) =>
          labelIndexes.has(index) ? <span key={point.date}>{point.label}</span> : null
        )}
      </div>
    </div>
  );
}
