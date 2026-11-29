"use client";

import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { BarChart3, LineChart as LineChartIcon, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardCard } from "./dashboard-card";
import { formatCompactCurrency, formatCurrency, formatInteger } from "./dashboard-format";

export type MetricType = "revenue" | "orders" | "avg";
export type ChartStyle = "area" | "bar";
export type SeriesGranularity = "hour" | "day";

/** One bucket of the sales series (an hour of a single day, or a day of a range). */
export interface SalesPoint {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  orders: number;
}

interface ModernSalesChartProps {
  series: SalesPoint[];
  granularity: SeriesGranularity;
  rangeLabel: string;
  /** Whether the range includes today, i.e. the data is still changing. */
  isLive: boolean;
}

const METRICS: ReadonlyArray<{
  id: MetricType;
  label: string;
  format: (value: number) => string;
  axis: (value: number) => string;
}> = [
  { id: "revenue", label: "Revenue", format: formatCurrency, axis: formatCompactCurrency },
  { id: "orders", label: "Orders", format: formatInteger, axis: formatInteger },
  { id: "avg", label: "Avg bill", format: formatCurrency, axis: formatCompactCurrency },
];

// Plot geometry in CSS pixels; the width follows the container.
const CHART_HEIGHT = 260;
const MARGIN = { top: 16, right: 16, bottom: 30, left: 52 };
const DEFAULT_WIDTH = 720;
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1];
const MIN_LABEL_SPACING = 56;
const MAX_VISIBLE_DOTS = 62;

const COLORS = {
  line: "#2563eb",
  bar: "#3b82f6",
  barActive: "#1d4ed8",
  grid: "#eceef2",
  baseline: "#dde1e7",
  axisText: "#8a93a3",
} as const;

/** Rounds the axis maximum up to 1, 2, 2.5, 5 or 10 × 10ⁿ (orders: a multiple of 4). */
function niceCeiling(max: number, metric: MetricType): number {
  if (metric === "orders") return Math.max(4, Math.ceil(max / 4) * 4);
  const value = Math.max(max, 100);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

/** Bar path with rounded top corners only. */
function roundedTopBar(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

/** Tracks an element's content width with a ResizeObserver (0 until measured). */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      setWidth((previous) => (previous === next ? previous : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

export const ModernSalesChart = memo(function ModernSalesChart({
  series,
  granularity,
  rangeLabel,
  isLive,
}: ModernSalesChartProps) {
  const [activeMetric, setActiveMetric] = useState<MetricType>("revenue");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("area");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [plotRef, measuredWidth] = useElementWidth<HTMLDivElement>();
  const gradientId = `sales-area-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Clear a stale hover when a new range arrives (adjusting state during render).
  const [renderedSeries, setRenderedSeries] = useState(series);
  if (renderedSeries !== series) {
    setRenderedSeries(series);
    setHoveredIndex(null);
  }

  const metric = METRICS.find((m) => m.id === activeMetric) ?? METRICS[0];

  const chartData = useMemo(
    () => series.map((point) => ({ ...point, avg: point.orders > 0 ? point.revenue / point.orders : 0 })),
    [series]
  );
  const values = useMemo(() => chartData.map((point) => point[activeMetric]), [chartData, activeMetric]);
  const ceiling = useMemo(() => niceCeiling(Math.max(0, ...values), activeMetric), [values, activeMetric]);

  const totals = useMemo(() => {
    const revenue = chartData.reduce((sum, point) => sum + point.revenue, 0);
    const orders = chartData.reduce((sum, point) => sum + point.orders, 0);
    return { revenue, orders, avg: orders > 0 ? revenue / orders : 0 } satisfies Record<MetricType, number>;
  }, [chartData]);

  const peakIndex = useMemo(() => {
    let best = -1;
    values.forEach((value, index) => {
      if (value > 0 && (best === -1 || value > values[best])) best = index;
    });
    return best === -1 ? null : best;
  }, [values]);

  // Geometry
  const width = measuredWidth || DEFAULT_WIDTH;
  const innerWidth = Math.max(1, width - MARGIN.left - MARGIN.right);
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;
  const baseline = MARGIN.top + innerHeight;
  const count = chartData.length;
  const isBar = chartStyle === "bar";
  const band = innerWidth / Math.max(count, 1);
  const step = count > 1 ? innerWidth / (count - 1) : 0;

  const points = useMemo(
    () =>
      values.map((value, index) => ({
        x: isBar
          ? MARGIN.left + band * (index + 0.5)
          : count === 1
          ? MARGIN.left + innerWidth / 2
          : MARGIN.left + index * step,
        y: baseline - (value / ceiling) * innerHeight,
      })),
    [values, isBar, band, count, innerWidth, step, baseline, ceiling, innerHeight]
  );

  const { linePath, areaPath } = useMemo(() => {
    if (isBar || points.length === 0) return { linePath: "", areaPath: "" };
    if (points.length === 1) {
      const { x, y } = points[0];
      return {
        linePath: `M${x - 24},${y}H${x + 24}`,
        areaPath: `M${x - 24},${y}H${x + 24}V${baseline}H${x - 24}Z`,
      };
    }
    // Horizontal-tangent cubic segments: smooth, and never overshoot between points.
    let line = `M${points[0].x},${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = (p0.x + p1.x) / 2;
      line += `C${cx},${p0.y} ${cx},${p1.y} ${p1.x},${p1.y}`;
    }
    const last = points[points.length - 1];
    return { linePath: line, areaPath: `${line}L${last.x},${baseline}L${points[0].x},${baseline}Z` };
  }, [isBar, points, baseline]);

  // Width-aware x labels: as many as fit, always keeping the first and last. The last
  // label is end-anchored, so a stepped label needs a full step of clearance from it.
  const maxLabels = Math.max(2, Math.floor(innerWidth / MIN_LABEL_SPACING));
  const labelStep = Math.ceil(count / maxLabels);
  const lastIndex = count - 1;
  const showXLabel = (index: number) =>
    count <= maxLabels ||
    index === 0 ||
    index === lastIndex ||
    (index % labelStep === 0 && lastIndex - index >= labelStep);

  // One overlay handles hover for every bucket.
  const handlePointer = (event: PointerEvent<SVGRectElement>) => {
    const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM();
    if (!matrix || count === 0) return;
    const { x } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const raw = isBar ? Math.floor((x - MARGIN.left) / band) : step > 0 ? Math.round((x - MARGIN.left) / step) : 0;
    setHoveredIndex(Math.min(lastIndex, Math.max(0, raw)));
  };

  const handlePointerLeave = (event: PointerEvent<SVGRectElement>) => {
    // Touch keeps the tooltip after a tap; a mouse hides it when leaving the plot.
    if (event.pointerType === "mouse") setHoveredIndex(null);
  };

  const hovered = hoveredIndex !== null && points[hoveredIndex] ? { ...points[hoveredIndex], data: chartData[hoveredIndex] } : null;
  const tooltipAlign = hovered ? (hovered.x < 110 ? "start" : hovered.x > width - 110 ? "end" : "center") : "center";
  const barWidth = Math.max(2, Math.min(28, band * 0.62));

  return (
    <DashboardCard
      title="Sales overview"
      description={`${granularity === "hour" ? "Hourly" : "Daily"} · ${rangeLabel}`}
      icon={TrendingUp}
      flush
      action={
        <>
          {isLive && (
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/15 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Live
            </span>
          )}
          <div className="flex items-center rounded-lg border border-slate-200 p-0.5" role="group" aria-label="Chart type">
            {(
              [
                { id: "area", label: "Area chart", Icon: LineChartIcon },
                { id: "bar", label: "Bar chart", Icon: BarChart3 },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={chartStyle === id}
                onClick={() => setChartStyle(id)}
                className={cn(
                  "rounded-md p-1.5 transition-colors",
                  chartStyle === id ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </button>
            ))}
          </div>
        </>
      }
    >
      {/* Metric tabs: each shows its period total and switches the chart */}
      <div className="grid grid-cols-3 border-b border-slate-100" role="group" aria-label="Chart metric">
        {METRICS.map((item) => {
          const isActive = item.id === activeMetric;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveMetric(item.id)}
              className={cn(
                "relative min-w-0 px-4 py-3 text-left transition-colors sm:px-5",
                "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:transition-colors",
                isActive ? "after:bg-blue-600" : "after:bg-transparent hover:bg-slate-50/70"
              )}
            >
              <span className={cn("block text-xs font-medium", isActive ? "text-blue-700" : "text-slate-500")}>
                {item.label}
              </span>
              <span className="mt-1 block truncate text-sm font-semibold text-slate-900 sm:text-base">
                {item.format(totals[item.id])}
              </span>
            </button>
          );
        })}
      </div>

      <div className="px-2 pb-3 pt-4 sm:px-3">
        <div ref={plotRef} className="relative select-none">
          <svg
            width={width}
            height={CHART_HEIGHT}
            viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
            className="block h-[260px] w-full overflow-visible"
            role="img"
            aria-label={`${metric.label} by ${granularity === "hour" ? "hour" : "day"}, ${rangeLabel}`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLORS.line} stopOpacity="0.18" />
                <stop offset="100%" stopColor={COLORS.line} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Grid & y-axis */}
            {Y_TICKS.map((tick) => {
              const y = baseline - tick * innerHeight;
              return (
                <g key={tick}>
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y}
                    y2={y}
                    stroke={tick === 0 ? COLORS.baseline : COLORS.grid}
                    strokeWidth="1"
                    shapeRendering="crispEdges"
                  />
                  <text x={MARGIN.left - 10} y={y} dy="0.32em" textAnchor="end" fill={COLORS.axisText} fontSize="11">
                    {metric.axis(ceiling * tick)}
                  </text>
                </g>
              );
            })}

            {/* Series */}
            {isBar ? (
              points.map((point, index) => {
                const height = baseline - point.y;
                if (height <= 0) return null;
                const isActive = hoveredIndex === index;
                return (
                  <path
                    key={chartData[index].key}
                    d={roundedTopBar(point.x - barWidth / 2, point.y, barWidth, height, 4)}
                    fill={isActive ? COLORS.barActive : COLORS.bar}
                    fillOpacity={hoveredIndex === null || isActive ? 1 : 0.45}
                    className="transition-[fill-opacity] duration-150"
                  />
                );
              })
            ) : (
              <>
                <path d={areaPath} fill={`url(#${gradientId})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke={COLORS.line}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {count <= MAX_VISIBLE_DOTS &&
                  points.map((point, index) => (
                    <circle
                      key={chartData[index].key}
                      cx={point.x}
                      cy={point.y}
                      r={count > 24 ? 2 : 2.75}
                      fill="#ffffff"
                      stroke={COLORS.line}
                      strokeWidth="1.5"
                    />
                  ))}
              </>
            )}

            {/* Hover crosshair */}
            {hovered && (
              <g className="pointer-events-none">
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={MARGIN.top}
                  y2={baseline}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {!isBar && (
                  <>
                    <circle cx={hovered.x} cy={hovered.y} r="9" fill={COLORS.line} fillOpacity="0.12" />
                    <circle cx={hovered.x} cy={hovered.y} r="4.5" fill="#ffffff" stroke={COLORS.line} strokeWidth="2.5" />
                  </>
                )}
              </g>
            )}

            {/* X-axis labels */}
            {points.map((point, index) =>
              showXLabel(index) ? (
                <text
                  key={chartData[index].key}
                  x={point.x}
                  y={baseline + 19}
                  textAnchor={!isBar && count > 1 && index === lastIndex ? "end" : !isBar && count > 1 && index === 0 ? "start" : "middle"}
                  fill={hoveredIndex === index ? COLORS.line : COLORS.axisText}
                  fontSize="11"
                  fontWeight={hoveredIndex === index ? 600 : 400}
                >
                  {chartData[index].label}
                </text>
              ) : null
            )}

            {/* Single hover target covering the plot */}
            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={innerWidth}
              height={innerHeight}
              fill="transparent"
              className="cursor-crosshair"
              onPointerMove={handlePointer}
              onPointerDown={handlePointer}
              onPointerLeave={handlePointerLeave}
            />
          </svg>

          {/* Tooltip */}
          {hovered && (
            <div
              className="pointer-events-none absolute left-0 top-0 z-20 min-w-40 rounded-lg bg-slate-900 px-3 py-2.5 text-white shadow-lg shadow-slate-900/20"
              style={{
                left: hovered.x,
                top: Math.max(hovered.y, MARGIN.top + 24),
                transform: `translate(${
                  tooltipAlign === "center" ? "-50%" : tooltipAlign === "start" ? "-16px" : "calc(-100% + 16px)"
                }, calc(-100% - 12px))`,
              }}
            >
              <p className="whitespace-nowrap text-[11px] font-medium text-slate-300">{hovered.data.fullLabel}</p>
              <dl className="mt-1.5 space-y-1 text-xs">
                {METRICS.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4">
                    <dt className={cn("flex items-center gap-1.5", item.id === activeMetric ? "text-white" : "text-slate-400")}>
                      <span
                        className={cn("h-1.5 w-1.5 rounded-full", item.id === activeMetric ? "bg-blue-400" : "bg-slate-500")}
                        aria-hidden="true"
                      />
                      {item.label}
                    </dt>
                    <dd className="font-semibold tabular-nums">{item.format(hovered.data[item.id])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500 sm:px-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-blue-600" aria-hidden="true" />
            {metric.label} per {granularity === "hour" ? "hour" : "day"}
          </span>
          {peakIndex !== null && (
            <span>
              Peak <span className="font-semibold text-slate-700">{chartData[peakIndex].label}</span> ·{" "}
              {metric.format(values[peakIndex])}
            </span>
          )}
        </div>
      </div>
    </DashboardCard>
  );
});
