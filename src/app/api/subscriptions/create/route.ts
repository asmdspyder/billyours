import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAccountOwner } from "@/lib/auth";
import { SUBSCRIPTION_PLANS } from "@/lib/razorpay-core";
import {
  createRazorpayOrder,
  getRazorpayServerCredentials,
  RazorpayApiError,
} from "@/lib/razorpay";
import { recordInitiatedOrder } from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  plan: z.enum(["MONTHLY", "YEARLY"]),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAccountOwner();
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const raw = await request.json().catch(() => null);
    const parsed = createSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid plan selected. Choose MONTHLY or YEARLY." },
        { status: 400 }
      );
    }

    const frequency = parsed.data.plan;
    const planDef = SUBSCRIPTION_PLANS[frequency];
    const { publicKeyId } = getRazorpayServerCredentials();

    const rzpOrder = await createRazorpayOrder({
      frequency,
      accountId: session.account.id,
      userId: session.user.id,
      businessName: session.account.businessName,
    });

    await recordInitiatedOrder({
      accountId: session.account.id,
      userId: session.user.id,
      frequency,
      rzpOrder,
    });

    return NextResponse.json({
      orderId: rzpOrder.id,
      keyId: publicKeyId,
      plan: frequency,
      amountPaise: planDef.amountPaise,
      currency: planDef.currency,
      durationDays: planDef.fallbackDays,
      businessName: session.account.businessName,
      description:
        frequency === "MONTHLY"
          ? "BillYours Monthly Plan (₹299 · 30 days)"
          : "BillYours Yearly Plan (₹2,999 · 365 days)",
      prefill: {
        name: session.account.ownerName || session.user.name,
        email: session.account.businessEmail || session.user.email,
        contact: session.account.businessPhone || undefined,
      },
    });
  } catch (err: any) {
    console.error("[ORDER_CREATE_ERROR]", err);
    if (err instanceof RazorpayApiError) {
      return NextResponse.json(
        { error: err.message, code: err.razorpayCode || "RAZORPAY_ERROR" },
        { status: err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Unable to initiate Razorpay payment. Please try again." },
      { status: 500 }
    );
  }
}
