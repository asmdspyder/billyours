import crypto from "crypto";

export type BillingFrequency = "MONTHLY" | "YEARLY";
export type AppSubscriptionStatus = "TRIAL" | "ACTIVE" | "EXPIRED";

export interface PlanDefinition {
  frequency: BillingFrequency;
  name: string;
  description: string;
  amountPaise: number;
  currency: "INR";
  displayPrice: string;
  period: "monthly" | "yearly";
  interval: 1;
  totalCount: number;
  fallbackDays: number;
}

export const SUBSCRIPTION_PLANS: Record<BillingFrequency, PlanDefinition> = {
  MONTHLY: {
    frequency: "MONTHLY",
    name: "BillYours Monthly Plan",
    description: "BillYours Monthly Subscription (₹299/month)",
    amountPaise: 29900,
    currency: "INR",
    displayPrice: "₹299",
    period: "monthly",
    interval: 1,
    totalCount: 120, // 10 years of monthly cycles
    fallbackDays: 30,
  },
  YEARLY: {
    frequency: "YEARLY",
    name: "BillYours Yearly Plan",
    description: "BillYours Yearly Subscription (₹2,999/year)",
    amountPaise: 299900,
    currency: "INR",
    displayPrice: "₹2,999",
    period: "yearly",
    interval: 1,
    totalCount: 10, // 10 years of yearly cycles
    fallbackDays: 365,
  },
};

export const DEFAULT_TRIAL_DAYS = 7;

export interface RazorpayPlanEntity {
  id: string;
  entity?: string;
  interval: number;
  period: string;
  item: {
    id?: string;
    name: string;
    amount: number;
    currency: string;
    description?: string | null;
  };
  notes?: Record<string, string>;
}

export interface RazorpaySubscriptionEntity {
  id: string;
  entity?: string;
  plan_id: string;
  customer_id?: string | null;
  status: string;
  current_start?: number | null;
  current_end?: number | null;
  ended_at?: number | null;
  quantity?: number;
  notes?: Record<string, string> | null;
  charge_at?: number | null;
  start_at?: number | null;
  end_at?: number | null;
  paid_count?: number;
  total_count?: number;
  remaining_count?: number;
  short_url?: string | null;
  created_at?: number;
}

export interface RazorpayPaymentEntity {
  id: string;
  entity?: string;
  amount: number;
  currency: string;
  status: string;
  order_id?: string | null;
  invoice_id?: string | null;
  method?: string | null;
  captured?: boolean;
  email?: string | null;
  contact?: string | null;
  error_code?: string | null;
  error_description?: string | null;
  created_at?: number;
}

export interface RazorpayOrderEntity {
  id: string;
  entity?: string;
  amount: number;
  amount_paid?: number;
  amount_due?: number;
  currency: string;
  receipt?: string | null;
  status: string;
  attempts?: number;
  notes?: Record<string, string> | null;
  created_at?: number;
}

export function isValidBillingFrequency(value: unknown): value is BillingFrequency {
  return value === "MONTHLY" || value === "YEARLY";
}

export function timingSafeHexEqual(expectedHex: string, actualHex: string): boolean {
  if (!expectedHex || !actualHex) return false;
  const expectedBuf = Buffer.from(expectedHex.trim(), "utf8");
  const actualBuf = Buffer.from(actualHex.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Verifies Razorpay Checkout signature for Subscriptions:
 * HMAC-SHA256("${razorpay_payment_id}|${razorpay_subscription_id}", key_secret)
 */
export function verifyRazorpayCheckoutSignature(params: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const { paymentId, subscriptionId, signature, keySecret } = params;
  if (!paymentId || !subscriptionId || !signature || !keySecret) return false;
  const payload = `${paymentId}|${subscriptionId}`;
  const expected = crypto.createHmac("sha256", keySecret).update(payload).digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/**
 * Verifies Razorpay Checkout signature for One-Time Direct Pay Orders:
 * HMAC-SHA256("${razorpay_order_id}|${razorpay_payment_id}", key_secret)
 */
export function verifyRazorpayOrderSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const { orderId, paymentId, signature, keySecret } = params;
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const payload = `${orderId}|${paymentId}`;
  const expected = crypto.createHmac("sha256", keySecret).update(payload).digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/**
 * Computes the new period start and end dates for a confirmed one-time direct pay order.
 * If the account already has an active paid period in the future, extends from that date
 * so early renewals never forfeit remaining paid days.
 */
export function computeDirectOrderActivation(params: {
  currentStatus: AppSubscriptionStatus;
  currentStartsAt: Date | null;
  currentEndsAt: Date | null;
  frequency: BillingFrequency;
  now?: Date;
}): {
  durationDays: number;
  periodStart: Date;
  periodEnd: Date;
  subscriptionStartsAt: Date;
  subscriptionEndsAt: Date;
} {
  const now = params.now || new Date();
  const durationDays = SUBSCRIPTION_PLANS[params.frequency].fallbackDays; // 30 or 365
  const isCurrentlyActivePaid =
    params.currentStatus === "ACTIVE" &&
    Boolean(params.currentEndsAt && params.currentEndsAt > now);

  const periodStart = isCurrentlyActivePaid && params.currentEndsAt ? params.currentEndsAt : now;
  const periodEnd = new Date(periodStart.getTime() + durationDays * 24 * 60 * 60 * 1000);
  const subscriptionStartsAt =
    isCurrentlyActivePaid && params.currentStartsAt ? params.currentStartsAt : now;

  return {
    durationDays,
    periodStart,
    periodEnd,
    subscriptionStartsAt,
    subscriptionEndsAt: periodEnd,
  };
}

/**
 * Verifies Razorpay Webhook signature using raw request body and webhook secret:
 * HMAC-SHA256(rawBody, webhookSecret) === X-Razorpay-Signature
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signature: string;
  webhookSecret: string;
}): boolean {
  const { rawBody, signature, webhookSecret } = params;
  if (!rawBody || !signature || !webhookSecret) return false;
  const normalizedSig = signature.trim().replace(/^sha256=/i, "").toLowerCase();
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return timingSafeHexEqual(expected, normalizedSig);
}

/**
 * Generates an idempotency key for a Razorpay webhook delivery.
 * Prefers X-Razorpay-Event-Id when provided; falls back to deterministic payload hash.
 */
export function deriveWebhookEventKey(params: {
  headerEventId?: string | null;
  eventType: string;
  subscriptionId?: string | null;
  paymentId?: string | null;
  createdAt?: number | null;
  rawBody: string;
}): string {
  const trimmedHeader = params.headerEventId?.trim();
  if (trimmedHeader) {
    return `rzp_${trimmedHeader}`;
  }
  const composite = [
    params.eventType,
    params.subscriptionId || "",
    params.paymentId || "",
    params.createdAt ? String(params.createdAt) : "",
    crypto.createHash("sha256").update(params.rawBody).digest("hex").slice(0, 16),
  ].join(":");
  return `evt_${crypto.createHash("sha256").update(composite).digest("hex")}`;
}

export function unixSecondsToDate(epochSeconds?: number | null): Date | null {
  if (!epochSeconds || !Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return null;
  }
  return new Date(epochSeconds * 1000);
}

export function validatePlanEntityMatchesFrequency(
  plan: RazorpayPlanEntity,
  frequency: BillingFrequency
): boolean {
  const def = SUBSCRIPTION_PLANS[frequency];
  return (
    plan.period === def.period &&
    Number(plan.interval) === def.interval &&
    Number(plan.item?.amount) === def.amountPaise &&
    String(plan.item?.currency || "").toUpperCase() === def.currency
  );
}

export type TransitionSource =
  | "verify"
  | "sync"
  | "cancel_period_end"
  | "cancel_immediate"
  | "subscription.authenticated"
  | "subscription.activated"
  | "subscription.charged"
  | "subscription.pending"
  | "subscription.halted"
  | "subscription.cancelled"
  | "subscription.paused"
  | "subscription.resumed";

export interface CurrentAccountSubSnapshot {
  subscriptionStatus: AppSubscriptionStatus;
  subscriptionPlan: BillingFrequency | null;
  trialEndsAt: Date;
  subscriptionStartsAt: Date | null;
  subscriptionEndsAt: Date | null;
  razorpaySubscriptionId: string | null;
  cancelAtPeriodEnd: boolean;
  lastPaymentId: string | null;
}

export interface ComputedAccountSubTransition {
  shouldUpdateAccount: boolean;
  subscriptionStatus: AppSubscriptionStatus;
  subscriptionPlan: BillingFrequency | null;
  billingFrequency: BillingFrequency | null;
  razorpaySubscriptionId: string | null;
  razorpayPlanId: string | null;
  razorpaySubscriptionStatus: string;
  subscriptionStartsAt: Date | null;
  subscriptionEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  lastPaymentId: string | null;
  lastPaymentAt: Date | null;
}

export function computeAccountSubscriptionTransition(params: {
  currentAccount: CurrentAccountSubSnapshot;
  rzpSub: RazorpaySubscriptionEntity;
  frequency: BillingFrequency;
  source: TransitionSource;
  rzpPayment?: RazorpayPaymentEntity | null;
  cancellationReason?: string | null;
  now?: Date;
}): ComputedAccountSubTransition {
  const { currentAccount, rzpSub, frequency, source, rzpPayment, cancellationReason } = params;
  const now = params.now || new Date();
  const planDef = SUBSCRIPTION_PLANS[frequency];
  const rzpStatus = String(rzpSub.status || "").toLowerCase();

  const currentStart = unixSecondsToDate(rzpSub.current_start);
  const currentEnd = unixSecondsToDate(rzpSub.current_end);
  const endedAt = unixSecondsToDate(rzpSub.ended_at);
  const paymentPaidAt = rzpPayment?.created_at ? unixSecondsToDate(rzpPayment.created_at) : null;
  const paymentSuccess = Boolean(
    rzpPayment && (rzpPayment.status === "captured" || rzpPayment.status === "authorized")
  );

  // 1. Checkout opened ('created'): NEVER grant paid access or overwrite active/trial account state
  if (rzpStatus === "created" && source !== "verify") {
    return {
      shouldUpdateAccount: false,
      subscriptionStatus: currentAccount.subscriptionStatus,
      subscriptionPlan: currentAccount.subscriptionPlan,
      billingFrequency: currentAccount.subscriptionPlan,
      razorpaySubscriptionId: currentAccount.razorpaySubscriptionId,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: "created",
      subscriptionStartsAt: currentAccount.subscriptionStartsAt,
      subscriptionEndsAt: currentAccount.subscriptionEndsAt,
      cancelAtPeriodEnd: currentAccount.cancelAtPeriodEnd,
      cancelledAt: null,
      cancellationReason: null,
      lastPaymentId: currentAccount.lastPaymentId,
      lastPaymentAt: null,
    };
  }

  // 2. Authenticated without confirmed charge yet: preserve existing trial/active state
  if (
    source === "subscription.authenticated" &&
    rzpStatus === "authenticated" &&
    !paymentSuccess &&
    (rzpSub.paid_count || 0) === 0
  ) {
    return {
      shouldUpdateAccount: false,
      subscriptionStatus: currentAccount.subscriptionStatus,
      subscriptionPlan: currentAccount.subscriptionPlan,
      billingFrequency: currentAccount.subscriptionPlan,
      razorpaySubscriptionId: currentAccount.razorpaySubscriptionId,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: "authenticated",
      subscriptionStartsAt: currentAccount.subscriptionStartsAt,
      subscriptionEndsAt: currentAccount.subscriptionEndsAt,
      cancelAtPeriodEnd: currentAccount.cancelAtPeriodEnd,
      cancelledAt: null,
      cancellationReason: null,
      lastPaymentId: currentAccount.lastPaymentId,
      lastPaymentAt: null,
    };
  }

  // Determine effective period boundaries
  const isSameSub = currentAccount.razorpaySubscriptionId === rzpSub.id;
  const startsAt = currentStart || (isSameSub ? currentAccount.subscriptionStartsAt : null) || now;
  const fallbackEnd = new Date(startsAt.getTime() + planDef.fallbackDays * 24 * 60 * 60 * 1000);
  const existingEnd = isSameSub ? currentAccount.subscriptionEndsAt : null;

  // For recurring charges / active sync, advance to the latest known period end without double-extending
  let nextEndsAt: Date | null = currentEnd || existingEnd;
  if (!nextEndsAt && (paymentSuccess || rzpStatus === "active")) {
    nextEndsAt = fallbackEnd;
  }
  if (currentEnd && existingEnd && existingEnd > currentEnd && isSameSub) {
    nextEndsAt = existingEnd;
  }

  const nextPaymentId = paymentSuccess && rzpPayment?.id
    ? rzpPayment.id
    : isSameSub
    ? currentAccount.lastPaymentId
    : null;

  // 3. Halted or Paused -> block access immediately
  if (source === "subscription.halted" || rzpStatus === "halted") {
    return {
      shouldUpdateAccount: true,
      subscriptionStatus: "EXPIRED",
      subscriptionPlan: frequency,
      billingFrequency: frequency,
      razorpaySubscriptionId: rzpSub.id,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: "halted",
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: nextEndsAt,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      cancellationReason: null,
      lastPaymentId: nextPaymentId,
      lastPaymentAt: paymentPaidAt,
    };
  }

  if (source === "subscription.paused" || rzpStatus === "paused") {
    return {
      shouldUpdateAccount: true,
      subscriptionStatus: "EXPIRED",
      subscriptionPlan: frequency,
      billingFrequency: frequency,
      razorpaySubscriptionId: rzpSub.id,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: "paused",
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: nextEndsAt,
      cancelAtPeriodEnd: currentAccount.cancelAtPeriodEnd,
      cancelledAt: null,
      cancellationReason: null,
      lastPaymentId: nextPaymentId,
      lastPaymentAt: paymentPaidAt,
    };
  }

  // 4. Pending (payment retry in progress): retain access only while paid-through date is in future
  if (source === "subscription.pending" || rzpStatus === "pending") {
    const stillWithinPaidPeriod = Boolean(nextEndsAt && nextEndsAt > now);
    const inActiveTrial =
      currentAccount.subscriptionStatus === "TRIAL" && currentAccount.trialEndsAt > now;
    return {
      shouldUpdateAccount: true,
      subscriptionStatus: stillWithinPaidPeriod ? "ACTIVE" : inActiveTrial ? "TRIAL" : "EXPIRED",
      subscriptionPlan: stillWithinPaidPeriod ? frequency : currentAccount.subscriptionPlan,
      billingFrequency: frequency,
      razorpaySubscriptionId: rzpSub.id,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: "pending",
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: nextEndsAt,
      cancelAtPeriodEnd: currentAccount.cancelAtPeriodEnd,
      cancelledAt: null,
      cancellationReason: null,
      lastPaymentId: nextPaymentId,
      lastPaymentAt: paymentPaidAt,
    };
  }

  // 5. Cancellation (requested at period end, immediate, or webhook subscription.cancelled)
  if (
    source === "cancel_period_end" ||
    source === "cancel_immediate" ||
    source === "subscription.cancelled" ||
    rzpStatus === "cancelled" ||
    rzpStatus === "completed" ||
    rzpStatus === "expired"
  ) {
    const paidThrough = currentEnd || endedAt || existingEnd;
    const hasPaidCycle = Boolean((rzpSub.paid_count || 0) > 0 || isSameSub && currentAccount.subscriptionStatus === "ACTIVE");

    // If an uncharged/abandoned checkout was cancelled while the business is still in its 7-day trial, preserve TRIAL
    if (!hasPaidCycle && currentAccount.subscriptionStatus === "TRIAL" && currentAccount.trialEndsAt > now) {
      return {
        shouldUpdateAccount: false,
        subscriptionStatus: "TRIAL",
        subscriptionPlan: null,
        billingFrequency: null,
        razorpaySubscriptionId: null,
        razorpayPlanId: null,
        razorpaySubscriptionStatus: rzpStatus || "cancelled",
        subscriptionStartsAt: null,
        subscriptionEndsAt: null,
        cancelAtPeriodEnd: false,
        cancelledAt: now,
        cancellationReason: cancellationReason || null,
        lastPaymentId: currentAccount.lastPaymentId,
        lastPaymentAt: null,
      };
    }

    const retainUntilEnd =
      source !== "cancel_immediate" &&
      hasPaidCycle &&
      Boolean(paidThrough && paidThrough > now) &&
      (source === "cancel_period_end" || rzpStatus === "active" || rzpStatus === "cancelled");

    return {
      shouldUpdateAccount: true,
      subscriptionStatus: retainUntilEnd ? "ACTIVE" : "EXPIRED",
      subscriptionPlan: frequency,
      billingFrequency: frequency,
      razorpaySubscriptionId: rzpSub.id,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: rzpStatus === "active" && source === "cancel_period_end" ? "active" : rzpStatus || "cancelled",
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: source === "cancel_immediate" ? now : paidThrough,
      cancelAtPeriodEnd: retainUntilEnd,
      cancelledAt: now,
      cancellationReason: cancellationReason || (retainUntilEnd ? "Cancelled at period end" : "Cancelled"),
      lastPaymentId: nextPaymentId,
      lastPaymentAt: paymentPaidAt,
    };
  }

  // 6. Activated, Charged, Resumed, or Checkout Verified
  const confirmedPaid =
    rzpStatus === "active" ||
    (source === "verify" && paymentSuccess) ||
    source === "subscription.activated" ||
    source === "subscription.charged" ||
    source === "subscription.resumed";

  if (confirmedPaid) {
    const preserveScheduledCancel =
      source === "sync" && isSameSub && currentAccount.cancelAtPeriodEnd;

    return {
      shouldUpdateAccount: true,
      subscriptionStatus: "ACTIVE",
      subscriptionPlan: frequency,
      billingFrequency: frequency,
      razorpaySubscriptionId: rzpSub.id,
      razorpayPlanId: rzpSub.plan_id,
      razorpaySubscriptionStatus: rzpStatus === "authenticated" ? "active" : rzpStatus || "active",
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: nextEndsAt || fallbackEnd,
      cancelAtPeriodEnd: preserveScheduledCancel,
      cancelledAt: preserveScheduledCancel ? now : null,
      cancellationReason: preserveScheduledCancel ? cancellationReason || null : null,
      lastPaymentId: nextPaymentId,
      lastPaymentAt: paymentPaidAt || (paymentSuccess ? now : null),
    };
  }

  return {
    shouldUpdateAccount: false,
    subscriptionStatus: currentAccount.subscriptionStatus,
    subscriptionPlan: currentAccount.subscriptionPlan,
    billingFrequency: currentAccount.subscriptionPlan,
    razorpaySubscriptionId: currentAccount.razorpaySubscriptionId,
    razorpayPlanId: rzpSub.plan_id,
    razorpaySubscriptionStatus: rzpStatus,
    subscriptionStartsAt: currentAccount.subscriptionStartsAt,
    subscriptionEndsAt: currentAccount.subscriptionEndsAt,
    cancelAtPeriodEnd: currentAccount.cancelAtPeriodEnd,
    cancelledAt: null,
    cancellationReason: null,
    lastPaymentId: currentAccount.lastPaymentId,
    lastPaymentAt: null,
  };
}
