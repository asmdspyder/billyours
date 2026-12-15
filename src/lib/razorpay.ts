import crypto from "crypto";
import { sql } from "@/db";
import {
  BillingFrequency,
  RazorpayOrderEntity,
  RazorpayPaymentEntity,
  RazorpayPlanEntity,
  RazorpaySubscriptionEntity,
  SUBSCRIPTION_PLANS,
  validatePlanEntityMatchesFrequency,
} from "./razorpay-core";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export class RazorpayApiError extends Error {
  statusCode: number;
  razorpayCode?: string;

  constructor(message: string, statusCode: number = 500, razorpayCode?: string) {
    super(message);
    this.name = "RazorpayApiError";
    this.statusCode = statusCode;
    this.razorpayCode = razorpayCode;
  }
}

export function getRazorpayServerCredentials(): {
  keyId: string;
  keySecret: string;
  publicKeyId: string;
  isLive: boolean;
} {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const publicKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || keyId;

  if (!keyId || !keySecret || !publicKeyId) {
    throw new RazorpayApiError(
      "Razorpay API credentials are not configured on the server.",
      500,
      "RAZORPAY_CONFIG_MISSING"
    );
  }

  return {
    keyId,
    keySecret,
    publicKeyId,
    isLive: keyId.startsWith("rzp_live_"),
  };
}

export function getRazorpayWebhookSecret(): string {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new RazorpayApiError(
      "RAZORPAY_WEBHOOK_SECRET is not configured on the server.",
      500,
      "RAZORPAY_WEBHOOK_SECRET_MISSING"
    );
  }
  return secret;
}

export async function razorpayRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: Record<string, unknown>;
  } = {}
): Promise<T> {
  const { keyId, keySecret } = getRazorpayServerCredentials();
  const authToken = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
    method: options.method || "GET",
    headers: {
      Authorization: `Basic ${authToken}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const desc =
      parsed?.error?.description ||
      parsed?.error?.reason ||
      parsed?.message ||
      `Razorpay API request failed with status ${response.status}`;
    const code = parsed?.error?.code;
    throw new RazorpayApiError(desc, response.status, code);
  }

  return parsed as T;
}

/**
 * Resolves the Razorpay Plan ID for MONTHLY (₹299/mo) or YEARLY (₹2,999/yr).
 * Order of precedence:
 * 1. Explicit env var RAZORPAY_PLAN_ID_MONTHLY / RAZORPAY_PLAN_ID_YEARLY (validated & cached in DB)
 * 2. Cached plan in `razorpay_plans` table for current mode (test/live) & exact price
 * 3. Existing matching BillYours plan in Razorpay `/v1/plans`
 * 4. Creates the plan ONCE in Razorpay and stores it in `razorpay_plans`
 */
export async function resolveOrCreateRazorpayPlanId(
  frequency: BillingFrequency
): Promise<string> {
  const def = SUBSCRIPTION_PLANS[frequency];
  const { isLive } = getRazorpayServerCredentials();

  const envPlanId =
    frequency === "MONTHLY"
      ? process.env.RAZORPAY_PLAN_ID_MONTHLY?.trim()
      : process.env.RAZORPAY_PLAN_ID_YEARLY?.trim();

  if (envPlanId) {
    // Check if already cached and validated in DB
    const cached = await sql`
      SELECT razorpay_plan_id, amount_paise, period, currency
      FROM razorpay_plans
      WHERE razorpay_plan_id = ${envPlanId}
        AND billing_frequency = ${frequency}
        AND is_live = ${isLive}
      LIMIT 1;
    `;
    if (
      cached.length > 0 &&
      Number(cached[0].amount_paise) === def.amountPaise &&
      cached[0].period === def.period
    ) {
      return envPlanId;
    }

    // Fetch from Razorpay API once to validate configured plan ID matches amount/period/currency
    const planEntity = await razorpayRequest<RazorpayPlanEntity>(`/plans/${encodeURIComponent(envPlanId)}`);
    if (!validatePlanEntityMatchesFrequency(planEntity, frequency)) {
      throw new RazorpayApiError(
        `Configured Razorpay plan ${envPlanId} does not match ${frequency} (${def.displayPrice} ${def.period}).`,
        400,
        "PLAN_MISMATCH"
      );
    }

    const rowId = "rpl_" + crypto.randomBytes(8).toString("hex");
    await sql`
      INSERT INTO razorpay_plans (
        id, billing_frequency, razorpay_plan_id, amount_paise, currency, period, interval, is_live, created_at, updated_at
      )
      VALUES (
        ${rowId}, ${frequency}, ${envPlanId}, ${def.amountPaise}, ${def.currency}, ${def.period}, ${def.interval}, ${isLive}, NOW(), NOW()
      )
      ON CONFLICT (billing_frequency, is_live)
      DO UPDATE SET
        razorpay_plan_id = EXCLUDED.razorpay_plan_id,
        amount_paise = EXCLUDED.amount_paise,
        currency = EXCLUDED.currency,
        period = EXCLUDED.period,
        interval = EXCLUDED.interval,
        updated_at = NOW();
    `;
    return envPlanId;
  }

  // 2. Check DB cache for this mode & frequency
  const dbPlans = await sql`
    SELECT razorpay_plan_id, amount_paise, period
    FROM razorpay_plans
    WHERE billing_frequency = ${frequency}
      AND is_live = ${isLive}
      AND amount_paise = ${def.amountPaise}
    LIMIT 1;
  `;
  if (dbPlans.length > 0) {
    return dbPlans[0].razorpay_plan_id as string;
  }

  // 3. Inspect existing Razorpay plans before creating so we never create duplicates
  const existingPlansRes = await razorpayRequest<{ items?: RazorpayPlanEntity[] }>("/plans?count=100");
  const matched = (existingPlansRes.items || []).find(
    (p) =>
      validatePlanEntityMatchesFrequency(p, frequency) &&
      (p.notes?.app === "billyours" || p.item?.name === def.name)
  );

  let resolvedPlanId = matched?.id;
  if (!resolvedPlanId) {
    const createdPlan = await razorpayRequest<RazorpayPlanEntity>("/plans", {
      method: "POST",
      body: {
        period: def.period,
        interval: def.interval,
        item: {
          name: def.name,
          amount: def.amountPaise,
          currency: def.currency,
          description: def.description,
        },
        notes: {
          app: "billyours",
          billing_frequency: frequency,
        },
      },
    });
    resolvedPlanId = createdPlan.id;
  }

  const rowId = "rpl_" + crypto.randomBytes(8).toString("hex");
  await sql`
    INSERT INTO razorpay_plans (
      id, billing_frequency, razorpay_plan_id, amount_paise, currency, period, interval, is_live, created_at, updated_at
    )
    VALUES (
      ${rowId}, ${frequency}, ${resolvedPlanId}, ${def.amountPaise}, ${def.currency}, ${def.period}, ${def.interval}, ${isLive}, NOW(), NOW()
    )
    ON CONFLICT (billing_frequency, is_live)
    DO UPDATE SET
      razorpay_plan_id = COALESCE(razorpay_plans.razorpay_plan_id, EXCLUDED.razorpay_plan_id),
      updated_at = NOW();
  `;

  // Re-read canonical row in case of concurrent creation race
  const canonical = await sql`
    SELECT razorpay_plan_id
    FROM razorpay_plans
    WHERE billing_frequency = ${frequency} AND is_live = ${isLive}
    LIMIT 1;
  `;

  return (canonical[0]?.razorpay_plan_id as string) || resolvedPlanId;
}

export async function ensureRazorpayCustomer(params: {
  accountId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  existingCustomerId?: string | null;
}): Promise<string | null> {
  if (params.existingCustomerId) {
    return params.existingCustomerId;
  }

  const cleanEmail = params.email?.trim() || undefined;
  const digits = params.phone ? params.phone.replace(/\D/g, "") : "";
  const cleanContact =
    digits.length === 10
      ? `+91${digits}`
      : digits.length >= 10 && digits.length <= 15
      ? `+${digits}`
      : undefined;

  if (!cleanEmail && !cleanContact) {
    return null;
  }

  try {
    const customer = await razorpayRequest<{ id: string }>("/customers", {
      method: "POST",
      body: {
        name: params.name.slice(0, 100),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanContact ? { contact: cleanContact } : {}),
        fail_existing: "0",
        notes: {
          account_id: params.accountId,
        },
      },
    });

    if (customer?.id) {
      await sql`
        UPDATE business_accounts
        SET razorpay_customer_id = ${customer.id}, updated_at = NOW()
        WHERE id = ${params.accountId};
      `;
      return customer.id;
    }
  } catch (err) {
    // Non-fatal: Razorpay Subscriptions work cleanly without pre-creating customer_id
    console.warn("[RAZORPAY_CUSTOMER_SKIP]", (err as Error)?.message || err);
  }

  return null;
}

export async function createRazorpaySubscription(params: {
  planId: string;
  frequency: BillingFrequency;
  accountId: string;
  userId: string;
  businessName: string;
  customerId?: string | null;
}): Promise<RazorpaySubscriptionEntity> {
  const def = SUBSCRIPTION_PLANS[params.frequency];
  return razorpayRequest<RazorpaySubscriptionEntity>("/subscriptions", {
    method: "POST",
    body: {
      plan_id: params.planId,
      total_count: def.totalCount,
      quantity: 1,
      customer_notify: 1,
      ...(params.customerId ? { customer_id: params.customerId } : {}),
      notes: {
        account_id: params.accountId,
        initiated_by_user_id: params.userId,
        billing_frequency: params.frequency,
        business_name: params.businessName.slice(0, 120),
      },
    },
  });
}

export async function fetchRazorpaySubscription(
  razorpaySubscriptionId: string
): Promise<RazorpaySubscriptionEntity> {
  return razorpayRequest<RazorpaySubscriptionEntity>(
    `/subscriptions/${encodeURIComponent(razorpaySubscriptionId)}`
  );
}

export async function fetchRazorpayPayment(
  razorpayPaymentId: string
): Promise<RazorpayPaymentEntity> {
  return razorpayRequest<RazorpayPaymentEntity>(
    `/payments/${encodeURIComponent(razorpayPaymentId)}`
  );
}

export async function cancelRazorpaySubscription(
  razorpaySubscriptionId: string,
  cancelAtCycleEnd: boolean = true
): Promise<RazorpaySubscriptionEntity> {
  return razorpayRequest<RazorpaySubscriptionEntity>(
    `/subscriptions/${encodeURIComponent(razorpaySubscriptionId)}/cancel`,
    {
      method: "POST",
      body: {
        cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0,
      },
    }
  );
}

export async function createRazorpayOrder(params: {
  frequency: BillingFrequency;
  accountId: string;
  userId: string;
  businessName: string;
}): Promise<RazorpayOrderEntity> {
  const def = SUBSCRIPTION_PLANS[params.frequency];
  const shortAcc = params.accountId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14);
  const receipt = `by_${shortAcc}_${Date.now()}`.slice(0, 40);

  return razorpayRequest<RazorpayOrderEntity>("/orders", {
    method: "POST",
    body: {
      amount: def.amountPaise,
      currency: def.currency,
      receipt,
      notes: {
        app: "billyours",
        account_id: params.accountId,
        initiated_by_user_id: params.userId,
        billing_frequency: params.frequency,
        duration_days: String(def.fallbackDays),
        business_name: params.businessName.slice(0, 120),
      },
    },
  });
}

export async function fetchRazorpayOrder(
  razorpayOrderId: string
): Promise<RazorpayOrderEntity> {
  return razorpayRequest<RazorpayOrderEntity>(
    `/orders/${encodeURIComponent(razorpayOrderId)}`
  );
}

export async function fetchRazorpayOrderPayments(
  razorpayOrderId: string
): Promise<{ items: RazorpayPaymentEntity[] }> {
  return razorpayRequest<{ items: RazorpayPaymentEntity[] }>(
    `/orders/${encodeURIComponent(razorpayOrderId)}/payments`
  );
}

export async function captureRazorpayPayment(
  razorpayPaymentId: string,
  amountPaise: number,
  currency: string = "INR"
): Promise<RazorpayPaymentEntity> {
  return razorpayRequest<RazorpayPaymentEntity>(
    `/payments/${encodeURIComponent(razorpayPaymentId)}/capture`,
    {
      method: "POST",
      body: {
        amount: amountPaise,
        currency,
      },
    }
  );
}
