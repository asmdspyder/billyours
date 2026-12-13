import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAccountOwner } from "@/lib/auth";
import { SUBSCRIPTION_PLANS } from "@/lib/razorpay-core";
import {
  createRazorpaySubscription,
  ensureRazorpayCustomer,
  getRazorpayServerCredentials,
  RazorpayApiError,
  resolveOrCreateRazorpayPlanId,
} from "@/lib/razorpay";
import { recordInitiatedSubscription } from "@/lib/subscription-service";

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
        { error: "Invalid subscription plan selected. Choose MONTHLY or YEARLY." },
        { status: 400 }
      );
    }

    const frequency = parsed.data.plan;
    const planDef = SUBSCRIPTION_PLANS[frequency];
    const { publicKeyId } = getRazorpayServerCredentials();

    const razorpayPlanId = await resolveOrCreateRazorpayPlanId(frequency);
    const customerId = await ensureRazorpayCustomer({
      accountId: session.account.id,
      name: session.account.businessName || session.account.ownerName,
      email: session.account.businessEmail || session.user.email,
      phone: session.account.businessPhone,
      existingCustomerId: session.account.razorpayCustomerId,
    });

    const rzpSub = await createRazorpaySubscription({
      planId: razorpayPlanId,
      frequency,
      accountId: session.account.id,
      userId: session.user.id,
      businessName: session.account.businessName,
      customerId,
    });

    await recordInitiatedSubscription({
      accountId: session.account.id,
      userId: session.user.id,
      frequency,
      rzpSub,
      customerId,
    });

    return NextResponse.json({
      subscriptionId: rzpSub.id,
      keyId: publicKeyId,
      plan: frequency,
      amountPaise: planDef.amountPaise,
      currency: planDef.currency,
      businessName: session.account.businessName,
      description: planDef.description,
      prefill: {
        name: session.account.ownerName || session.user.name,
        email: session.account.businessEmail || session.user.email,
        contact: session.account.businessPhone || undefined,
      },
    });
  } catch (err: any) {
    console.error("[SUBSCRIPTION_CREATE_ERROR]", err);
    if (err instanceof RazorpayApiError) {
      return NextResponse.json(
        { error: err.message, code: err.razorpayCode || "RAZORPAY_ERROR" },
        { status: err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Unable to initiate Razorpay subscription. Please try again." },
      { status: 500 }
    );
  }
}
