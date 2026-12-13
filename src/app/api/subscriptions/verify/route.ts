import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/db";
import { requireApiAccountOwner } from "@/lib/auth";
import {
  isValidBillingFrequency,
  SUBSCRIPTION_PLANS,
  verifyRazorpayCheckoutSignature,
} from "@/lib/razorpay-core";
import {
  fetchRazorpayPayment,
  fetchRazorpaySubscription,
  getRazorpayServerCredentials,
  RazorpayApiError,
} from "@/lib/razorpay";
import {
  cancelSupersededSubscriptions,
  resolveBillingFrequencyForPlanId,
  syncSubscriptionFromRazorpay,
} from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  razorpay_payment_id: z.string().min(5).max(120),
  razorpay_subscription_id: z.string().min(5).max(120),
  razorpay_signature: z.string().min(10).max(256),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAccountOwner();
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const raw = await request.json().catch(() => null);
    const parsed = verifySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payment verification payload." },
        { status: 400 }
      );
    }

    const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } = parsed.data;

    // 1. Verify subscription belongs to this business account
    const localSubs = await sql`
      SELECT id, account_id, razorpay_plan_id, billing_frequency
      FROM account_subscriptions
      WHERE razorpay_subscription_id = ${razorpay_subscription_id}
      LIMIT 1;
    `;

    if (localSubs.length === 0 || localSubs[0].account_id !== session.account.id) {
      return NextResponse.json(
        { error: "Subscription does not belong to this business account." },
        { status: 403 }
      );
    }

    // 2. Verify Razorpay Checkout HMAC signature
    const { keySecret } = getRazorpayServerCredentials();
    const sigValid = verifyRazorpayCheckoutSignature({
      paymentId: razorpay_payment_id,
      subscriptionId: razorpay_subscription_id,
      signature: razorpay_signature,
      keySecret,
    });

    if (!sigValid) {
      console.warn(
        `[SUBSCRIPTION_VERIFY_SIG_INVALID] account=${session.account.id} sub=${razorpay_subscription_id}`
      );
      return NextResponse.json(
        { error: "Invalid payment signature. Verification failed." },
        { status: 400 }
      );
    }

    // 3. Fetch authoritative subscription & payment from Razorpay API
    const [rzpSub, rzpPayment] = await Promise.all([
      fetchRazorpaySubscription(razorpay_subscription_id),
      fetchRazorpayPayment(razorpay_payment_id),
    ]);

    if (rzpSub.notes?.account_id && rzpSub.notes.account_id !== session.account.id) {
      return NextResponse.json(
        { error: "Subscription account mismatch." },
        { status: 403 }
      );
    }

    const paymentStatus = String(rzpPayment.status || "").toLowerCase();
    if (paymentStatus !== "captured" && paymentStatus !== "authorized") {
      return NextResponse.json(
        { error: `Payment is in status '${paymentStatus}' and not yet confirmed.` },
        { status: 400 }
      );
    }

    const frequency =
      (isValidBillingFrequency(localSubs[0].billing_frequency)
        ? localSubs[0].billing_frequency
        : await resolveBillingFrequencyForPlanId(
            rzpSub.plan_id,
            rzpSub.notes?.billing_frequency
          )) || "MONTHLY";

    const expectedPlan = SUBSCRIPTION_PLANS[frequency];
    if (String(rzpPayment.currency || "").toUpperCase() !== expectedPlan.currency) {
      return NextResponse.json(
        { error: "Payment currency mismatch." },
        { status: 400 }
      );
    }

    if (rzpSub.plan_id !== localSubs[0].razorpay_plan_id) {
      return NextResponse.json(
        { error: "Subscription plan mismatch." },
        { status: 400 }
      );
    }

    // 4. Sync subscription and record payment idempotently
    const { transition } = await syncSubscriptionFromRazorpay({
      accountId: session.account.id,
      rzpSub,
      frequency,
      source: "verify",
      rzpPayment,
    });

    // 5. Cancel any older active Razorpay subscription if switching plans
    await cancelSupersededSubscriptions(session.account.id, rzpSub.id);

    revalidatePath("/app", "layout");
    revalidatePath("/app/settings");
    revalidatePath("/admin/accounts");
    revalidatePath(`/admin/accounts/${session.account.id}`);

    return NextResponse.json({
      success: true,
      subscriptionStatus: transition.subscriptionStatus,
      subscriptionPlan: transition.subscriptionPlan,
      razorpaySubscriptionStatus: transition.razorpaySubscriptionStatus,
      subscriptionEndsAt: transition.subscriptionEndsAt
        ? transition.subscriptionEndsAt.toISOString()
        : null,
      paymentId: razorpay_payment_id,
    });
  } catch (err: any) {
    console.error("[SUBSCRIPTION_VERIFY_ERROR]", err);
    if (err instanceof RazorpayApiError) {
      return NextResponse.json(
        { error: err.message, code: err.razorpayCode || "RAZORPAY_ERROR" },
        { status: err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to verify subscription payment." },
      { status: 500 }
    );
  }
}
