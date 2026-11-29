import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Trend, TrendDirection } from "./dashboard-format";

type IconComponent = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

interface DashboardCardProps {
  title: string;
  description?: string;
  icon?: IconComponent;
  /** Optional element on the right of the header (link, toggle, …). */
  action?: ReactNode;
  children: ReactNode;
  /** Removes the body padding, for content that runs edge to edge (lists, tabs). */
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
}

/** Card shell used by every dashboard section, so headers and spacing stay consistent. */
export function DashboardCard({
  title,
  description,
  icon: Icon,
  action,
  children,
  flush = false,
  className,
  bodyClassName,
}: DashboardCardProps) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white", className)}>
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
            <span className="truncate">{title}</span>
          </h2>
          {description && <p className="mt-0.5 truncate text-xs text-slate-500">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </header>
      <div className={cn("flex-1", !flush && "p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Compact "View all"-style link for card headers. */
export function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700"
    >
      {children}
      <ArrowUpRight
        className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-px group-hover:translate-x-px"
        aria-hidden
      />
    </Link>
  );
}

const TREND_STYLES: Record<TrendDirection, string> = {
  up: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  down: "bg-rose-50 text-rose-700 ring-rose-600/15",
  flat: "bg-slate-100 text-slate-600 ring-slate-500/15",
};

const TREND_ICONS: Record<TrendDirection, IconComponent> = {
  up: TrendingUp,
  down: TrendingDown,
  flat: Minus,
};

/** Small pill showing a period-over-period change. */
export function TrendBadge({ trend }: { trend: Trend }) {
  const Icon = TREND_ICONS[trend.direction];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ring-1 ring-inset",
        TREND_STYLES[trend.direction]
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {trend.text}
    </span>
  );
}

/** Centered placeholder for sections with no data in the selected period. */
export function EmptyState({ icon: Icon, title, description }: { icon: IconComponent; title: string; description: string }) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center px-4 py-8 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-medium text-slate-700">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-slate-500">{description}</p>
    </div>
  );
}
