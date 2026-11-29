import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Placeholder shown in place of the dashboard sections while a new date range
 * loads. It mirrors the real layout (same grids, card shells and heights) so the
 * data swaps in without layout shift.
 */

function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn("rounded-md bg-slate-200/70", className)} style={style} />;
}

/** Static card frame; only the placeholder content pulses, not the border. */
function SkeletonCard({ children, flush = false, className }: { children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white", className)}>
      <div className="flex animate-pulse items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <div className="min-w-0 flex-1 space-y-2 py-0.5">
          <Bone className="h-3.5 w-32" />
          <Bone className="h-3 w-44 max-w-full" />
        </div>
        <Bone className="h-6 w-16" />
      </div>
      <div className={cn("flex-1 animate-pulse", !flush && "p-4 sm:p-5")}>{children}</div>
    </div>
  );
}

function KpiCardSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="animate-pulse">
        <div className="flex items-center gap-2">
          <Bone className="h-7 w-7 rounded-lg" />
          <Bone className="h-3 w-24" />
        </div>
        <Bone className="mt-3 h-[1.4rem] w-3/4 sm:h-[1.875rem] xl:h-8" />
        <Bone className="mt-2 h-4 w-2/3" />
        <Bone className="mt-4 h-9 w-full" />
      </div>
    </div>
  );
}

// Fixed (not random) heights so server and client render identically.
const CHART_BAR_HEIGHTS = [38, 52, 44, 66, 58, 74, 49, 61, 83, 70, 56, 64, 90, 72, 60, 78];

function ChartSkeleton() {
  return (
    <SkeletonCard flush>
      {/* Metric tabs: label + value lines */}
      <div className="grid grid-cols-3 border-b border-slate-100">
        {[0, 1, 2].map((tab) => (
          <div key={tab} className="px-4 py-3 sm:px-5">
            <Bone className="h-[1.25rem] w-14" />
            <Bone className="mt-1 h-5 w-20 sm:h-6 sm:w-24" />
          </div>
        ))}
      </div>
      {/* Plot (260px, as in the real chart) + legend line */}
      <div className="px-4 pb-3 pt-4 sm:px-5">
        <div className="flex h-[260px] items-end gap-1.5 border-b border-slate-100 pl-10 sm:gap-2.5">
          {CHART_BAR_HEIGHTS.map((height, index) => (
            <Bone key={index} className="flex-1 rounded-b-none" style={{ height: `${height}%` }} />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between">
          <Bone className="h-[1.0625rem] w-24" />
          <Bone className="h-[1.0625rem] w-28" />
        </div>
      </div>
    </SkeletonCard>
  );
}

/** Mirrors the payment-mode legend rows. */
function PaymentRowsSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <Bone className="h-8 w-8 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-3">
              <Bone className="h-4 w-16" />
              <Bone className="h-4 w-20" />
            </div>
            <Bone className="mt-2 h-1.5 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Mirrors the top-items rows: rank, name/revenue, meta line, revenue bar. */
function RankedRowsSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-start gap-3">
          <Bone className="mt-0.5 h-6 w-6 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-3">
              <Bone className="h-[1.125rem] w-2/5" />
              <Bone className="h-[1.125rem] w-20" />
            </div>
            <Bone className="mt-1.5 h-4 w-1/3" />
            <Bone className="mt-2.5 h-1.5 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Mirrors the flush recent-bills rows. */
function BillRowsSkeleton() {
  return (
    <div className="divide-y divide-slate-100">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-3 px-4 py-3 sm:px-5">
          <Bone className="h-9 w-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Bone className="h-4 w-1/3" />
            <Bone className="mt-1.5 h-3.5 w-1/2" />
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <Bone className="h-4 w-16" />
            <Bone className="mt-1.5 h-3.5 w-10 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder for every data section below the date filter. */
export function DashboardSectionsSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <KpiCardSkeleton key={card} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartSkeleton />
        </div>
        <SkeletonCard>
          <div className="flex flex-col gap-5">
            <div className="mx-auto h-40 w-40 rounded-full border-[14px] border-slate-200/70" />
            <PaymentRowsSkeleton />
          </div>
        </SkeletonCard>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SkeletonCard>
          <RankedRowsSkeleton />
        </SkeletonCard>
        <SkeletonCard flush>
          <BillRowsSkeleton />
        </SkeletonCard>
      </div>
    </div>
  );
}
