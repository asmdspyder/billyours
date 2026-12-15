import { requireAccountOwner, checkSubscriptionStatus } from "@/lib/auth";
import { SettingsForm } from "@/components/settings/settings-form";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import { SubscriptionManagementCard } from "@/components/subscription/subscription-management-card";
import { getAccountSubscriptionOverview } from "@/lib/subscription-service";

export const metadata = {
  title: "Settings — BillYours",
};

export default async function SettingsPage() {
  const session = await requireAccountOwner();
  const subStatus = checkSubscriptionStatus(session.account);
  const canManageBilling =
    session.membershipRole === "OWNER" || session.user.role === "ADMIN";

  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <SubscriptionExpiredScreen
        businessName={session.account.businessName}
        ownerName={session.user.name}
        accountId={session.account.id}
        canManageBilling={canManageBilling}
        razorpaySubscriptionStatus={session.account.razorpaySubscriptionStatus}
        statusMessage={subStatus.message}
      />
    );
  }

  const overview = await getAccountSubscriptionOverview(session.account.id);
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

  return (
    <div className="app-container app-scroll space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">Business Settings</h1>
        <p className="text-xs md:text-sm text-slate-500">
          Manage your business information, receipt preferences, and plan payments.
        </p>
      </div>

      <SettingsForm account={session.account} user={session.user} />

      <SubscriptionManagementCard
        ownerEmail={session.user.email}
        canManageBilling={canManageBilling}
        initialState={{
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
        }}
      />
    </div>
  );
}
