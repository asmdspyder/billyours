import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import fs from "fs";
import { neon, neonConfig } from "@neondatabase/serverless";
import {
  SUBSCRIPTION_PLANS,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayOrderSignature,
  verifyRazorpayWebhookSignature,
  deriveWebhookEventKey,
  validatePlanEntityMatchesFrequency,
  computeAccountSubscriptionTransition,
  computeDirectOrderActivation,
} from "../src/lib/razorpay-core.ts";
import { normalizeAndValidateEmail } from "../src/lib/email-validation.ts";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2]?.trim();
    }
  }
}

test("Razorpay Checkout signature verification validates HMAC-SHA256 strictly", () => {
  const secret = "test_secret_key_123";
  const paymentId = "pay_TestPayment001";
  const subscriptionId = "sub_TestSub001";
  const validSig = crypto
    .createHmac("sha256", secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpayCheckoutSignature({
      paymentId,
      subscriptionId,
      signature: validSig,
      keySecret: secret,
    }),
    true
  );

  assert.equal(
    verifyRazorpayCheckoutSignature({
      paymentId: "pay_Tampered999",
      subscriptionId,
      signature: validSig,
      keySecret: secret,
    }),
    false
  );

  assert.equal(
    verifyRazorpayCheckoutSignature({
      paymentId,
      subscriptionId,
      signature: validSig,
      keySecret: "wrong_secret",
    }),
    false
  );

  assert.equal(
    verifyRazorpayCheckoutSignature({
      paymentId,
      subscriptionId,
      signature: "",
      keySecret: secret,
    }),
    false
  );
});

test("Razorpay Webhook signature verification uses raw body", () => {
  const webhookSecret = "whsec_test_999";
  const rawBody = JSON.stringify({
    event: "subscription.charged",
    payload: { subscription: { entity: { id: "sub_123" } } },
  });
  const sig = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

  assert.equal(
    verifyRazorpayWebhookSignature({ rawBody, signature: sig, webhookSecret }),
    true
  );
  // Modifying a single character in raw body invalidates signature
  assert.equal(
    verifyRazorpayWebhookSignature({
      rawBody: rawBody + " ",
      signature: sig,
      webhookSecret,
    }),
    false
  );
  assert.equal(
    verifyRazorpayWebhookSignature({
      rawBody,
      signature: sig,
      webhookSecret: "wrong_wh_secret",
    }),
    false
  );
});

test("Webhook idempotency key derivation prefers header and stays deterministic", () => {
  const rawBody = '{"event":"subscription.charged"}';
  assert.equal(
    deriveWebhookEventKey({
      headerEventId: "evt_header_123",
      eventType: "subscription.charged",
      subscriptionId: "sub_1",
      paymentId: "pay_1",
      createdAt: 1700000000,
      rawBody,
    }),
    "rzp_evt_header_123"
  );

  const k1 = deriveWebhookEventKey({
    headerEventId: null,
    eventType: "subscription.charged",
    subscriptionId: "sub_1",
    paymentId: "pay_1",
    createdAt: 1700000000,
    rawBody,
  });
  const k2 = deriveWebhookEventKey({
    headerEventId: null,
    eventType: "subscription.charged",
    subscriptionId: "sub_1",
    paymentId: "pay_1",
    createdAt: 1700000000,
    rawBody,
  });
  assert.equal(k1, k2);
});

test("Plan entity validation enforces exact ₹299 monthly and ₹2,999 yearly pricing", () => {
  assert.equal(SUBSCRIPTION_PLANS.MONTHLY.amountPaise, 29900);
  assert.equal(SUBSCRIPTION_PLANS.YEARLY.amountPaise, 299900);

  assert.equal(
    validatePlanEntityMatchesFrequency(
      {
        id: "plan_m",
        period: "monthly",
        interval: 1,
        item: { name: "Monthly", amount: 29900, currency: "INR" },
      },
      "MONTHLY"
    ),
    true
  );

  assert.equal(
    validatePlanEntityMatchesFrequency(
      {
        id: "plan_y",
        period: "yearly",
        interval: 1,
        item: { name: "Yearly", amount: 299900, currency: "INR" },
      },
      "YEARLY"
    ),
    true
  );

  // Reject wrong amount
  assert.equal(
    validatePlanEntityMatchesFrequency(
      {
        id: "plan_bad",
        period: "monthly",
        interval: 1,
        item: { name: "Monthly", amount: 100, currency: "INR" },
      },
      "MONTHLY"
    ),
    false
  );
});

test("Subscription lifecycle transitions enforce strict payment confirmation, extensions, halts, and cancellations", () => {
  const now = new Date("2026-12-13T10:00:00.000Z");
  const trialEnd = new Date("2026-12-20T10:00:00.000Z");
  const cycle1StartSec = Math.floor(now.getTime() / 1000);
  const cycle1EndSec = Math.floor(new Date("2027-01-13T10:00:00.000Z").getTime() / 1000);
  const cycle2EndSec = Math.floor(new Date("2027-02-13T10:00:00.000Z").getTime() / 1000);

  const trialSnapshot = {
    subscriptionStatus: "TRIAL",
    subscriptionPlan: null,
    trialEndsAt: trialEnd,
    subscriptionStartsAt: null,
    subscriptionEndsAt: null,
    razorpaySubscriptionId: null,
    cancelAtPeriodEnd: false,
    lastPaymentId: null,
  };

  // 1. Checkout opened ('created') must NOT grant paid access
  const createdTrans = computeAccountSubscriptionTransition({
    currentAccount: trialSnapshot,
    rzpSub: { id: "sub_abc", plan_id: "plan_m", status: "created" },
    frequency: "MONTHLY",
    source: "sync",
    now,
  });
  assert.equal(createdTrans.shouldUpdateAccount, false);
  assert.equal(createdTrans.subscriptionStatus, "TRIAL");

  // 2. Authenticated without payment must NOT grant paid access
  const authOnlyTrans = computeAccountSubscriptionTransition({
    currentAccount: trialSnapshot,
    rzpSub: { id: "sub_abc", plan_id: "plan_m", status: "authenticated", paid_count: 0 },
    frequency: "MONTHLY",
    source: "subscription.authenticated",
    now,
  });
  assert.equal(authOnlyTrans.shouldUpdateAccount, false);

  // 3. Charged / Verified activates paid access
  const chargedTrans = computeAccountSubscriptionTransition({
    currentAccount: trialSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "active",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.charged",
    rzpPayment: {
      id: "pay_001",
      amount: 29900,
      currency: "INR",
      status: "captured",
      created_at: cycle1StartSec,
    },
    now,
  });
  assert.equal(chargedTrans.shouldUpdateAccount, true);
  assert.equal(chargedTrans.subscriptionStatus, "ACTIVE");
  assert.equal(chargedTrans.subscriptionPlan, "MONTHLY");
  assert.equal(chargedTrans.lastPaymentId, "pay_001");
  assert.equal(chargedTrans.subscriptionEndsAt?.getTime(), cycle1EndSec * 1000);

  const activeSnapshot = {
    subscriptionStatus: "ACTIVE",
    subscriptionPlan: "MONTHLY",
    trialEndsAt: trialEnd,
    subscriptionStartsAt: new Date(cycle1StartSec * 1000),
    subscriptionEndsAt: new Date(cycle1EndSec * 1000),
    razorpaySubscriptionId: "sub_abc",
    cancelAtPeriodEnd: false,
    lastPaymentId: "pay_001",
  };

  // 4. Duplicate charged event for same cycle does NOT double-extend expiry
  const dupChargeTrans = computeAccountSubscriptionTransition({
    currentAccount: activeSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "active",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.charged",
    rzpPayment: {
      id: "pay_001",
      amount: 29900,
      currency: "INR",
      status: "captured",
      created_at: cycle1StartSec,
    },
    now,
  });
  assert.equal(dupChargeTrans.subscriptionEndsAt?.getTime(), cycle1EndSec * 1000);

  // 5. Renewal charge extends expiry to cycle2End
  const renewalTrans = computeAccountSubscriptionTransition({
    currentAccount: activeSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "active",
      current_start: cycle1EndSec,
      current_end: cycle2EndSec,
      paid_count: 2,
    },
    frequency: "MONTHLY",
    source: "subscription.charged",
    rzpPayment: {
      id: "pay_002",
      amount: 29900,
      currency: "INR",
      status: "captured",
      created_at: cycle1EndSec,
    },
    now: new Date(cycle1EndSec * 1000),
  });
  assert.equal(renewalTrans.subscriptionEndsAt?.getTime(), cycle2EndSec * 1000);
  assert.equal(renewalTrans.lastPaymentId, "pay_002");

  // 6. Cancel at period end retains access until paid-through date
  const cancelPeriodEndTrans = computeAccountSubscriptionTransition({
    currentAccount: activeSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "active",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      ended_at: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "cancel_period_end",
    now,
  });
  assert.equal(cancelPeriodEndTrans.subscriptionStatus, "ACTIVE");
  assert.equal(cancelPeriodEndTrans.cancelAtPeriodEnd, true);
  assert.equal(cancelPeriodEndTrans.subscriptionEndsAt?.getTime(), cycle1EndSec * 1000);

  // 7. Webhook subscription.cancelled after period end expires access
  const expiredCancelTrans = computeAccountSubscriptionTransition({
    currentAccount: { ...activeSnapshot, cancelAtPeriodEnd: true },
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "cancelled",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      ended_at: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.cancelled",
    now: new Date((cycle1EndSec + 60) * 1000),
  });
  assert.equal(expiredCancelTrans.subscriptionStatus, "EXPIRED");

  // 8. Halted subscription blocks access immediately
  const haltedTrans = computeAccountSubscriptionTransition({
    currentAccount: activeSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "halted",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.halted",
    now,
  });
  assert.equal(haltedTrans.subscriptionStatus, "EXPIRED");
  assert.equal(haltedTrans.razorpaySubscriptionStatus, "halted");

  // 9. Paused blocks access; Resumed restores access
  const pausedTrans = computeAccountSubscriptionTransition({
    currentAccount: activeSnapshot,
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "paused",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.paused",
    now,
  });
  assert.equal(pausedTrans.subscriptionStatus, "EXPIRED");

  const resumedTrans = computeAccountSubscriptionTransition({
    currentAccount: { ...activeSnapshot, subscriptionStatus: "EXPIRED" },
    rzpSub: {
      id: "sub_abc",
      plan_id: "plan_m",
      status: "active",
      current_start: cycle1StartSec,
      current_end: cycle1EndSec,
      paid_count: 1,
    },
    frequency: "MONTHLY",
    source: "subscription.resumed",
    now,
  });
  assert.equal(resumedTrans.subscriptionStatus, "ACTIVE");
});

test("Neon DB: Razorpay subscription tables enforce tenant linkage and webhook idempotency", async () => {
  const rawUrl = process.env.DATABASE_URL;
  assert.ok(rawUrl, "DATABASE_URL is configured");
  const url = rawUrl
    .replace(/&channel_binding=require/g, "")
    .replace(/\?channel_binding=require&?/g, "?");
  neonConfig.fetchEndpoint = (h) => `https://${h}/sql`;
  const sql = neon(url);

  const accountId = "acc_rzp_test_" + Date.now();
  const subRowId = "sub_rzp_test_" + Date.now();
  const rzpSubId = "sub_razorpay_" + Date.now();
  const rzpPayId = "pay_razorpay_" + Date.now();
  const payRowId = "pay_row_" + Date.now();
  const whRowId1 = "whk_1_" + Date.now();
  const whRowId2 = "whk_2_" + Date.now();
  const eventKey = "rzp_evt_unique_" + Date.now();
  const trialEnds = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    await sql`
      INSERT INTO business_accounts (
        id, business_name, owner_name, status, subscription_status, trial_starts_at, trial_ends_at, created_at, updated_at
      )
      VALUES (
        ${accountId}, 'Razorpay Test Store', 'Test Owner', 'ACTIVE', 'TRIAL', NOW(), ${trialEnds}, NOW(), NOW()
      );
    `;

    await sql`
      INSERT INTO account_subscriptions (
        id, account_id, razorpay_subscription_id, razorpay_plan_id, billing_frequency, amount_paise, currency, status
      )
      VALUES (
        ${subRowId}, ${accountId}, ${rzpSubId}, 'plan_test_monthly', 'MONTHLY', 29900, 'INR', 'active'
      );
    `;

    await sql`
      INSERT INTO subscription_payments (
        id, account_id, subscription_id, razorpay_subscription_id, razorpay_payment_id, billing_frequency, amount_paise, currency, status
      )
      VALUES (
        ${payRowId}, ${accountId}, ${subRowId}, ${rzpSubId}, ${rzpPayId}, 'MONTHLY', 29900, 'INR', 'captured'
      );
    `;

    // Verify duplicate webhook event_key is rejected by ON CONFLICT DO NOTHING
    const firstInsert = await sql`
      INSERT INTO razorpay_webhook_events (
        id, event_key, event_type, razorpay_subscription_id, razorpay_payment_id, account_id, processing_status, payload
      )
      VALUES (
        ${whRowId1}, ${eventKey}, 'subscription.charged', ${rzpSubId}, ${rzpPayId}, ${accountId}, 'PROCESSED', '{}'
      )
      ON CONFLICT (event_key) DO NOTHING
      RETURNING id;
    `;
    const dupInsert = await sql`
      INSERT INTO razorpay_webhook_events (
        id, event_key, event_type, razorpay_subscription_id, razorpay_payment_id, account_id, processing_status, payload
      )
      VALUES (
        ${whRowId2}, ${eventKey}, 'subscription.charged', ${rzpSubId}, ${rzpPayId}, ${accountId}, 'PROCESSED', '{}'
      )
      ON CONFLICT (event_key) DO NOTHING
      RETURNING id;
    `;

    assert.equal(firstInsert.length, 1);
    assert.equal(dupInsert.length, 0);
  } finally {
    await sql`DELETE FROM razorpay_webhook_events WHERE event_key = ${eventKey};`;
    await sql`DELETE FROM subscription_payments WHERE account_id = ${accountId};`;
    await sql`DELETE FROM account_subscriptions WHERE account_id = ${accountId};`;
    await sql`DELETE FROM business_accounts WHERE id = ${accountId};`;
  }
});

test("Email validation normalizes valid addresses and rejects malformed ones", () => {
  const valid1 = normalizeAndValidateEmail("  Owner@BillYours.in ");
  assert.equal(valid1.valid, true);
  assert.equal(valid1.email, "owner@billyours.in");

  assert.equal(normalizeAndValidateEmail("shop.owner+1@gmail.com").valid, true);
  assert.equal(normalizeAndValidateEmail("invalid-email").valid, false);
  assert.equal(normalizeAndValidateEmail("user@domain").valid, false);
  assert.equal(normalizeAndValidateEmail("user@domain.c").valid, false);
  assert.equal(normalizeAndValidateEmail("user..name@gmail.com").valid, false);
  assert.equal(normalizeAndValidateEmail("user name@gmail.com").valid, false);
  assert.equal(normalizeAndValidateEmail("user@.gmail.com").valid, false);
});

test("Direct Pay Order signature verification and period extension work strictly and idempotently", () => {
  const secret = "direct_pay_secret_123";
  const orderId = "order_TestOrder001";
  const paymentId = "pay_TestOrderPay001";
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpayOrderSignature({ orderId, paymentId, signature: sig, keySecret: secret }),
    true
  );
  assert.equal(
    verifyRazorpayOrderSignature({ orderId, paymentId: "pay_tampered", signature: sig, keySecret: secret }),
    false
  );

  const now = new Date("2026-12-15T10:00:00.000Z");
  // Trial / Expired starts from `now`
  const monthlyFresh = computeDirectOrderActivation({
    currentStatus: "TRIAL",
    currentStartsAt: null,
    currentEndsAt: null,
    frequency: "MONTHLY",
    now,
  });
  assert.equal(monthlyFresh.durationDays, 30);
  assert.equal(
    monthlyFresh.subscriptionEndsAt.getTime(),
    now.getTime() + 30 * 24 * 60 * 60 * 1000
  );

  // Early renewal during active window (e.g. 2 days before expiry) extends from currentEndsAt
  const existingEnd = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const earlyYearly = computeDirectOrderActivation({
    currentStatus: "ACTIVE",
    currentStartsAt: new Date("2026-11-15T10:00:00.000Z"),
    currentEndsAt: existingEnd,
    frequency: "YEARLY",
    now,
  });
  assert.equal(earlyYearly.durationDays, 365);
  assert.equal(
    earlyYearly.subscriptionEndsAt.getTime(),
    existingEnd.getTime() + 365 * 24 * 60 * 60 * 1000
  );
});

test("Neon DB: Direct pay subscription_orders enforces atomic status <> paid idempotency", async () => {
  const rawUrl = process.env.DATABASE_URL;
  assert.ok(rawUrl, "DATABASE_URL is configured");
  const url = rawUrl
    .replace(/&channel_binding=require/g, "")
    .replace(/\?channel_binding=require&?/g, "?");
  neonConfig.fetchEndpoint = (h) => `https://${h}/sql`;
  const sql = neon(url);

  const accountId = "acc_ord_test_" + Date.now();
  const orderRowId = "ord_row_" + Date.now();
  const rzpOrderId = "order_rzp_" + Date.now();
  const trialEnds = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    await sql`
      INSERT INTO business_accounts (
        id, business_name, owner_name, status, subscription_status, trial_starts_at, trial_ends_at, created_at, updated_at
      )
      VALUES (
        ${accountId}, 'Direct Order Test', 'Owner', 'ACTIVE', 'TRIAL', NOW(), ${trialEnds}, NOW(), NOW()
      );
    `;

    await sql`
      INSERT INTO subscription_orders (
        id, account_id, razorpay_order_id, billing_frequency, duration_days, amount_paise, currency, status
      )
      VALUES (
        ${orderRowId}, ${accountId}, ${rzpOrderId}, 'MONTHLY', 30, 29900, 'INR', 'created'
      );
    `;

    const claim1 = await sql`
      UPDATE subscription_orders
      SET status = 'paid', razorpay_payment_id = 'pay_claim_1', paid_at = NOW(), updated_at = NOW()
      WHERE razorpay_order_id = ${rzpOrderId} AND account_id = ${accountId} AND status <> 'paid'
      RETURNING id;
    `;
    const claim2 = await sql`
      UPDATE subscription_orders
      SET status = 'paid', razorpay_payment_id = 'pay_claim_1', paid_at = NOW(), updated_at = NOW()
      WHERE razorpay_order_id = ${rzpOrderId} AND account_id = ${accountId} AND status <> 'paid'
      RETURNING id;
    `;

    assert.equal(claim1.length, 1);
    assert.equal(claim2.length, 0);
  } finally {
    await sql`DELETE FROM subscription_orders WHERE account_id = ${accountId};`;
    await sql`DELETE FROM business_accounts WHERE id = ${accountId};`;
  }
});
