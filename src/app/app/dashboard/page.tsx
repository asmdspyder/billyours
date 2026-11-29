import { requireBusinessAccount, checkSubscriptionStatus } from "@/lib/auth";
import { sql } from "@/db";
import { ModernDashboardClient } from "@/components/dashboard/modern-dashboard-client";
import type { SalesPoint } from "@/components/dashboard/modern-sales-chart";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import {
  addDays,
  formatRangeLabel,
  previousPeriod,
  resolveDashboardRange,
  todayInTimeZone,
} from "@/lib/dashboard-range";

export const metadata = {
  title: "Sales Dashboard — BillYours",
};

interface DashboardPageProps {
  searchParams: Promise<{
    range?: string | string[];
    from?: string | string[];
    to?: string | string[];
  }>;
}

function hourLabel(hour: number): string {
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

/** Formats bill timestamps in the business time zone (on the server, so hydration is stable). */
function createBillTimeFormat(timeZone: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  };
  try {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "Asia/Kolkata" });
  }
}

export default async function DashboardPage(props: DashboardPageProps) {
  const session = await requireBusinessAccount();
  const subStatus = checkSubscriptionStatus(session.account);

  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <SubscriptionExpiredScreen
        businessName={session.account.businessName}
        ownerName={session.user.name}
        accountId={session.account.id}
      />
    );
  }

  const accountId = session.account.id;
  const tz = session.account.timezone || "Asia/Kolkata";

  // Resolve the URL into a validated range of business-local calendar dates.
  const range = resolveDashboardRange(await props.searchParams, todayInTimeZone(tz));
  const rangeLabel = formatRangeLabel(range.from, range.to);
  const previous = previousPeriod(range);
  const rangeEnd = addDays(range.to, 1); // exclusive upper bound

  // Every query is a range scan on (account_id, completed_at) bounded by the selected
  // period, with bounds converted from business-local midnight to UTC instants.
  // All of them run concurrently; the daily series is skipped for single-day ranges.
  const [summaryRows, hourlyRows, dailyRows, paymentRows, topItemRows, recentBillRows] = await Promise.all([
    // 1. Totals for the range and for the equally long period before it (trend).
    sql`
      SELECT
        COALESCE(SUM(grand_total) FILTER (WHERE completed_at >= timezone(${tz}, ${range.from}::date::timestamp)), 0)::numeric AS sales,
        COUNT(*) FILTER (WHERE completed_at >= timezone(${tz}, ${range.from}::date::timestamp))::int AS bills,
        COALESCE(SUM(grand_total) FILTER (WHERE completed_at < timezone(${tz}, ${range.from}::date::timestamp)), 0)::numeric AS prev_sales,
        COUNT(*) FILTER (WHERE completed_at < timezone(${tz}, ${range.from}::date::timestamp))::int AS prev_bills
      FROM bills
      WHERE account_id = ${accountId}
        AND status = 'COMPLETED'
        AND completed_at >= timezone(${tz}, ${previous.from}::date::timestamp)
        AND completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp);
    `,

    // 2. Sales by hour of day across the range (chart for single days + peak hour).
    sql`
      SELECT
        EXTRACT(HOUR FROM completed_at AT TIME ZONE ${tz})::int AS hour,
        COALESCE(SUM(grand_total), 0)::numeric AS total,
        COUNT(*)::int AS count
      FROM bills
      WHERE account_id = ${accountId}
        AND status = 'COMPLETED'
        AND completed_at >= timezone(${tz}, ${range.from}::date::timestamp)
        AND completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp)
      GROUP BY 1;
    `,

    // 3. Sales per day, aggregated once and joined onto every day of the range.
    range.days > 1
      ? sql`
          WITH daily AS (
            SELECT
              (completed_at AT TIME ZONE ${tz})::date AS day,
              SUM(grand_total) AS total,
              COUNT(*)::int AS count
            FROM bills
            WHERE account_id = ${accountId}
              AND status = 'COMPLETED'
              AND completed_at >= timezone(${tz}, ${range.from}::date::timestamp)
              AND completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp)
            GROUP BY 1
          )
          SELECT
            to_char(d.day, 'YYYY-MM-DD') AS day_date,
            to_char(d.day, 'Dy') AS day_label,
            to_char(d.day, 'DD Mon') AS day_full_label,
            COALESCE(daily.total, 0)::numeric AS total,
            COALESCE(daily.count, 0)::int AS count
          FROM generate_series(${range.from}::date, ${range.to}::date, INTERVAL '1 day') AS d(day)
          LEFT JOIN daily ON daily.day = d.day::date
          ORDER BY d.day ASC;
        `
      : Promise.resolve([]),

    // 4. Collections by payment method.
    sql`
      SELECT
        COALESCE(payment_method, 'OTHER') AS payment_method,
        COUNT(*)::int AS count,
        COALESCE(SUM(grand_total), 0)::numeric AS total
      FROM bills
      WHERE account_id = ${accountId}
        AND status = 'COMPLETED'
        AND completed_at >= timezone(${tz}, ${range.from}::date::timestamp)
        AND completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp)
      GROUP BY 1
      ORDER BY total DESC;
    `,

    // 5. Top 5 items by revenue; starts from the bounded bills scan, then joins line items.
    sql`
      SELECT
        bi.item_name_snapshot AS item_name,
        COALESCE(i.category, 'General') AS category,
        SUM(bi.quantity)::numeric AS total_qty,
        SUM(bi.line_subtotal)::numeric AS total_revenue
      FROM bills b
      JOIN bill_items bi ON bi.bill_id = b.id AND bi.account_id = b.account_id
      LEFT JOIN items i ON i.id = bi.item_id AND i.account_id = b.account_id
      WHERE b.account_id = ${accountId}
        AND b.status = 'COMPLETED'
        AND b.completed_at >= timezone(${tz}, ${range.from}::date::timestamp)
        AND b.completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp)
      GROUP BY bi.item_name_snapshot, i.category
      ORDER BY total_revenue DESC
      LIMIT 5;
    `,

    // 6. Latest 6 completed bills in the range.
    sql`
      SELECT
        id,
        bill_number,
        customer_name_snapshot,
        grand_total,
        payment_method,
        payment_status,
        completed_at
      FROM bills
      WHERE account_id = ${accountId}
        AND status = 'COMPLETED'
        AND completed_at >= timezone(${tz}, ${range.from}::date::timestamp)
        AND completed_at < timezone(${tz}, ${rangeEnd}::date::timestamp)
      ORDER BY completed_at DESC
      LIMIT 6;
    `,
  ]);

  const summaryRow = summaryRows[0] ?? {};
  const summary = {
    sales: Number(summaryRow.sales) || 0,
    bills: Number(summaryRow.bills) || 0,
    prevSales: Number(summaryRow.prev_sales) || 0,
    prevBills: Number(summaryRow.prev_bills) || 0,
  };

  // Fill all 24 hours so the hourly chart has a stable x-axis.
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, count: 0 }));
  for (const row of hourlyRows) {
    const slot = hourly[Number(row.hour)];
    if (slot) {
      slot.total = Number(row.total) || 0;
      slot.count = Number(row.count) || 0;
    }
  }

  const peak = hourly.reduce((best, slot) => (slot.total > best.total ? slot : best), hourly[0]);
  const peakHour =
    peak.total > 0 ? { label: hourLabel(peak.hour), total: peak.total, count: peak.count } : null;

  const billTimeFormat = createBillTimeFormat(tz);
  const granularity = range.days > 1 ? "day" : "hour";
  const series: SalesPoint[] =
    granularity === "day"
      ? dailyRows.map((row) => ({
          key: String(row.day_date),
          label: String(row.day_full_label),
          fullLabel: `${row.day_full_label} (${row.day_label})`,
          revenue: Number(row.total) || 0,
          orders: Number(row.count) || 0,
        }))
      : hourly.map((slot) => ({
          key: String(slot.hour),
          label: hourLabel(slot.hour),
          fullLabel: `${rangeLabel}, ${hourLabel(slot.hour)} – ${hourLabel((slot.hour + 1) % 24)}`,
          revenue: slot.total,
          orders: slot.count,
        }));

  return (
    <ModernDashboardClient
      businessName={session.account.businessName}
      ownerName={session.account.ownerName}
      range={range}
      rangeLabel={rangeLabel}
      summary={summary}
      series={series}
      granularity={granularity}
      peakHour={peakHour}
      hourlyTotals={hourly.map((slot) => slot.total)}
      paymentMethods={paymentRows.map((row) => ({
        method: String(row.payment_method),
        count: Number(row.count) || 0,
        total: Number(row.total) || 0,
      }))}
      topItems={topItemRows.map((row) => ({
        name: String(row.item_name),
        category: String(row.category),
        quantity: Number(row.total_qty) || 0,
        revenue: Number(row.total_revenue) || 0,
      }))}
      recentBills={recentBillRows.map((row) => ({
        id: String(row.id),
        billNumber: String(row.bill_number),
        customerName: row.customer_name_snapshot ? String(row.customer_name_snapshot) : null,
        total: Number(row.grand_total) || 0,
        paymentMethod: String(row.payment_method || "CASH"),
        paymentStatus: row.payment_status === "UNPAID" ? "UNPAID" : "PAID",
        completedAtLabel: billTimeFormat.format(new Date(row.completed_at)),
      }))}
    />
  );
}
