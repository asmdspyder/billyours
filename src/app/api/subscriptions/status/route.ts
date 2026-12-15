import { NextRequest, NextResponse } from "next/server";
import { checkSubscriptionStatus, requireApiBusinessAccount } from "@/lib/auth";
import {
  getAccountSubscriptionOverview,
  syncLatestAccountOrder,
  syncLatestAccountSubscription,
} from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiBusinessAccount();
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const shouldSync = request.nextUrl.searchParams.get("sync") === "1";
    if (shouldSync) {
      try {
        await syncLatestAccountOrder(session.account.id);
        await syncLatestAccountSubscription(session.account.id);
      } catch (syncErr) {
        console.warn("[PAYMENT_SYNC_WARN]", (syncErr as Error)?.message || syncErr);
      }
    }

    const overview = await getAccountSubscriptionOverview(session.account.id);
    if (!overview) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const acc = overview.account;
    const computed = checkSubscriptionStatus({
      ...session.account,
      status: acc.status,
      subscriptionStatus: acc.subscription_status,
      subscriptionPlan: acc.subscription_plan,
      billingFrequency: acc.billing_frequency || acc.subscription_plan,
      razorpaySubscriptionStatus: acc.razorpay_subscription_status,
      trialEndsAt: new Date(acc.trial_ends_at),
      subscriptionStartsAt: acc.subscription_starts_at ? new Date(acc.subscription_starts_at) : null,
      subscriptionEndsAt: acc.subscription_ends_at ? new Date(acc.subscription_ends_at) : null,
    });

    return NextResponse.json({
      canManageBilling:
        session.membershipRole === "OWNER" || session.user.role === "ADMIN",
      accountId: acc.id,
      businessName: acc.business_name,
      ownerName: acc.owner_name,
      email: acc.business_email || session.user.email,
      phone: acc.business_phone,
      subscriptionStatus: computed.status,
      isActive: computed.isActive,
      isExpired: computed.isExpired,
      daysRemaining: computed.daysRemaining,
      statusMessage: computed.message || null,
      subscriptionPlan: acc.subscription_plan || null,
      billingFrequency: acc.billing_frequency || acc.subscription_plan || null,
      razorpaySubscriptionId: acc.razorpay_subscription_id || null,
      razorpayOrderId: acc.razorpay_order_id || null,
      razorpayPlanId: acc.razorpay_plan_id || null,
      razorpaySubscriptionStatus: acc.razorpay_subscription_status || null,
      lastPaymentId: acc.last_payment_id || null,
      lastPaymentAt: acc.last_payment_at ? new Date(acc.last_payment_at).toISOString() : null,
      cancelAtPeriodEnd: Boolean(acc.cancel_at_period_end),
      cancelledAt: acc.cancelled_at ? new Date(acc.cancelled_at).toISOString() : null,
      cancellationReason: acc.cancellation_reason || null,
      trialStartsAt: new Date(acc.trial_starts_at).toISOString(),
      trialEndsAt: new Date(acc.trial_ends_at).toISOString(),
      subscriptionStartsAt: acc.subscription_starts_at
        ? new Date(acc.subscription_starts_at).toISOString()
        : null,
      subscriptionEndsAt: acc.subscription_ends_at
        ? new Date(acc.subscription_ends_at).toISOString()
        : null,
      payments: overview.payments.map((p: any) => ({
        id: p.id,
        razorpayPaymentId: p.razorpay_payment_id,
        razorpayOrderId: p.razorpay_order_id || null,
        razorpaySubscriptionId: p.razorpay_subscription_id || null,
        billingFrequency: p.billing_frequency,
        amountPaise: Number(p.amount_paise),
        currency: p.currency,
        status: p.status,
        method: p.method,
        paidAt: p.paid_at ? new Date(p.paid_at).toISOString() : null,
        createdAt: new Date(p.created_at).toISOString(),
      })),
    });
  } catch (err) {
    console.error("[SUBSCRIPTION_STATUS_ERROR]", err);
    return NextResponse.json(
      { error: "Unable to load subscription status." },
      { status: 500 }
    );
  }
}
