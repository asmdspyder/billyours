import { CreditCard, Smartphone, Wallet, WalletCards } from "lucide-react";
import { CardLink, DashboardCard, EmptyState } from "./dashboard-card";
import { formatCurrency, formatInteger } from "./dashboard-format";

export interface PaymentMethodData {
  method: string;
  count: number;
  total: number;
}

const METHOD_STYLES: Record<string, { label: string; color: string; dot: string; Icon: typeof Wallet }> = {
  UPI: { label: "UPI", color: "#6366f1", dot: "bg-indigo-500", Icon: Smartphone },
  CASH: { label: "Cash", color: "#10b981", dot: "bg-emerald-500", Icon: Wallet },
  CARD: { label: "Card", color: "#f59e0b", dot: "bg-amber-500", Icon: CreditCard },
};
const FALLBACK_STYLE = { color: "#94a3b8", dot: "bg-slate-400", Icon: WalletCards };

function styleFor(method: string) {
  return METHOD_STYLES[method] ?? { ...FALLBACK_STYLE, label: method.charAt(0) + method.slice(1).toLowerCase() };
}

// A circle with r = 100 / 2π has a circumference of 100, so dash lengths are percentages.
const DONUT_RADIUS = 15.9155;
const SEGMENT_GAP = 1.2;

interface PaymentBreakdownProps {
  methods: PaymentMethodData[];
  rangeLabel: string;
}

export function PaymentBreakdown({ methods, rangeLabel }: PaymentBreakdownProps) {
  const totalAmount = methods.reduce((sum, m) => sum + m.total, 0);
  const totalBills = methods.reduce((sum, m) => sum + m.count, 0);
  const showGaps = methods.filter((m) => m.total > 0).length > 1;

  let offset = 0;
  const segments = methods.map((m) => {
    const share = totalAmount > 0 ? (m.total / totalAmount) * 100 : 0;
    const segment = { ...m, share, start: offset, style: styleFor(m.method) };
    offset += share;
    return segment;
  });

  return (
    <DashboardCard
      title="Collections by mode"
      description={rangeLabel}
      icon={WalletCards}
      action={<CardLink href="/app/bills">Receipts</CardLink>}
    >
      {totalAmount <= 0 ? (
        <EmptyState
          icon={WalletCards}
          title="No collections yet"
          description="Payments received in the selected period will appear here."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="relative mx-auto h-40 w-40">
            <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="18" cy="18" r={DONUT_RADIUS} fill="none" stroke="#eef0f3" strokeWidth="3.6" />
              {segments.map((segment) => {
                const length = Math.max(0, segment.share - (showGaps ? SEGMENT_GAP : 0));
                if (length <= 0) return null;
                return (
                  <circle
                    key={segment.method}
                    cx="18"
                    cy="18"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke={segment.style.color}
                    strokeWidth="3.6"
                    strokeDasharray={`${length} ${100 - length}`}
                    strokeDashoffset={-segment.start}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium text-slate-500">Collected</span>
              <span className="mt-0.5 max-w-[7.5rem] truncate text-base font-semibold tracking-tight text-slate-900">
                {formatCurrency(totalAmount)}
              </span>
              <span className="text-[11px] text-slate-500">{formatInteger(totalBills)} bills</span>
            </div>
          </div>

          <ul className="space-y-3">
            {segments.map(({ method, count, total, share, style }) => (
              <li key={method}>
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200">
                    <style.Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                        <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                        {style.label}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(total)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${share}%`, backgroundColor: style.color }}
                        />
                      </div>
                      <span className="w-24 shrink-0 text-right text-[11px] tabular-nums text-slate-500">
                        {share.toFixed(1)}% · {formatInteger(count)} {count === 1 ? "bill" : "bills"}
                      </span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </DashboardCard>
  );
}
