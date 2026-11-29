import { Award, PackageSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { CardLink, DashboardCard, EmptyState } from "./dashboard-card";
import { formatCurrency, formatInteger } from "./dashboard-format";

export interface TopItemData {
  name: string;
  category: string;
  quantity: number;
  revenue: number;
}

const RANK_STYLES = [
  "bg-amber-100 text-amber-800 ring-amber-500/25",
  "bg-slate-100 text-slate-700 ring-slate-400/25",
  "bg-orange-50 text-orange-700 ring-orange-500/20",
];

export function TopItemsCard({ items, rangeLabel }: { items: TopItemData[]; rangeLabel: string }) {
  const maxRevenue = items[0]?.revenue || 1;

  return (
    <DashboardCard
      title="Top selling items"
      description={`By revenue · ${rangeLabel}`}
      icon={Award}
      action={<CardLink href="/app/items">Catalog</CardLink>}
    >
      {items.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="No items sold"
          description="Items and services sold in the selected period will be ranked here."
        />
      ) : (
        <ol className="space-y-4">
          {items.map((item, index) => (
            <li key={`${item.name}|${item.category}`} className="flex items-start gap-3">
              <span
                className={cn(
                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ring-1 ring-inset",
                  RANK_STYLES[index] ?? "bg-slate-50 text-slate-500 ring-slate-300/30"
                )}
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm font-medium text-slate-900" title={item.name}>
                    {item.name}
                  </p>
                  <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                    {formatCurrency(item.revenue)}
                  </p>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                  <span className="truncate">{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0 tabular-nums">{formatInteger(item.quantity)} sold</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500"
                    style={{ width: `${Math.max(2, (item.revenue / maxRevenue) * 100)}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </DashboardCard>
  );
}
