import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/db";
import { requireApiAccountOwner } from "@/lib/auth";
import {
  isValidBillingFrequency,
  SUBSCRIPTION_PLANS,
  verifyRazorpayOrderSignature,
} from "@/lib/razorpay-core";
import {
  captureRazorpayPayment,
  fetchRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayServerCredentials,
  RazorpayApiError,
} from "@/lib/razorpay";
import { activateDirectOrderPaymentIdempotent } from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  razorpay_payment_id: z.string().min(5).max(120),
  razorpay_order_id: z.string().min(5).max(120),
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

    const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = parsed.data;

    // 1. Verify order belongs to this business account
    const localOrders = await sql`
      SELECT id, account_id, billing_frequency, amount_paise
      FROM subscription_orders
      WHERE razorpay_order_id = ${razorpay_order_id}
      LIMIT 1;
    `;

    if (localOrders.length === 0 || localOrders[0].account_id !== session.account.id) {
      return NextResponse.json(
        { error: "Order does not belong to this business account." },
        { status: 403 }
      );
    }

    // 2. Verify Razorpay Checkout Order HMAC signature
    const { keySecret } = getRazorpayServerCredentials();
    const sigValid = verifyRazorpayOrderSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      keySecret,
    });

    if (!sigValid) {
      console.warn(
        `[ORDER_VERIFY_SIG_INVALID] account=${session.account.id} order=${razorpay_order_id}`
      );
      return NextResponse.json(
        { error: "Invalid payment signature. Verification failed." },
        { status: 400 }
      );
    }

    // 3. Fetch authoritative order & payment from Razorpay API
    const [rzpOrder, rawPayment] = await Promise.all([
      fetchRazorpayOrder(razorpay_order_id),
      fetchRazorpayPayment(razorpay_payment_id),
    ]);

    if (rzpOrder.notes?.account_id && rzpOrder.notes.account_id !== session.account.id) {
      return NextResponse.json(
        { error: "Order account mismatch." },
        { status: 403 }
      );
    }

    if (rawPayment.order_id && rawPayment.order_id !== razorpay_order_id) {
      return NextResponse.json(
        { error: "Payment does not belong to this order." },
        { status: 400 }
      );
    }

    const frequency = isValidBillingFrequency(localOrders[0].billing_frequency)
      ? localOrders[0].billing_frequency
      : "MONTHLY";
    const expectedPlan = SUBSCRIPTION_PLANS[frequency];

    if (
      Number(rzpOrder.amount) !== expectedPlan.amountPaise ||
      Number(rawPayment.amount) !== expectedPlan.amountPaise ||
      String(rawPayment.currency || "").toUpperCase() !== expectedPlan.currency
    ) {
      return NextResponse.json(
        { error: "Payment amount or currency mismatch." },
        { status: 400 }
      );
    }

    let rzpPayment = rawPayment;
    let paymentStatus = String(rzpPayment.status || "").toLowerCase();

    if (paymentStatus === "authorized") {
      rzpPayment = await captureRazorpayPayment(
        razorpay_payment_id,
        expectedPlan.amountPaise,
        expectedPlan.currency
      );
      paymentStatus = String(rzpPayment.status || "").toLowerCase();
    }

    if (paymentStatus !== "captured") {
      return NextResponse.json(
        { error: `Payment is in status '${paymentStatus}' and not yet captured.` },
        { status: 400 }
      );
    }

    // 4. Atomically activate/extend account access and record payment idempotently
    const result = await activateDirectOrderPaymentIdempotent({
      accountId: session.account.id,
      razorpayOrderId: razorpay_order_id,
      frequency,
      rzpPayment,
    });

    revalidatePath("/app", "layout");
    revalidatePath("/app/settings");
    revalidatePath("/admin/accounts");
    revalidatePath(`/admin/accounts/${session.account.id}`);

    return NextResponse.json({
      success: true,
      subscriptionStatus: result.subscriptionStatus,
      subscriptionPlan: result.subscriptionPlan,
      razorpaySubscriptionStatus: "paid",
      subscriptionEndsAt: result.subscriptionEndsAt
        ? result.subscriptionEndsAt.toISOString()
        : null,
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
    });
  } catch (err: any) {
    console.error("[ORDER_VERIFY_ERROR]", err);
    if (err instanceof RazorpayApiError) {
      return NextResponse.json(
        { error: err.message, code: err.razorpayCode || "RAZORPAY_ERROR" },
        { status: err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to verify payment." },
      { status: 500 }
    );
  }
}
