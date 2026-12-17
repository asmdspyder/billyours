import crypto from "crypto";
import { sql } from "@/db";
import {
  AppSubscriptionStatus,
  BillingFrequency,
  computeAccountSubscriptionTransition,
  computeDirectOrderActivation,
  isValidBillingFrequency,
  RazorpayOrderEntity,
  RazorpayPaymentEntity,
  RazorpaySubscriptionEntity,
  SUBSCRIPTION_PLANS,
  TransitionSource,
  unixSecondsToDate,
} from "./razorpay-core";
import {
  cancelRazorpaySubscription,
  fetchRazorpayOrderPayments,
  fetchRazorpaySubscription,
} from "./razorpay";
import { sendEmailSafe } from "./mail";
import { buildSubscriptionReceiptEmail } from "./email-templates";

export async function recordInitiatedSubscription(params: {
  accountId: string;
  userId: string;
  frequency: BillingFrequency;
  rzpSub: RazorpaySubscriptionEntity;
  customerId?: string | null;
}): Promise<string> {
  const id = "sub_" + crypto.randomBytes(8).toString("hex");
  const def = SUBSCRIPTION_PLANS[params.frequency];

  await sql`
    INSERT INTO account_subscriptions (
      id,
      account_id,
      initiated_by_user_id,
      razorpay_subscription_id,
      razorpay_plan_id,
      razorpay_customer_id,
      billing_frequency,
      amount_paise,
      currency,
      status,
      total_count,
      short_url,
      metadata,
      created_at,
      updated_at
    )
    VALUES (
      ${id},
      ${params.accountId},
      ${params.userId},
      ${params.rzpSub.id},
      ${params.rzpSub.plan_id},
      ${params.customerId || params.rzpSub.customer_id || null},
      ${params.frequency},
      ${def.amountPaise},
      ${def.currency},
      ${params.rzpSub.status || "created"},
      ${params.rzpSub.total_count ?? def.totalCount},
      ${params.rzpSub.short_url || null},
      ${JSON.stringify({ account_id: params.accountId, billing_frequency: params.frequency })},
      NOW(),
      NOW()
    )
    ON CONFLICT (razorpay_subscription_id) DO NOTHING;
  `;

  return id;
}

export async function resolveBillingFrequencyForPlanId(
  razorpayPlanId: string,
  fallbackFrequency?: unknown
): Promise<BillingFrequency | null> {
  if (isValidBillingFrequency(fallbackFrequency)) {
    return fallbackFrequency;
  }

  if (process.env.RAZORPAY_PLAN_ID_MONTHLY?.trim() === razorpayPlanId) {
    return "MONTHLY";
  }
  if (process.env.RAZORPAY_PLAN_ID_YEARLY?.trim() === razorpayPlanId) {
    return "YEARLY";
  }

  const rows = await sql`
    SELECT billing_frequency
    FROM razorpay_plans
    WHERE razorpay_plan_id = ${razorpayPlanId}
    LIMIT 1;
  `;
  const freq = rows[0]?.billing_frequency;
  return isValidBillingFrequency(freq) ? freq : null;
}

export async function resolveAccountContextForRazorpaySub(
  rzpSub: RazorpaySubscriptionEntity
): Promise<{
  accountId: string;
  localSubId: string | null;
  frequency: BillingFrequency;
} | null> {
  const existing = await sql`
    SELECT id, account_id, billing_frequency
    FROM account_subscriptions
    WHERE razorpay_subscription_id = ${rzpSub.id}
    LIMIT 1;
  `;

  if (existing.length > 0) {
    const freq =
      (isValidBillingFrequency(existing[0].billing_frequency)
        ? existing[0].billing_frequency
        : await resolveBillingFrequencyForPlanId(
            rzpSub.plan_id,
            rzpSub.notes?.billing_frequency
          )) || "MONTHLY";
    return {
      accountId: existing[0].account_id as string,
      localSubId: existing[0].id as string,
      frequency: freq,
    };
  }

  // Fallback: verify notes.account_id exists in business_accounts
  const notesAccountId = rzpSub.notes?.account_id?.trim();
  if (!notesAccountId) {
    return null;
  }

  const accRows = await sql`
    SELECT id FROM business_accounts WHERE id = ${notesAccountId} LIMIT 1;
  `;
  if (accRows.length === 0) {
    return null;
  }

  const freq =
    (await resolveBillingFrequencyForPlanId(rzpSub.plan_id, rzpSub.notes?.billing_frequency)) ||
    "MONTHLY";

  return {
    accountId: notesAccountId,
    localSubId: null,
    frequency: freq,
  };
}

export async function recordSubscriptionPaymentIdempotent(params: {
  accountId: string;
  localSubId: string | null;
  razorpaySubscriptionId: string | null;
  razorpayOrderId?: string | null;
  frequency: BillingFrequency;
  rzpPayment: RazorpayPaymentEntity;
  periodStart?: Date | null;
  periodEnd?: Date | null;
}): Promise<void> {
  const { rzpPayment } = params;
  const paymentRowId = "pay_" + crypto.randomBytes(8).toString("hex");
  const paidAt = unixSecondsToDate(rzpPayment.created_at) || new Date();

  await sql`
    INSERT INTO subscription_payments (
      id,
      account_id,
      subscription_id,
      razorpay_subscription_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_invoice_id,
      billing_frequency,
      amount_paise,
      currency,
      status,
      method,
      period_start,
      period_end,
      paid_at,
      raw_payload,
      created_at
    )
    VALUES (
      ${paymentRowId},
      ${params.accountId},
      ${params.localSubId},
      ${params.razorpaySubscriptionId},
      ${params.razorpayOrderId || rzpPayment.order_id || null},
      ${rzpPayment.id},
      ${rzpPayment.invoice_id || null},
      ${params.frequency},
      ${Number(rzpPayment.amount) || SUBSCRIPTION_PLANS[params.frequency].amountPaise},
      ${String(rzpPayment.currency || "INR").toUpperCase()},
      ${rzpPayment.status || "captured"},
      ${rzpPayment.method || null},
      ${params.periodStart ? params.periodStart.toISOString() : null},
      ${params.periodEnd ? params.periodEnd.toISOString() : null},
      ${paidAt.toISOString()},
      ${JSON.stringify({
        id: rzpPayment.id,
        order_id: params.razorpayOrderId || rzpPayment.order_id || null,
        status: rzpPayment.status,
        amount: rzpPayment.amount,
        method: rzpPayment.method,
        invoice_id: rzpPayment.invoice_id,
        error_code: rzpPayment.error_code || null,
        error_description: rzpPayment.error_description || null,
      })},
      NOW()
    )
    ON CONFLICT (razorpay_payment_id)
    DO UPDATE SET
      status = CASE
        WHEN subscription_payments.status = 'captured' THEN 'captured'
        ELSE EXCLUDED.status
      END,
      subscription_id = COALESCE(subscription_payments.subscription_id, EXCLUDED.subscription_id),
      razorpay_order_id = COALESCE(subscription_payments.razorpay_order_id, EXCLUDED.razorpay_order_id),
      razorpay_invoice_id = COALESCE(subscription_payments.razorpay_invoice_id, EXCLUDED.razorpay_invoice_id),
      method = COALESCE(subscription_payments.method, EXCLUDED.method),
      period_start = COALESCE(subscription_payments.period_start, EXCLUDED.period_start),
      period_end = COALESCE(subscription_payments.period_end, EXCLUDED.period_end);
  `;
}

export async function syncSubscriptionFromRazorpay(params: {
  accountId: string;
  rzpSub: RazorpaySubscriptionEntity;
  frequency: BillingFrequency;
  source: TransitionSource;
  rzpPayment?: RazorpayPaymentEntity | null;
  cancellationReason?: string | null;
}): Promise<{
  localSubId: string;
  transition: ReturnType<typeof computeAccountSubscriptionTransition>;
}> {
  const { accountId, rzpSub, frequency, source, rzpPayment, cancellationReason } = params;
  const def = SUBSCRIPTION_PLANS[frequency];

  const accountRows = await sql`
    SELECT
      id,
      subscription_status,
      subscription_plan,
      trial_ends_at,
      subscription_starts_at,
      subscription_ends_at,
      razorpay_subscription_id,
      cancel_at_period_end,
      last_payment_id
    FROM business_accounts
    WHERE id = ${accountId}
    LIMIT 1;
  `;

  if (accountRows.length === 0) {
    throw new Error(`Business account ${accountId} not found.`);
  }

  const acc = accountRows[0];
  const transition = computeAccountSubscriptionTransition({
    currentAccount: {
      subscriptionStatus: acc.subscription_status as AppSubscriptionStatus,
      subscriptionPlan: isValidBillingFrequency(acc.subscription_plan)
        ? acc.subscription_plan
        : null,
      trialEndsAt: new Date(acc.trial_ends_at),
      subscriptionStartsAt: acc.subscription_starts_at ? new Date(acc.subscription_starts_at) : null,
      subscriptionEndsAt: acc.subscription_ends_at ? new Date(acc.subscription_ends_at) : null,
      razorpaySubscriptionId: acc.razorpay_subscription_id || null,
      cancelAtPeriodEnd: Boolean(acc.cancel_at_period_end),
      lastPaymentId: acc.last_payment_id || null,
    },
    rzpSub,
    frequency,
    source,
    rzpPayment,
    cancellationReason,
  });

  const currentStart = unixSecondsToDate(rzpSub.current_start);
  const currentEnd = unixSecondsToDate(rzpSub.current_end);
  const chargeAt = unixSecondsToDate(rzpSub.charge_at);
  const endedAt = unixSecondsToDate(rzpSub.ended_at);
  const subRowId = "sub_" + crypto.randomBytes(8).toString("hex");

  const upsertedSubs = await sql`
    INSERT INTO account_subscriptions (
      id,
      account_id,
      razorpay_subscription_id,
      razorpay_plan_id,
      razorpay_customer_id,
      billing_frequency,
      amount_paise,
      currency,
      status,
      current_start,
      current_end,
      charge_at,
      last_payment_id,
      paid_count,
      total_count,
      short_url,
      cancel_at_period_end,
      cancelled_at,
      cancellation_reason,
      ended_at,
      created_at,
      updated_at
    )
    VALUES (
      ${subRowId},
      ${accountId},
      ${rzpSub.id},
      ${rzpSub.plan_id},
      ${rzpSub.customer_id || null},
      ${frequency},
      ${def.amountPaise},
      ${def.currency},
      ${transition.razorpaySubscriptionStatus},
      ${currentStart ? currentStart.toISOString() : null},
      ${currentEnd ? currentEnd.toISOString() : null},
      ${chargeAt ? chargeAt.toISOString() : null},
      ${transition.lastPaymentId},
      ${Number(rzpSub.paid_count || 0)},
      ${rzpSub.total_count ?? def.totalCount},
      ${rzpSub.short_url || null},
      ${transition.cancelAtPeriodEnd},
      ${transition.cancelledAt ? transition.cancelledAt.toISOString() : null},
      ${transition.cancellationReason},
      ${endedAt ? endedAt.toISOString() : null},
      NOW(),
      NOW()
    )
    ON CONFLICT (razorpay_subscription_id)
    DO UPDATE SET
      razorpay_customer_id = COALESCE(EXCLUDED.razorpay_customer_id, account_subscriptions.razorpay_customer_id),
      status = EXCLUDED.status,
      current_start = COALESCE(EXCLUDED.current_start, account_subscriptions.current_start),
      current_end = COALESCE(EXCLUDED.current_end, account_subscriptions.current_end),
      charge_at = EXCLUDED.charge_at,
      last_payment_id = COALESCE(EXCLUDED.last_payment_id, account_subscriptions.last_payment_id),
      paid_count = GREATEST(account_subscriptions.paid_count, EXCLUDED.paid_count),
      cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      cancelled_at = COALESCE(EXCLUDED.cancelled_at, account_subscriptions.cancelled_at),
      cancellation_reason = COALESCE(EXCLUDED.cancellation_reason, account_subscriptions.cancellation_reason),
      ended_at = COALESCE(EXCLUDED.ended_at, account_subscriptions.ended_at),
      updated_at = NOW()
    RETURNING id;
  `;

  const localSubId = upsertedSubs[0].id as string;

  if (rzpPayment) {
    await recordSubscriptionPaymentIdempotent({
      accountId,
      localSubId,
      razorpaySubscriptionId: rzpSub.id,
      frequency,
      rzpPayment,
      periodStart: currentStart || transition.subscriptionStartsAt,
      periodEnd: currentEnd || transition.subscriptionEndsAt,
    });
  }

  if (transition.shouldUpdateAccount) {
    await sql`
      UPDATE business_accounts
      SET
        subscription_status = ${transition.subscriptionStatus},
        subscription_plan = ${transition.subscriptionPlan},
        billing_frequency = ${transition.billingFrequency},
        razorpay_subscription_id = ${transition.razorpaySubscriptionId},
        razorpay_plan_id = ${transition.razorpayPlanId},
        razorpay_subscription_status = ${transition.razorpaySubscriptionStatus},
        subscription_starts_at = ${transition.subscriptionStartsAt ? transition.subscriptionStartsAt.toISOString() : null},
        subscription_ends_at = ${transition.subscriptionEndsAt ? transition.subscriptionEndsAt.toISOString() : null},
        cancel_at_period_end = ${transition.cancelAtPeriodEnd},
        cancelled_at = ${transition.cancelledAt ? transition.cancelledAt.toISOString() : null},
        cancellation_reason = ${transition.cancellationReason},
        last_payment_id = COALESCE(${transition.lastPaymentId}, last_payment_id),
        last_payment_at = COALESCE(${transition.lastPaymentAt ? transition.lastPaymentAt.toISOString() : null}, last_payment_at),
        updated_at = NOW()
      WHERE id = ${accountId};
    `;
  }

  return { localSubId, transition };
}

/**
 * When a new Razorpay subscription is confirmed active for an account, cancel any
 * older active Razorpay subscriptions on the same account so the customer is never double-billed.
 */
export async function cancelSupersededSubscriptions(
  accountId: string,
  activeRazorpaySubId: string
): Promise<void> {
  const olderSubs = await sql`
    SELECT id, razorpay_subscription_id, status
    FROM account_subscriptions
    WHERE account_id = ${accountId}
      AND razorpay_subscription_id <> ${activeRazorpaySubId}
      AND status IN ('active', 'authenticated', 'pending', 'paused');
  `;

  for (const oldSub of olderSubs) {
    try {
      await cancelRazorpaySubscription(oldSub.razorpay_subscription_id as string, false);
    } catch (err) {
      console.warn(
        `[SUBSCRIPTION_SUPERSEDE_WARN] Failed to cancel old Razorpay subscription ${oldSub.razorpay_subscription_id}:`,
        (err as Error)?.message || err
      );
    }

    await sql`
      UPDATE account_subscriptions
      SET
        status = 'cancelled',
        cancel_at_period_end = false,
        cancelled_at = COALESCE(cancelled_at, NOW()),
        cancellation_reason = 'Superseded by plan switch',
        ended_at = COALESCE(ended_at, NOW()),
        updated_at = NOW()
      WHERE id = ${oldSub.id};
    `;
  }
}

/**
 * Syncs the latest Razorpay subscription for an account when the user refreshes status
 * or returns after Checkout.
 */
export async function syncLatestAccountSubscription(accountId: string): Promise<void> {
  const rows = await sql`
    SELECT
      ba.razorpay_subscription_id as current_rzp_sub_id,
      (
        SELECT razorpay_subscription_id
        FROM account_subscriptions
        WHERE account_id = ${accountId}
        ORDER BY created_at DESC
        LIMIT 1
      ) as latest_rzp_sub_id
    FROM business_accounts ba
    WHERE ba.id = ${accountId}
    LIMIT 1;
  `;

  if (rows.length === 0) return;

  const targetSubId = (rows[0].current_rzp_sub_id || rows[0].latest_rzp_sub_id) as string | null;
  if (!targetSubId) return;

  const rzpSub = await fetchRazorpaySubscription(targetSubId);
  const ctx = await resolveAccountContextForRazorpaySub(rzpSub);
  if (!ctx || ctx.accountId !== accountId) return;

  await syncSubscriptionFromRazorpay({
    accountId,
    rzpSub,
    frequency: ctx.frequency,
    source: "sync",
  });

  if (rzpSub.status === "active") {
    await cancelSupersededSubscriptions(accountId, rzpSub.id);
  }
}

export async function getAccountSubscriptionOverview(accountId: string) {
  const [accountRows, subscriptions, payments] = await Promise.all([
    sql`
      SELECT
        id,
        business_name,
        owner_name,
        business_email,
        business_phone,
        status,
        subscription_status,
        subscription_plan,
        billing_frequency,
        razorpay_customer_id,
        razorpay_subscription_id,
        razorpay_order_id,
        razorpay_plan_id,
        razorpay_subscription_status,
        last_payment_id,
        last_payment_at,
        cancel_at_period_end,
        cancelled_at,
        cancellation_reason,
        trial_starts_at,
        trial_ends_at,
        subscription_starts_at,
        subscription_ends_at
      FROM business_accounts
      WHERE id = ${accountId}
      LIMIT 1;
    `,
    sql`
      SELECT
        id,
        razorpay_subscription_id,
        razorpay_plan_id,
        billing_frequency,
        amount_paise,
        currency,
        status,
        current_start,
        current_end,
        charge_at,
        last_payment_id,
        paid_count,
        cancel_at_period_end,
        cancelled_at,
        cancellation_reason,
        ended_at,
        created_at
      FROM account_subscriptions
      WHERE account_id = ${accountId}
      ORDER BY created_at DESC
      LIMIT 10;
    `,
    sql`
      SELECT
        id,
        razorpay_subscription_id,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_invoice_id,
        billing_frequency,
        amount_paise,
        currency,
        status,
        method,
        period_start,
        period_end,
        paid_at,
        created_at
      FROM subscription_payments
      WHERE account_id = ${accountId}
      ORDER BY COALESCE(paid_at, created_at) DESC
      LIMIT 15;
    `,
  ]);

  if (accountRows.length === 0) return null;

  return {
    account: accountRows[0],
    subscriptions,
    payments,
  };
}

/**
 * Records a pending one-time Razorpay Order before Checkout opens.
 * Does NOT grant paid access.
 */
export async function recordInitiatedOrder(params: {
  accountId: string;
  userId: string;
  frequency: BillingFrequency;
  rzpOrder: RazorpayOrderEntity;
}): Promise<string> {
  const id = "ord_" + crypto.randomBytes(8).toString("hex");
  const def = SUBSCRIPTION_PLANS[params.frequency];

  await sql`
    INSERT INTO subscription_orders (
      id,
      account_id,
      initiated_by_user_id,
      razorpay_order_id,
      billing_frequency,
      duration_days,
      amount_paise,
      currency,
      status,
      created_at,
      updated_at
    )
    VALUES (
      ${id},
      ${params.accountId},
      ${params.userId},
      ${params.rzpOrder.id},
      ${params.frequency},
      ${def.fallbackDays},
      ${def.amountPaise},
      ${def.currency},
      'created',
      NOW(),
      NOW()
    )
    ON CONFLICT (razorpay_order_id) DO NOTHING;
  `;

  return id;
}

export async function resolveAccountContextForRazorpayOrder(params: {
  razorpayOrderId: string;
  notes?: Record<string, string> | null;
  amountPaise?: number;
}): Promise<{
  accountId: string;
  frequency: BillingFrequency;
} | null> {
  const existing = await sql`
    SELECT account_id, billing_frequency
    FROM subscription_orders
    WHERE razorpay_order_id = ${params.razorpayOrderId}
    LIMIT 1;
  `;

  if (existing.length > 0 && isValidBillingFrequency(existing[0].billing_frequency)) {
    return {
      accountId: existing[0].account_id as string,
      frequency: existing[0].billing_frequency,
    };
  }

  const notesAccountId = params.notes?.account_id?.trim();
  if (!notesAccountId) return null;

  const accRows = await sql`
    SELECT id FROM business_accounts WHERE id = ${notesAccountId} LIMIT 1;
  `;
  if (accRows.length === 0) return null;

  const notesFreq = params.notes?.billing_frequency;
  let frequency: BillingFrequency = "MONTHLY";
  if (isValidBillingFrequency(notesFreq)) {
    frequency = notesFreq;
  } else if (params.amountPaise === SUBSCRIPTION_PLANS.YEARLY.amountPaise) {
    frequency = "YEARLY";
  }

  return { accountId: notesAccountId, frequency };
}

/**
 * Atomically activates/extends paid access for a verified direct-pay Razorpay Order.
 * Uses `WHERE status <> 'paid'` so concurrent /verify and webhook calls never double-extend expiry.
 */
export async function activateDirectOrderPaymentIdempotent(params: {
  accountId: string;
  razorpayOrderId: string;
  frequency: BillingFrequency;
  rzpPayment: RazorpayPaymentEntity;
}): Promise<{
  alreadyProcessed: boolean;
  subscriptionStatus: AppSubscriptionStatus;
  subscriptionPlan: BillingFrequency;
  subscriptionEndsAt: Date | null;
}> {
  const { accountId, razorpayOrderId, frequency, rzpPayment } = params;
  const def = SUBSCRIPTION_PLANS[frequency];
  const paidAt = unixSecondsToDate(rzpPayment.created_at) || new Date();

  // Ensure order row exists (in case webhook arrived for an order noted directly)
  const fallbackOrderId = "ord_" + crypto.randomBytes(8).toString("hex");
  await sql`
    INSERT INTO subscription_orders (
      id, account_id, razorpay_order_id, billing_frequency, duration_days, amount_paise, currency, status, created_at, updated_at
    )
    VALUES (
      ${fallbackOrderId}, ${accountId}, ${razorpayOrderId}, ${frequency}, ${def.fallbackDays}, ${def.amountPaise}, ${def.currency}, 'created', NOW(), NOW()
    )
    ON CONFLICT (razorpay_order_id) DO NOTHING;
  `;

  // Atomic claim: only ONE caller transitions this order from created/failed -> paid
  const claimed = await sql`
    UPDATE subscription_orders
    SET
      status = 'paid',
      razorpay_payment_id = ${rzpPayment.id},
      paid_at = ${paidAt.toISOString()},
      updated_at = NOW()
    WHERE razorpay_order_id = ${razorpayOrderId}
      AND account_id = ${accountId}
      AND status <> 'paid'
    RETURNING id, billing_frequency;
  `;

  if (claimed.length === 0) {
    // Already processed by a concurrent /verify or webhook — record payment idempotently and return current dates
    const currentAcc = await sql`
      SELECT subscription_status, subscription_plan, subscription_ends_at
      FROM business_accounts
      WHERE id = ${accountId}
      LIMIT 1;
    `;
    const orderRow = await sql`
      SELECT period_start, period_end
      FROM subscription_orders
      WHERE razorpay_order_id = ${razorpayOrderId}
      LIMIT 1;
    `;
    await recordSubscriptionPaymentIdempotent({
      accountId,
      localSubId: null,
      razorpaySubscriptionId: null,
      razorpayOrderId,
      frequency,
      rzpPayment,
      periodStart: orderRow[0]?.period_start ? new Date(orderRow[0].period_start) : null,
      periodEnd: orderRow[0]?.period_end ? new Date(orderRow[0].period_end) : null,
    });

    return {
      alreadyProcessed: true,
      subscriptionStatus: (currentAcc[0]?.subscription_status || "ACTIVE") as AppSubscriptionStatus,
      subscriptionPlan:
        (isValidBillingFrequency(currentAcc[0]?.subscription_plan)
          ? currentAcc[0].subscription_plan
          : frequency) as BillingFrequency,
      subscriptionEndsAt: currentAcc[0]?.subscription_ends_at
        ? new Date(currentAcc[0].subscription_ends_at)
        : null,
    };
  }

  const accRows = await sql`
    SELECT subscription_status, subscription_starts_at, subscription_ends_at
    FROM business_accounts
    WHERE id = ${accountId}
    LIMIT 1;
  `;
  if (accRows.length === 0) {
    throw new Error(`Business account ${accountId} not found.`);
  }

  const acc = accRows[0];
  const activation = computeDirectOrderActivation({
    currentStatus: acc.subscription_status as AppSubscriptionStatus,
    currentStartsAt: acc.subscription_starts_at ? new Date(acc.subscription_starts_at) : null,
    currentEndsAt: acc.subscription_ends_at ? new Date(acc.subscription_ends_at) : null,
    frequency,
  });

  await sql`
    UPDATE subscription_orders
    SET
      period_start = ${activation.periodStart.toISOString()},
      period_end = ${activation.periodEnd.toISOString()},
      updated_at = NOW()
    WHERE razorpay_order_id = ${razorpayOrderId};
  `;

  await recordSubscriptionPaymentIdempotent({
    accountId,
    localSubId: null,
    razorpaySubscriptionId: null,
    razorpayOrderId,
    frequency,
    rzpPayment,
    periodStart: activation.periodStart,
    periodEnd: activation.periodEnd,
  });

  await sql`
    UPDATE business_accounts
    SET
      subscription_status = 'ACTIVE',
      subscription_plan = ${frequency},
      billing_frequency = ${frequency},
      razorpay_order_id = ${razorpayOrderId},
      razorpay_subscription_id = NULL,
      razorpay_plan_id = NULL,
      razorpay_subscription_status = 'paid',
      subscription_starts_at = ${activation.subscriptionStartsAt.toISOString()},
      subscription_ends_at = ${activation.subscriptionEndsAt.toISOString()},
      cancel_at_period_end = false,
      cancelled_at = NULL,
      cancellation_reason = NULL,
      last_payment_id = ${rzpPayment.id},
      last_payment_at = ${paidAt.toISOString()},
      updated_at = NOW()
    WHERE id = ${accountId};
  `;

  // Send one-time payment confirmation email to account owner
  try {
    const ownerRows = await sql`
      SELECT
        ba.business_name,
        ba.owner_name,
        COALESCE(u.email, ba.business_email) AS recipient_email
      FROM business_accounts ba
      LEFT JOIN account_memberships m ON m.account_id = ba.id AND m.role = 'OWNER'
      LEFT JOIN users u ON u.id = m.user_id
      WHERE ba.id = ${accountId}
      ORDER BY m.created_at ASC
      LIMIT 1;
    `;
    const recipientEmail = ownerRows[0]?.recipient_email as string | null;
    if (recipientEmail) {
      const receiptMail = buildSubscriptionReceiptEmail({
        ownerName: String(ownerRows[0].owner_name || "Owner"),
        businessName: String(ownerRows[0].business_name || "Your Business"),
        planName: frequency === "YEARLY" ? "Yearly Plan (365 Days)" : "Monthly Plan (30 Days)",
        amountInr: `₹${(def.amountPaise / 100).toLocaleString("en-IN")}`,
        paymentMethod: rzpPayment.method || null,
        validUntilLabel: activation.subscriptionEndsAt.toLocaleDateString("en-IN", {
          dateStyle: "long",
          timeZone: "Asia/Kolkata",
        }),
      });
      await sendEmailSafe({
        to: recipientEmail,
        subject: receiptMail.subject,
        html: receiptMail.html,
        text: receiptMail.text,
      });
    }
  } catch (mailErr) {
    console.error("[SUBSCRIPTION_RECEIPT_EMAIL_ERROR]", mailErr);
  }

  return {
    alreadyProcessed: false,
    subscriptionStatus: "ACTIVE",
    subscriptionPlan: frequency,
    subscriptionEndsAt: activation.subscriptionEndsAt,
  };
}

export async function recordFailedOrderPayment(params: {
  accountId: string;
  razorpayOrderId: string | null;
  frequency: BillingFrequency;
  rzpPayment: RazorpayPaymentEntity;
}): Promise<void> {
  await recordSubscriptionPaymentIdempotent({
    accountId: params.accountId,
    localSubId: null,
    razorpaySubscriptionId: null,
    razorpayOrderId: params.razorpayOrderId,
    frequency: params.frequency,
    rzpPayment: params.rzpPayment,
  });

  if (params.razorpayOrderId) {
    await sql`
      UPDATE subscription_orders
      SET status = 'failed', updated_at = NOW()
      WHERE razorpay_order_id = ${params.razorpayOrderId}
        AND account_id = ${params.accountId}
        AND status = 'created';
    `;
  }
}

/**
 * Checks the latest pending direct-pay Razorpay Order for this account and activates
 * it if Razorpay already captured/authorized a payment.
 */
export async function syncLatestAccountOrder(accountId: string): Promise<void> {
  const pendingOrders = await sql`
    SELECT razorpay_order_id, billing_frequency
    FROM subscription_orders
    WHERE account_id = ${accountId}
      AND status IN ('created', 'failed')
    ORDER BY created_at DESC
    LIMIT 3;
  `;

  for (const row of pendingOrders) {
    const orderId = row.razorpay_order_id as string;
    const freq = isValidBillingFrequency(row.billing_frequency)
      ? row.billing_frequency
      : "MONTHLY";
    const paymentsRes = await fetchRazorpayOrderPayments(orderId);
    const paidPayment = (paymentsRes.items || []).find(
      (p) => p.status === "captured" || p.status === "authorized"
    );
    if (paidPayment) {
      await activateDirectOrderPaymentIdempotent({
        accountId,
        razorpayOrderId: orderId,
        frequency: freq,
        rzpPayment: paidPayment,
      });
      break;
    }
  }
}
