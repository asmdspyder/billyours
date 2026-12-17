import { requireBusinessAccount, checkSubscriptionStatus } from "@/lib/auth";
import { sql } from "@/db";
import { AccountWorkspace } from "@/components/account/account-workspace";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import { getAccountSubscriptionOverview } from "@/lib/subscription-service";

export const metadata = {
  title: "Account — BillYours",
};

export default async function AccountPage() {
  const session = await requireBusinessAccount();
  const subStatus = checkSubscriptionStatus(session.account);
  const canManageAccount =
    session.membershipRole === "OWNER" || session.user.role === "ADMIN";

  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <SubscriptionExpiredScreen
        businessName={session.account.businessName}
        ownerName={session.user.name}
        accountId={session.account.id}
        canManageBilling={canManageAccount}
        razorpaySubscriptionStatus={session.account.razorpaySubscriptionStatus}
        statusMessage={subStatus.message}
      />
    );
  }

  const [overview, ticketRows] = await Promise.all([
    canManageAccount ? getAccountSubscriptionOverview(session.account.id) : Promise.resolve(null),
    sql`
      SELECT id, ticket_code, type, subject, message, status, admin_notes, created_at
      FROM support_tickets
      WHERE account_id = ${session.account.id}
      ORDER BY created_at DESC
      LIMIT 25;
    `,
  ]);

  const payments = (overview?.payments || []).map((p: any) => ({
    id: String(p.id),
    razorpayPaymentId: String(p.razorpay_payment_id),
    razorpayOrderId: p.razorpay_order_id ? String(p.razorpay_order_id) : null,
    razorpaySubscriptionId: p.razorpay_subscription_id ? String(p.razorpay_subscription_id) : null,
    billingFrequency: p.billing_frequency ? String(p.billing_frequency) : null,
    amountPaise: Number(p.amount_paise),
    currency: String(p.currency || "INR"),
    status: String(p.status),
    method: p.method ? String(p.method) : null,
    paidAt: p.paid_at ? new Date(p.paid_at).toISOString() : null,
    createdAt: new Date(p.created_at).toISOString(),
  }));

  const initialTickets = (ticketRows as any[]).map((t) => ({
    id: String(t.id),
    ticketCode: String(t.ticket_code),
    type: (t.type === "SUGGESTION" ? "SUGGESTION" : "ISSUE") as "ISSUE" | "SUGGESTION",
    subject: String(t.subject),
    message: String(t.message),
    status: (
      t.status === "RESOLVED"
        ? "RESOLVED"
        : t.status === "IN_PROGRESS"
        ? "IN_PROGRESS"
        : "OPEN"
    ) as "OPEN" | "IN_PROGRESS" | "RESOLVED",
    adminNotes: t.admin_notes ? String(t.admin_notes) : null,
    createdAt: new Date(t.created_at).toISOString(),
  }));

  return (
    <div className="app-container app-scroll">
      <AccountWorkspace
        account={session.account}
        user={session.user}
        canManageAccount={canManageAccount}
        isImpersonating={session.isImpersonating}
        subscriptionInitialState={
          canManageAccount
            ? {
                status: subStatus.status,
                daysRemaining: subStatus.daysRemaining,
                subscriptionPlan: session.account.subscriptionPlan,
                billingFrequency: session.account.billingFrequency || session.account.subscriptionPlan,
                razorpaySubscriptionId: session.account.razorpaySubscriptionId,
                razorpayOrderId: session.account.razorpayOrderId,
                razorpayPlanId: session.account.razorpayPlanId,
                razorpaySubscriptionStatus: session.account.razorpaySubscriptionStatus,
                lastPaymentId: session.account.lastPaymentId,
                lastPaymentAt: session.account.lastPaymentAt
                  ? session.account.lastPaymentAt.toISOString()
                  : null,
                cancelAtPeriodEnd: session.account.cancelAtPeriodEnd,
                cancelledAt: session.account.cancelledAt
                  ? session.account.cancelledAt.toISOString()
                  : null,
                cancellationReason: session.account.cancellationReason,
                trialEndsAt: session.account.trialEndsAt.toISOString(),
                subscriptionStartsAt: session.account.subscriptionStartsAt
                  ? session.account.subscriptionStartsAt.toISOString()
                  : null,
                subscriptionEndsAt: session.account.subscriptionEndsAt
                  ? session.account.subscriptionEndsAt.toISOString()
                  : null,
                payments,
              }
            : null
        }
        initialTickets={initialTickets}
      />
    </div>
  );
}
