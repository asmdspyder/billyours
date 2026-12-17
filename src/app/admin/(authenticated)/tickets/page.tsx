import { requirePlatformAdmin } from "@/lib/auth";
import { sql } from "@/db";
import {
  AdminTicketsView,
  type AdminTicketRecord,
} from "@/components/admin/admin-tickets-view";

export const metadata = {
  title: "Issues & Suggestions — BillYours Admin",
};

export default async function AdminTicketsPage() {
  await requirePlatformAdmin();

  const rows = await sql`
    SELECT
      t.id,
      t.ticket_code,
      t.account_id,
      ba.business_name,
      ba.business_phone,
      u.name AS user_name,
      u.email AS user_email,
      t.type,
      t.subject,
      t.message,
      t.status,
      t.admin_notes,
      t.created_at,
      t.resolved_at
    FROM support_tickets t
    JOIN business_accounts ba ON ba.id = t.account_id
    LEFT JOIN users u ON u.id = t.user_id
    ORDER BY
      CASE t.status
        WHEN 'OPEN' THEN 0
        WHEN 'IN_PROGRESS' THEN 1
        ELSE 2
      END ASC,
      t.created_at DESC
    LIMIT 200;
  `;

  const tickets: AdminTicketRecord[] = (rows as any[]).map((r) => ({
    id: String(r.id),
    ticketCode: String(r.ticket_code),
    accountId: String(r.account_id),
    businessName: String(r.business_name),
    businessPhone: r.business_phone ? String(r.business_phone) : null,
    userName: r.user_name ? String(r.user_name) : null,
    userEmail: r.user_email ? String(r.user_email) : null,
    type: r.type === "SUGGESTION" ? "SUGGESTION" : "ISSUE",
    subject: String(r.subject),
    message: String(r.message),
    status:
      r.status === "RESOLVED"
        ? "RESOLVED"
        : r.status === "IN_PROGRESS"
        ? "IN_PROGRESS"
        : "OPEN",
    adminNotes: r.admin_notes ? String(r.admin_notes) : null,
    createdAt: new Date(r.created_at).toISOString(),
    resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
  }));

  return <AdminTicketsView initialTickets={tickets} />;
}
