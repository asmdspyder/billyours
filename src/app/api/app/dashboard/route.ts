import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/db";
import { checkSubscriptionStatus, requireApiBusinessAccount } from "@/lib/auth";

export const dynamic = "force-dynamic";

const presets = ["today", "yesterday", "this_month", "last_month"] as const;
type Preset = (typeof presets)[number];

export async function GET(request: NextRequest) {
  const auth = await requireApiBusinessAccount();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const subStatus = checkSubscriptionStatus(session.account);
  if (subStatus.isExpired && !session.isImpersonating) {
    return NextResponse.json(
      { error: subStatus.message || "Subscription expired.", code: "SUBSCRIPTION_EXPIRED" },
      { status: 403 }
    );
  }
  const accountId = session.account.id;
  const timezone = session.account.timezone || "Asia/Kolkata";
  const params = request.nextUrl.searchParams;
  const preset = params.get("preset");
  const startDate = params.get("startDate");
  const endDate = params.get("endDate");

  let dateRange: { start_date: string; end_date: string } | undefined;

  if (preset && presets.includes(preset as Preset)) {
    const ranges = await sql`
      SELECT
        CASE ${preset}
          WHEN 'today' THEN (now() AT TIME ZONE ${timezone})::date
          WHEN 'yesterday' THEN (now() AT TIME ZONE ${timezone})::date - 1
          WHEN 'this_month' THEN date_trunc('month', now() AT TIME ZONE ${timezone})::date
          ELSE (date_trunc('month', now() AT TIME ZONE ${timezone}) - INTERVAL '1 month')::date
        END::text AS start_date,
        CASE ${preset}
          WHEN 'today' THEN (now() AT TIME ZONE ${timezone})::date
          WHEN 'yesterday' THEN (now() AT TIME ZONE ${timezone})::date - 1
          WHEN 'this_month' THEN (now() AT TIME ZONE ${timezone})::date
          ELSE (date_trunc('month', now() AT TIME ZONE ${timezone})::date - 1)
        END::text AS end_date;
    `;
    dateRange = ranges[0] as { start_date: string; end_date: string } | undefined;
  } else if (isValidDate(startDate) && isValidDate(endDate) && startDate <= endDate) {
    dateRange = { start_date: startDate, end_date: endDate };
  }

  if (!dateRange) {
    return NextResponse.json({ error: "Select a valid date range." }, { status: 400 });
  }

  const { start_date: startDateValue, end_date: endDateValue } = dateRange;
  const rangeDays =
    (Date.parse(`${endDateValue}T00:00:00Z`) - Date.parse(`${startDateValue}T00:00:00Z`)) /
    86_400_000 +
    1;
  if (rangeDays > 3660) {
    return NextResponse.json(
      { error: "Choose a date range of 10 years or less." },
      { status: 400 }
    );
  }

  const [summaryResult, dailyResult, paymentResult, itemResult, billsResult] =
    await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(grand_total), 0)::numeric AS revenue,
          COUNT(id)::int AS bills,
          COALESCE(AVG(grand_total), 0)::numeric AS average_bill,
          (
            SELECT COALESCE(SUM(today.grand_total), 0)::numeric
            FROM bills today
            WHERE today.account_id = ${accountId}
              AND today.status = 'COMPLETED'
              AND today.completed_at >= timezone(${timezone}, ((now() AT TIME ZONE ${timezone})::date)::timestamp)
              AND today.completed_at < timezone(${timezone}, ((now() AT TIME ZONE ${timezone})::date + 1)::timestamp)
          ) AS today_revenue,
          (
            SELECT COALESCE(SUM(month.grand_total), 0)::numeric
            FROM bills month
            WHERE month.account_id = ${accountId}
              AND month.status = 'COMPLETED'
              AND month.completed_at >= timezone(${timezone}, date_trunc('month', now() AT TIME ZONE ${timezone}))
              AND month.completed_at < timezone(${timezone}, ((now() AT TIME ZONE ${timezone})::date + 1)::timestamp)
          ) AS this_month_revenue
        FROM bills
        WHERE account_id = ${accountId}
          AND status = 'COMPLETED'
          AND completed_at >= timezone(${timezone}, ${startDateValue}::date::timestamp)
          AND completed_at < timezone(${timezone}, (${endDateValue}::date + 1)::timestamp);
      `,
      sql`
        SELECT
          d.day::date::text AS day_date,
          to_char(d.day, 'DD Mon') AS day_label,
          COALESCE(SUM(b.grand_total), 0)::numeric AS revenue,
          COUNT(b.id)::int AS bills
        FROM generate_series(${startDateValue}::date, ${endDateValue}::date, INTERVAL '1 day') d(day)
        LEFT JOIN bills b
          ON b.account_id = ${accountId}
          AND b.status = 'COMPLETED'
          AND b.completed_at >= timezone(${timezone}, d.day::timestamp)
          AND b.completed_at < timezone(${timezone}, (d.day + INTERVAL '1 day')::timestamp)
        GROUP BY d.day
        ORDER BY d.day;
      `,
      sql`
        SELECT
          payment_method,
          COUNT(id)::int AS count,
          COALESCE(SUM(grand_total), 0)::numeric AS total
        FROM bills
        WHERE account_id = ${accountId}
          AND status = 'COMPLETED'
          AND completed_at >= timezone(${timezone}, ${startDateValue}::date::timestamp)
          AND completed_at < timezone(${timezone}, (${endDateValue}::date + 1)::timestamp)
        GROUP BY payment_method
        ORDER BY total DESC;
      `,
      sql`
        SELECT
          bi.item_name_snapshot AS item_name,
          COALESCE(i.category, 'General') AS category,
          SUM(bi.quantity)::numeric AS quantity,
          SUM(bi.line_subtotal)::numeric AS revenue
        FROM bill_items bi
        JOIN bills b
          ON b.id = bi.bill_id
          AND b.account_id = ${accountId}
          AND b.status = 'COMPLETED'
          AND b.completed_at >= timezone(${timezone}, ${startDateValue}::date::timestamp)
          AND b.completed_at < timezone(${timezone}, (${endDateValue}::date + 1)::timestamp)
        LEFT JOIN items i ON i.id = bi.item_id AND i.account_id = ${accountId}
        WHERE bi.account_id = ${accountId}
        GROUP BY bi.item_name_snapshot, i.category
        ORDER BY revenue DESC
        LIMIT 5;
      `,
      sql`
        SELECT
          id,
          bill_number,
          customer_name_snapshot,
          grand_total,
          payment_method,
          completed_at
        FROM bills
        WHERE account_id = ${accountId}
          AND status = 'COMPLETED'
          AND completed_at >= timezone(${timezone}, ${startDateValue}::date::timestamp)
          AND completed_at < timezone(${timezone}, (${endDateValue}::date + 1)::timestamp)
        ORDER BY completed_at DESC
        LIMIT 6;
      `,
    ]);

  const summary = summaryResult[0];
  return NextResponse.json({
    startDate: startDateValue,
    endDate: endDateValue,
    summary: {
      revenue: String(summary?.revenue || 0),
      bills: Number(summary?.bills || 0),
      averageBill: String(summary?.average_bill || 0),
      todayRevenue: String(summary?.today_revenue || 0),
      thisMonthRevenue: String(summary?.this_month_revenue || 0),
    },
    daily: dailyResult.map((row) => ({
      date: String(row.day_date),
      label: String(row.day_label),
      revenue: Number(row.revenue) || 0,
      bills: Number(row.bills) || 0,
    })),
    paymentMethods: paymentResult.map((row) => ({
      method: String(row.payment_method || "Other"),
      bills: Number(row.count) || 0,
      revenue: String(row.total || 0),
    })),
    topItems: itemResult.map((row) => ({
      name: String(row.item_name),
      category: String(row.category),
      quantity: String(row.quantity || 0),
      revenue: String(row.revenue || 0),
    })),
    recentBills: billsResult.map((row) => ({
      id: String(row.id),
      number: String(row.bill_number),
      customer: row.customer_name_snapshot ? String(row.customer_name_snapshot) : "Walk-in Customer",
      total: String(row.grand_total || 0),
      paymentMethod: String(row.payment_method || "CASH"),
      completedAt: new Date(row.completed_at).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: timezone,
      }),
    })),
  });
}

function isValidDate(value: string | null): value is string {
  return Boolean(
    value &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
