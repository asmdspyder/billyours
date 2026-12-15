import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { sql } from "@/db";
import {
  deriveWebhookEventKey,
  RazorpayOrderEntity,
  RazorpayPaymentEntity,
  RazorpaySubscriptionEntity,
  SUBSCRIPTION_PLANS,
  TransitionSource,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay-core";
import { captureRazorpayPayment, getRazorpayWebhookSecret } from "@/lib/razorpay";
import {
  activateDirectOrderPaymentIdempotent,
  cancelSupersededSubscriptions,
  recordFailedOrderPayment,
  resolveAccountContextForRazorpayOrder,
  resolveAccountContextForRazorpaySub,
  syncSubscriptionFromRazorpay,
} from "@/lib/subscription-service";

export const dynamic = "force-dynamic";

const HANDLED_SUBSCRIPTION_EVENTS = new Set<string>([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.paused",
  "subscription.resumed",
]);

const HANDLED_ORDER_EVENTS = new Set<string>([
  "order.paid",
  "payment.captured",
  "payment.authorized",
  "payment.failed",
]);

export async function POST(request: NextRequest) {
  let eventIdRow: string | null = null;

  try {
    // 1. Read raw body BEFORE parsing JSON for exact HMAC verification
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";
    const headerEventId = request.headers.get("x-razorpay-event-id");

    const webhookSecret = getRazorpayWebhookSecret();
    const isValidSig = verifyRazorpayWebhookSignature({
      rawBody,
      signature,
      webhookSecret,
    });

    if (!isValidSig) {
      console.warn("[RAZORPAY_WEBHOOK_INVALID_SIGNATURE]", {
        hasSignature: Boolean(signature),
        signatureLength: signature.length,
        eventId: headerEventId,
        userAgent: request.headers.get("user-agent"),
        rawBodyLength: rawBody.length,
        headerKeys: Array.from(request.headers.keys()).filter(
          (k) => k.startsWith("x-razorpay") || k === "content-type" || k === "user-agent"
        ),
      });
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Malformed JSON payload." }, { status: 400 });
    }

    const eventType = String(payload?.event || "");
    const rzpSub: RazorpaySubscriptionEntity | undefined = payload?.payload?.subscription?.entity;
    const rzpOrder: RazorpayOrderEntity | undefined = payload?.payload?.order?.entity;
    const rzpPayment: RazorpayPaymentEntity | undefined = payload?.payload?.payment?.entity;
    const orderId = rzpOrder?.id || rzpPayment?.order_id || null;

    const eventKey = deriveWebhookEventKey({
      headerEventId,
      eventType,
      subscriptionId: rzpSub?.id || orderId || null,
      paymentId: rzpPayment?.id || null,
      createdAt: payload?.created_at || null,
      rawBody,
    });

    // 2. Idempotency gate via unique event_key
    const newRowId = "whk_" + crypto.randomBytes(8).toString("hex");
    const inserted = await sql`
      INSERT INTO razorpay_webhook_events (
        id,
        event_key,
        event_type,
        razorpay_subscription_id,
        razorpay_order_id,
        razorpay_payment_id,
        processing_status,
        payload,
        received_at
      )
      VALUES (
        ${newRowId},
        ${eventKey},
        ${eventType},
        ${rzpSub?.id || null},
        ${orderId},
        ${rzpPayment?.id || null},
        'PROCESSING',
        ${rawBody},
        NOW()
      )
      ON CONFLICT (event_key) DO NOTHING
      RETURNING id;
    `;

    if (inserted.length === 0) {
      const existing = await sql`
        SELECT id, processing_status
        FROM razorpay_webhook_events
        WHERE event_key = ${eventKey}
        LIMIT 1;
      `;
      const existingStatus = existing[0]?.processing_status;
      if (existingStatus === "PROCESSED" || existingStatus === "IGNORED") {
        console.info("[RAZORPAY_WEBHOOK_DUPLICATE]", { eventType, eventKey, existingStatus });
        return NextResponse.json({ received: true, duplicate: true });
      }
      eventIdRow = (existing[0]?.id as string) || null;
      if (eventIdRow) {
        await sql`
          UPDATE razorpay_webhook_events
          SET processing_status = 'PROCESSING', error_message = NULL
          WHERE id = ${eventIdRow};
        `;
      }
    } else {
      eventIdRow = inserted[0].id as string;
    }

    // 3. Handle Direct Pay Order / Payment Events
    if (HANDLED_ORDER_EVENTS.has(eventType) && orderId && rzpPayment) {
      const orderCtx = await resolveAccountContextForRazorpayOrder({
        razorpayOrderId: orderId,
        notes: (rzpOrder?.notes || (rzpPayment as any)?.notes || null) as Record<string, string> | null,
        amountPaise: Number(rzpPayment.amount || rzpOrder?.amount || 0),
      });

      if (!orderCtx) {
        if (eventIdRow) {
          await sql`
            UPDATE razorpay_webhook_events
            SET processing_status = 'IGNORED',
                error_message = 'No matching business account found for order',
                processed_at = NOW()
            WHERE id = ${eventIdRow};
          `;
        }
        return NextResponse.json({ received: true, ignored: true });
      }

      if (eventType === "payment.failed") {
        await recordFailedOrderPayment({
          accountId: orderCtx.accountId,
          razorpayOrderId: orderId,
          frequency: orderCtx.frequency,
          rzpPayment,
        });
      } else {
        let finalPayment = rzpPayment;
        const expectedPlan = SUBSCRIPTION_PLANS[orderCtx.frequency];
        if (String(finalPayment.status || "").toLowerCase() === "authorized") {
          try {
            finalPayment = await captureRazorpayPayment(
              finalPayment.id,
              expectedPlan.amountPaise,
              expectedPlan.currency
            );
          } catch (capErr) {
            console.warn("[RAZORPAY_WEBHOOK_CAPTURE_WARN]", (capErr as Error)?.message || capErr);
          }
        }

        if (
          String(finalPayment.status || "").toLowerCase() === "captured" &&
          Number(finalPayment.amount) === expectedPlan.amountPaise &&
          String(finalPayment.currency || "").toUpperCase() === expectedPlan.currency
        ) {
          await activateDirectOrderPaymentIdempotent({
            accountId: orderCtx.accountId,
            razorpayOrderId: orderId,
            frequency: orderCtx.frequency,
            rzpPayment: finalPayment,
          });
        }
      }

      if (eventIdRow) {
        await sql`
          UPDATE razorpay_webhook_events
          SET
            account_id = ${orderCtx.accountId},
            processing_status = 'PROCESSED',
            processed_at = NOW()
          WHERE id = ${eventIdRow};
        `;
      }

      revalidatePath("/app", "layout");
      revalidatePath("/app/settings");
      revalidatePath("/admin/accounts");
      revalidatePath(`/admin/accounts/${orderCtx.accountId}`);

      console.info("[RAZORPAY_WEBHOOK_PROCESSED]", {
        eventType,
        eventKey,
        accountId: orderCtx.accountId,
        orderId,
        paymentId: rzpPayment.id,
      });

      return NextResponse.json({ received: true, event: eventType, accountId: orderCtx.accountId });
    }

    // 4. Handle legacy subscription events if any remain
    if (HANDLED_SUBSCRIPTION_EVENTS.has(eventType) && rzpSub?.id) {
      const ctx = await resolveAccountContextForRazorpaySub(rzpSub);
      if (!ctx) {
        if (eventIdRow) {
          await sql`
            UPDATE razorpay_webhook_events
            SET processing_status = 'IGNORED',
                error_message = 'No matching business account found for subscription',
                processed_at = NOW()
            WHERE id = ${eventIdRow};
          `;
        }
        return NextResponse.json({ received: true, ignored: true });
      }

      await syncSubscriptionFromRazorpay({
        accountId: ctx.accountId,
        rzpSub,
        frequency: ctx.frequency,
        source: eventType as TransitionSource,
        rzpPayment: rzpPayment || null,
      });

      if (eventType === "subscription.activated" || eventType === "subscription.charged") {
        await cancelSupersededSubscriptions(ctx.accountId, rzpSub.id);
      }

      if (eventIdRow) {
        await sql`
          UPDATE razorpay_webhook_events
          SET
            account_id = ${ctx.accountId},
            processing_status = 'PROCESSED',
            processed_at = NOW()
          WHERE id = ${eventIdRow};
        `;
      }

      revalidatePath("/app", "layout");
      revalidatePath("/app/settings");
      revalidatePath("/admin/accounts");
      revalidatePath(`/admin/accounts/${ctx.accountId}`);

      console.info("[RAZORPAY_WEBHOOK_PROCESSED]", {
        eventType,
        eventKey,
        accountId: ctx.accountId,
        subscriptionId: rzpSub.id,
        paymentId: rzpPayment?.id || null,
      });

      return NextResponse.json({ received: true, event: eventType, accountId: ctx.accountId });
    }

    // 5. Ignore unrelated events cleanly
    if (eventIdRow) {
      await sql`
        UPDATE razorpay_webhook_events
        SET processing_status = 'IGNORED', processed_at = NOW()
        WHERE id = ${eventIdRow};
      `;
    }
    return NextResponse.json({ received: true, ignored: true });
  } catch (err: any) {
    console.error("[RAZORPAY_WEBHOOK_ERROR]", err);
    if (eventIdRow) {
      await sql`
        UPDATE razorpay_webhook_events
        SET
          processing_status = 'FAILED',
          error_message = ${String(err?.message || err).slice(0, 500)},
          processed_at = NOW()
        WHERE id = ${eventIdRow};
      `.catch(() => {});
    }
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
