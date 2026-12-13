import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/db";
import { requireApiAccountOwner } from "@/lib/auth";
import { isValidBillingFrequency } from "@/lib/razorpay-core";
import {
  cancelRazorpaySubscription,
  fetchRazorpaySubscription,
  RazorpayApiError,
} from "@/lib/razorpay";
import {
  resolveBillingFrequencyForPlanId,
  syncSubscriptionFromRazorpay,
} from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

const cancelSchema = z
  .object({
    cancelAtCycleEnd: z.boolean().optional().default(true),
    reason: z.string().max(300).optional(),
  })
  .optional()
  .default({ cancelAtCycleEnd: true });

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAccountOwner();
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const raw = await request.json().catch(() => ({}));
    const parsed = cancelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid cancellation request." },
        { status: 400 }
      );
    }

    const { cancelAtCycleEnd, reason } = parsed.data;
    const accountId = session.account.id;

    // Look up active Razorpay subscription for this business account
    const subIdFromAccount = session.account.razorpaySubscriptionId;
    const activeSubRows = await sql`
      SELECT razorpay_subscription_id, billing_frequency, status
      FROM account_subscriptions
      WHERE account_id = ${accountId}
        AND (
          razorpay_subscription_id = ${subIdFromAccount || ""}
          OR status IN ('active', 'authenticated', 'pending', 'paused')
        )
      ORDER BY created_at DESC
      LIMIT 1;
    `;

    const targetRzpSubId =
      (activeSubRows[0]?.razorpay_subscription_id as string | undefined) ||
      subIdFromAccount;

    if (!targetRzpSubId) {
      return NextResponse.json(
        { error: "No active Razorpay subscription found for this account." },
        { status: 400 }
      );
    }

    if (session.account.cancelAtPeriodEnd && cancelAtCycleEnd) {
      return NextResponse.json(
        { error: "This subscription is already scheduled for cancellation at period end." },
        { status: 400 }
      );
    }

    let rzpSub;
    try {
      rzpSub = await cancelRazorpaySubscription(targetRzpSubId, cancelAtCycleEnd);
    } catch (err) {
      // If already cancelled in Razorpay, fetch current state and sync locally
      if (err instanceof RazorpayApiError && err.statusCode === 400) {
        rzpSub = await fetchRazorpaySubscription(targetRzpSubId);
      } else {
        throw err;
      }
    }

    const freq =
      (isValidBillingFrequency(activeSubRows[0]?.billing_frequency)
        ? activeSubRows[0].billing_frequency
        : await resolveBillingFrequencyForPlanId(
            rzpSub.plan_id,
            rzpSub.notes?.billing_frequency
          )) ||
      session.account.subscriptionPlan ||
      "MONTHLY";

    const { transition } = await syncSubscriptionFromRazorpay({
      accountId,
      rzpSub,
      frequency: freq,
      source: cancelAtCycleEnd ? "cancel_period_end" : "cancel_immediate",
      cancellationReason: reason?.trim() || "Cancelled by customer",
    });

    revalidatePath("/app", "layout");
    revalidatePath("/app/settings");
    revalidatePath("/admin/accounts");
    revalidatePath(`/admin/accounts/${accountId}`);

    return NextResponse.json({
      success: true,
      subscriptionStatus: transition.subscriptionStatus,
      razorpaySubscriptionStatus: transition.razorpaySubscriptionStatus,
      cancelAtPeriodEnd: transition.cancelAtPeriodEnd,
      cancelledAt: transition.cancelledAt ? transition.cancelledAt.toISOString() : null,
      subscriptionEndsAt: transition.subscriptionEndsAt
        ? transition.subscriptionEndsAt.toISOString()
        : null,
    });
  } catch (err: any) {
    console.error("[SUBSCRIPTION_CANCEL_ERROR]", err);
    if (err instanceof RazorpayApiError) {
      return NextResponse.json(
        { error: err.message, code: err.razorpayCode || "RAZORPAY_ERROR" },
        { status: err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to cancel subscription." },
      { status: 500 }
    );
  }
}
