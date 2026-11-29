import Link from "next/link";
import { ChevronRight, Clock, ReceiptText } from "lucide-react";
import { cn } from "@/lib/utils";
import { CardLink, DashboardCard, EmptyState } from "./dashboard-card";
import { formatCurrency, getInitials } from "./dashboard-format";

export interface RecentBillData {
  id: string;
  billNumber: string;
  customerName: string | null;
  total: number;
  paymentMethod: string;
  paymentStatus: "PAID" | "UNPAID";
  completedAtLabel: string;
}

export function RecentBillsCard({ bills, rangeLabel }: { bills: RecentBillData[]; rangeLabel: string }) {
  return (
    <DashboardCard
      title="Recent bills"
      description={`Latest completed · ${rangeLabel}`}
      icon={Clock}
      action={<CardLink href="/app/bills">View all</CardLink>}
      flush
    >
      {bills.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No bills in this period"
          description="Completed bills from the selected dates will show up here."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {bills.map((bill) => (
            <li key={bill.id}>
              <Link
                href={`/app/bills/${bill.id}`}
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 sm:px-5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-50 to-indigo-100 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-600/10">
                  {getInitials(bill.customerName)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{bill.customerName || "Walk-in guest"}</p>
                  <p className="truncate text-xs text-slate-500">
                    <span className="tabular-nums">{bill.billNumber}</span> · {bill.completedAtLabel}
                  </p>
                </div>

                <span className="hidden shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 sm:inline">
                  {bill.paymentMethod}
                </span>

                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(bill.total)}</p>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex items-center rounded-full px-1.5 text-[10px] font-semibold ring-1 ring-inset",
                      bill.paymentStatus === "PAID"
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
                        : "bg-amber-50 text-amber-700 ring-amber-600/20"
                    )}
                  >
                    {bill.paymentStatus === "PAID" ? "Paid" : "Unpaid"}
                  </span>
                </div>

                <ChevronRight
                  className="hidden h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500 sm:block"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashboardCard>
  );
}
