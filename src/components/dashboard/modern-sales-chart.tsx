"use client";

import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { TrendingUp } from "lucide-react";
import { DashboardCard } from "./dashboard-card";
import { formatCompactCurrency, formatCurrency, formatInteger } from "./dashboard-format";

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

// Plot geometry in CSS pixels; the width follows the container.
const CHART_HEIGHT = 260;
const MARGIN = { top: 16, right: 16, bottom: 30, left: 52 };
const DEFAULT_WIDTH = 720;
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1];
const MIN_LABEL_SPACING = 56;
const MAX_VISIBLE_DOTS = 62;

const COLORS = {
  line: "#2563eb",
  grid: "#eceef2",
  baseline: "#dde1e7",
  axisText: "#8a93a3",
} as const;

/** Rounds the axis maximum up to 1, 2, 2.5, 5 or 10 × 10ⁿ. */
function niceCeiling(max: number): number {
  const value = Math.max(max, 100);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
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
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [plotRef, measuredWidth] = useElementWidth<HTMLDivElement>();
  const gradientId = `sales-area-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Clear a stale hover when a new range arrives (adjusting state during render).
  const [renderedSeries, setRenderedSeries] = useState(series);
  if (renderedSeries !== series) {
    setRenderedSeries(series);
    setHoveredIndex(null);
  }

  const chartData = useMemo(
    () => series.map((point) => ({ ...point, avg: point.orders > 0 ? point.revenue / point.orders : 0 })),
    [series]
  );
  const values = useMemo(() => chartData.map((point) => point.revenue), [chartData]);
  const ceiling = useMemo(() => niceCeiling(Math.max(0, ...values)), [values]);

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
  const step = count > 1 ? innerWidth / (count - 1) : 0;

  const points = useMemo(
    () =>
      values.map((value, index) => ({
        x: count === 1
          ? MARGIN.left + innerWidth / 2
          : MARGIN.left + index * step,
        y: baseline - (value / ceiling) * innerHeight,
      })),
    [values, count, innerWidth, step, baseline, ceiling, innerHeight]
  );

  const { linePath, areaPath } = useMemo(() => {
    if (points.length === 0) return { linePath: "", areaPath: "" };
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
  }, [points, baseline]);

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
    const raw = step > 0 ? Math.round((x - MARGIN.left) / step) : 0;
    setHoveredIndex(Math.min(lastIndex, Math.max(0, raw)));
  };

  const handlePointerLeave = (event: PointerEvent<SVGRectElement>) => {
    // Touch keeps the tooltip after a tap; a mouse hides it when leaving the plot.
    if (event.pointerType === "mouse") setHoveredIndex(null);
  };

  const hovered = hoveredIndex !== null && points[hoveredIndex] ? { ...points[hoveredIndex], data: chartData[hoveredIndex] } : null;
  const tooltipAlign = hovered ? (hovered.x < 110 ? "start" : hovered.x > width - 110 ? "end" : "center") : "center";

  return (
    <DashboardCard
      title="Sales overview"
      description={`${granularity === "hour" ? "Hourly" : "Daily"} · ${rangeLabel}`}
      icon={TrendingUp}
      flush
      action={
        isLive ? (
          <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/15 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Live
          </span>
        ) : null
      }
    >
      <div className="px-2 pb-3 pt-4 sm:px-3">
        <div ref={plotRef} className="relative select-none">
          <svg
            width={width}
            height={CHART_HEIGHT}
            viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
            className="block h-[260px] w-full overflow-visible"
            role="img"
            aria-label={`Revenue by ${granularity === "hour" ? "hour" : "day"}, ${rangeLabel}`}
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
                    {formatCompactCurrency(ceiling * tick)}
                  </text>
                </g>
              );
            })}

            {/* Series */}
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
                <circle cx={hovered.x} cy={hovered.y} r="9" fill={COLORS.line} fillOpacity="0.12" />
                <circle cx={hovered.x} cy={hovered.y} r="4.5" fill="#ffffff" stroke={COLORS.line} strokeWidth="2.5" />
              </g>
            )}

            {/* X-axis labels */}
            {points.map((point, index) =>
              showXLabel(index) ? (
                <text
                  key={chartData[index].key}
                  x={point.x}
                  y={baseline + 19}
                  textAnchor={count > 1 && index === lastIndex ? "end" : count > 1 && index === 0 ? "start" : "middle"}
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
                <div className="flex items-center justify-between gap-4">
                  <dt className="flex items-center gap-1.5 text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-400" aria-hidden="true" />
                    Revenue
                  </dt>
                  <dd className="font-semibold tabular-nums">{formatCurrency(hovered.data.revenue)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Bills</dt>
                  <dd className="font-semibold tabular-nums">{formatInteger(hovered.data.orders)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Avg bill</dt>
                  <dd className="font-semibold tabular-nums">{formatCurrency(hovered.data.avg)}</dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500 sm:px-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-blue-600" aria-hidden="true" />
            Revenue per {granularity === "hour" ? "hour" : "day"}
          </span>
          {peakIndex !== null && (
            <span>
              Peak <span className="font-semibold text-slate-700">{chartData[peakIndex].label}</span> ·{" "}
              {formatCurrency(values[peakIndex])}
            </span>
          )}
        </div>
      </div>
    </DashboardCard>
  );
});
