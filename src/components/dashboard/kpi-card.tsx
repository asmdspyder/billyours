"use client";

import { useId, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { TrendBadge } from "./dashboard-card";
import type { Trend } from "./dashboard-format";

export type KpiTone = "blue" | "violet" | "emerald" | "amber";

const TONES: Record<KpiTone, { chip: string; spark: string; sparkMuted: string }> = {
  blue: { chip: "bg-blue-50 text-blue-600 ring-blue-600/10", spark: "text-blue-500", sparkMuted: "text-blue-200" },
  violet: { chip: "bg-violet-50 text-violet-600 ring-violet-600/10", spark: "text-violet-500", sparkMuted: "text-violet-200" },
  emerald: { chip: "bg-emerald-50 text-emerald-600 ring-emerald-600/10", spark: "text-emerald-500", sparkMuted: "text-emerald-200" },
  amber: { chip: "bg-amber-50 text-amber-600 ring-amber-600/10", spark: "text-amber-500", sparkMuted: "text-amber-200" },
};

interface KpiCardProps {
  label: string;
  value: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  tone: KpiTone;
  /** Change versus the previous period; omitted for metrics without a comparison. */
  trend?: Trend;
  footnote: string;
  sparkline: number[];
  sparklineVariant?: "line" | "bars";
}

export function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
  trend,
  footnote,
  sparkline,
  sparklineVariant = "line",
}: KpiCardProps) {
  const toneStyles = TONES[tone];

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 sm:p-5">
      <div className="flex items-center gap-2">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset", toneStyles.chip)}>
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      </div>

      <p className="mt-3 truncate text-[1.125rem] font-semibold leading-tight tracking-tight text-slate-900 sm:text-[1.5rem] xl:text-[1.625rem]">
        {value}
      </p>

      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        {trend && <TrendBadge trend={trend} />}
        <span className="truncate text-[11px] text-slate-500">{footnote}</span>
      </div>

      <Sparkline
        values={sparkline}
        variant={sparklineVariant}
        className={cn("mt-4 h-9 w-full", toneStyles.spark)}
        mutedClassName={toneStyles.sparkMuted}
      />
    </article>
  );
}

interface SparklineProps {
  values: number[];
  variant: "line" | "bars";
  className?: string;
  /** Colour for non-peak bars in the `bars` variant. */
  mutedClassName?: string;
}

const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 32;
const INSET = 2;

/** Decorative trend line (or bars) drawn in `currentColor`; stretches to its container. */
function Sparkline({ values, variant, className, mutedClassName }: SparklineProps) {
  const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const max = Math.max(0, ...values);
  const usable = VIEW_HEIGHT - INSET * 2;
  const yOf = (value: number) => VIEW_HEIGHT - INSET - (max > 0 ? (value / max) * usable : 0);

  if (variant === "bars") {
    const band = VIEW_WIDTH / Math.max(values.length, 1);
    const peakIndex = max > 0 ? values.indexOf(max) : -1;
    return (
      <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" className={className} aria-hidden="true">
        {values.map((value, index) => {
          const height = max > 0 ? Math.max(1, (value / max) * usable) : 1;
          return (
            <rect
              key={index}
              x={index * band + band * 0.18}
              y={VIEW_HEIGHT - INSET - height}
              width={band * 0.64}
              height={height}
              rx={0.6}
              fill="currentColor"
              className={index === peakIndex ? undefined : mutedClassName}
            />
          );
        })}
      </svg>
    );
  }

  const points =
    values.length > 1
      ? values.map((value, index) => [(index / (values.length - 1)) * VIEW_WIDTH, yOf(value)] as const)
      : [
          [0, yOf(values[0] ?? 0)] as const,
          [VIEW_WIDTH, yOf(values[0] ?? 0)] as const,
        ];
  const line = points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const area = `${line} L ${VIEW_WIDTH} ${VIEW_HEIGHT} L 0 ${VIEW_HEIGHT} Z`;

  return (
    <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
