"use client";

import { memo, useCallback, useMemo, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Coffee, Flame, IndianRupee, Plus, ReceiptText, ShoppingBag, Store, Users } from "lucide-react";
import type { DashboardPreset, DashboardRange } from "@/lib/dashboard-range";
import { ModernSalesChart, type SalesPoint, type SeriesGranularity } from "./modern-sales-chart";
import { DashboardDateFilter, type DashboardRangeSelection } from "./dashboard-date-filter";
import { KpiCard } from "./kpi-card";
import { PaymentBreakdown, type PaymentMethodData } from "./payment-breakdown";
import { TopItemsCard, type TopItemData } from "./top-items-card";
import { RecentBillsCard, type RecentBillData } from "./recent-bills-card";
import { formatCurrency, formatInteger, getTrend } from "./dashboard-format";
import { DashboardSectionsSkeleton } from "./dashboard-skeleton";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";

export interface DashboardSummary {
  sales: number;
  bills: number;
  prevSales: number;
  prevBills: number;
}

export interface PeakHour {
  label: string;
  total: number;
  count: number;
}

interface DashboardData {
  range: DashboardRange;
  rangeLabel: string;
  summary: DashboardSummary;
  series: SalesPoint[];
  granularity: SeriesGranularity;
  peakHour: PeakHour | null;
  /** Sales total for each hour of the day (24 values) across the range. */
  hourlyTotals: number[];
  paymentMethods: PaymentMethodData[];
  topItems: TopItemData[];
  recentBills: RecentBillData[];
}

interface ModernDashboardClientProps extends DashboardData {
  businessName: string;
  ownerName: string;
}

const REVENUE_TITLES: Record<DashboardPreset, string> = {
  today: "Today's revenue",
  yesterday: "Yesterday's revenue",
  this_month: "This month's revenue",
  last_month: "Last month's revenue",
  custom: "Revenue in range",
};

function comparisonLabel(range: DashboardRange): string {
  if (range.preset === "today") return "vs yesterday";
  if (range.days === 1) return "vs previous day";
  return `vs previous ${range.days} days`;
}

export function ModernDashboardClient({ businessName, ownerName, ...data }: ModernDashboardClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  // Only slow range changes show loading UI; cached ranges swap in instantly.
  const showLoading = useDelayedFlag(isPending);
  const { range, rangeLabel } = data;

  // The range lives in the URL: the server re-renders with the new data while the
  // transition keeps the current dashboard on screen and interactive.
  const handleRangeChange = useCallback(
    (selection: DashboardRangeSelection) => {
      const isApplied =
        selection.preset === range.preset &&
        (selection.preset !== "custom" || (selection.from === range.from && selection.to === range.to));
      if (isApplied && !isPending) return;

      const params = new URLSearchParams({ range: selection.preset });
      if (selection.preset === "custom") {
        params.set("from", selection.from);
        params.set("to", selection.to);
      }
      startTransition(() => {
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      });
    },
    [isPending, pathname, range.from, range.preset, range.to, router]
  );

  return (
    <div className="app-container app-scroll space-y-5">
      <DashboardHeader businessName={businessName} ownerName={ownerName} />

      <DashboardDateFilter range={range} rangeLabel={rangeLabel} isPending={showLoading} onChange={handleRangeChange} />

      <div aria-busy={isPending}>
        {/* Kept mounted while loading so chart preferences (metric, style) survive range changes. */}
        <div hidden={showLoading}>
          <DashboardSections {...data} />
        </div>
        {showLoading && <DashboardSectionsSkeleton />}
      </div>
    </div>
  );
}

function DashboardHeader({ businessName, ownerName }: { businessName: string; ownerName: string }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Store className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{businessName}</span>
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Welcome back, <span className="font-medium text-slate-700">{ownerName}</span>. Here’s how your store is
          performing.
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href="/app/customers"
          className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 sm:inline-flex"
        >
          <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden />
          Customers
        </Link>
        <Link
          href="/app/items"
          className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 sm:inline-flex"
        >
          <Coffee className="h-3.5 w-3.5 text-slate-500" aria-hidden />
          Catalog
        </Link>
        <Link
          href="/app/billing"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-colors hover:bg-blue-700 active:bg-blue-800"
        >
          <Plus className="h-4 w-4" aria-hidden />
          New bill
        </Link>
      </div>
    </header>
  );
}

/** Every data-driven section; memoised so the pending-state toggle doesn't re-render it. */
const DashboardSections = memo(function DashboardSections({
  range,
  rangeLabel,
  summary,
  series,
  granularity,
  peakHour,
  hourlyTotals,
  paymentMethods,
  topItems,
  recentBills,
}: DashboardData) {
  const sparklines = useMemo(
    () => ({
      revenue: series.map((point) => point.revenue),
      orders: series.map((point) => point.orders),
      avg: series.map((point) => (point.orders > 0 ? point.revenue / point.orders : 0)),
    }),
    [series]
  );

  const avgBill = summary.bills > 0 ? summary.sales / summary.bills : 0;
  const prevAvgBill = summary.prevBills > 0 ? summary.prevSales / summary.prevBills : 0;
  const comparison = comparisonLabel(range);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <KpiCard
          label={REVENUE_TITLES[range.preset]}
          value={formatCurrency(summary.sales)}
          icon={IndianRupee}
          tone="blue"
          trend={getTrend(summary.sales, summary.prevSales)}
          footnote={comparison}
          sparkline={sparklines.revenue}
        />
        <KpiCard
          label="Completed orders"
          value={formatInteger(summary.bills)}
          icon={ReceiptText}
          tone="violet"
          trend={getTrend(summary.bills, summary.prevBills)}
          footnote={comparison}
          sparkline={sparklines.orders}
        />
        <KpiCard
          label="Avg ticket size"
          value={formatCurrency(avgBill)}
          icon={ShoppingBag}
          tone="emerald"
          trend={getTrend(avgBill, prevAvgBill)}
          footnote={comparison}
          sparkline={sparklines.avg}
        />
        <KpiCard
          label={range.days === 1 ? "Peak hour" : "Busiest hour"}
          value={peakHour?.label ?? "—"}
          icon={Flame}
          tone="amber"
          footnote={
            peakHour ? `${formatCurrency(peakHour.total)} · ${formatInteger(peakHour.count)} orders` : "No sales in this period"
          }
          sparkline={hourlyTotals}
          sparklineVariant="bars"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ModernSalesChart
            series={series}
            granularity={granularity}
            rangeLabel={rangeLabel}
            isLive={range.to === range.today}
          />
        </div>
        <PaymentBreakdown methods={paymentMethods} rangeLabel={rangeLabel} />
      </div>

      {/* Below the fold: rendering is deferred until it nears the viewport. */}
      <div className="app-defer-render grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TopItemsCard items={topItems} rangeLabel={rangeLabel} />
        <RecentBillsCard bills={recentBills} rangeLabel={rangeLabel} />
      </div>
    </div>
  );
});
