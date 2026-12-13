import { neon, neonConfig } from "@neondatabase/serverless";
import fs from "fs";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) process.env[match[1]] = match[2]?.trim();
  }
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  throw new Error("DATABASE_URL is required to execute migration.");
}

const connectionString = rawUrl
  .replace(/&channel_binding=require/g, "")
  .replace(/\?channel_binding=require&?/g, "?");

neonConfig.fetchEndpoint = (host) => `https://${host}/sql`;

const originalFetch = globalThis.fetch;
neonConfig.fetchFunction = async (fetchUrl, options) => {
  let attempts = 0;
  while (attempts < 5) {
    try {
      const response = await originalFetch(fetchUrl, options);
      if ((response.status === 503 || response.status === 504) && attempts < 4) {
        attempts++;
        await new Promise((r) => setTimeout(r, 200 * attempts));
        continue;
      }
      return response;
    } catch (err) {
      attempts++;
      if (attempts >= 5) throw err;
      await new Promise((r) => setTimeout(r, 300 * attempts));
    }
  }
  return originalFetch(fetchUrl, options);
};

const sql = neon(connectionString);
const MIGRATION_ID = "0005_razorpay_subscriptions";

export async function runMigration() {
  console.log(`[MIGRATION] Checking status for: ${MIGRATION_ID}`);

  await sql`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      id VARCHAR(100) PRIMARY KEY,
      applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `;

  const existing = await sql`
    SELECT id, applied_at FROM _schema_migrations WHERE id = ${MIGRATION_ID}
  `;

  if (existing.length > 0) {
    console.log(`[MIGRATION] ${MIGRATION_ID} was already applied on ${existing[0].applied_at}. Skipping.`);
    return { applied: false, reason: "ALREADY_APPLIED" };
  }

  console.log(`[MIGRATION] Applying ${MIGRATION_ID}...`);

  // 1. Extend business_accounts with Razorpay subscription summary columns
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS billing_frequency VARCHAR(20);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS razorpay_customer_id VARCHAR(100);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS razorpay_subscription_id VARCHAR(100);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS razorpay_plan_id VARCHAR(100);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS razorpay_subscription_status VARCHAR(50);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS last_payment_id VARCHAR(100);`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS last_payment_at TIMESTAMP WITH TIME ZONE;`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT false;`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE;`;
  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;`;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_business_accounts_rzp_sub
    ON business_accounts (razorpay_subscription_id);
  `;

  // Backfill billing_frequency for existing accounts that already had a plan set manually
  await sql`
    UPDATE business_accounts
    SET billing_frequency = subscription_plan
    WHERE subscription_plan IS NOT NULL AND billing_frequency IS NULL;
  `;

  // 2. Create razorpay_plans table
  await sql`
    CREATE TABLE IF NOT EXISTS razorpay_plans (
      id VARCHAR(64) PRIMARY KEY,
      billing_frequency VARCHAR(20) NOT NULL,
      razorpay_plan_id VARCHAR(100) NOT NULL UNIQUE,
      amount_paise INTEGER NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      period VARCHAR(20) NOT NULL,
      interval INTEGER NOT NULL DEFAULT 1,
      is_live BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_razorpay_plans_freq_mode
    ON razorpay_plans (billing_frequency, is_live);
  `;

  // 3. Create account_subscriptions table
  await sql`
    CREATE TABLE IF NOT EXISTS account_subscriptions (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
      initiated_by_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
      razorpay_subscription_id VARCHAR(100) NOT NULL UNIQUE,
      razorpay_plan_id VARCHAR(100) NOT NULL,
      razorpay_customer_id VARCHAR(100),
      billing_frequency VARCHAR(20) NOT NULL,
      amount_paise INTEGER NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      status VARCHAR(50) NOT NULL DEFAULT 'created',
      current_start TIMESTAMP WITH TIME ZONE,
      current_end TIMESTAMP WITH TIME ZONE,
      charge_at TIMESTAMP WITH TIME ZONE,
      last_payment_id VARCHAR(100),
      paid_count INTEGER NOT NULL DEFAULT 0,
      total_count INTEGER,
      short_url TEXT,
      cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
      cancelled_at TIMESTAMP WITH TIME ZONE,
      cancellation_reason TEXT,
      ended_at TIMESTAMP WITH TIME ZONE,
      metadata TEXT,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_account_subs_account
    ON account_subscriptions (account_id, created_at DESC);
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_account_subs_status
    ON account_subscriptions (account_id, status);
  `;

  // 4. Create subscription_payments table
  await sql`
    CREATE TABLE IF NOT EXISTS subscription_payments (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
      subscription_id VARCHAR(64) REFERENCES account_subscriptions(id) ON DELETE SET NULL,
      razorpay_subscription_id VARCHAR(100),
      razorpay_payment_id VARCHAR(100) NOT NULL UNIQUE,
      razorpay_invoice_id VARCHAR(100),
      billing_frequency VARCHAR(20),
      amount_paise INTEGER NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      status VARCHAR(50) NOT NULL,
      method VARCHAR(50),
      period_start TIMESTAMP WITH TIME ZONE,
      period_end TIMESTAMP WITH TIME ZONE,
      paid_at TIMESTAMP WITH TIME ZONE,
      raw_payload TEXT,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sub_payments_account
    ON subscription_payments (account_id, created_at DESC);
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_sub_payments_rzp_sub
    ON subscription_payments (razorpay_subscription_id);
  `;

  // 5. Create razorpay_webhook_events table
  await sql`
    CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
      id VARCHAR(64) PRIMARY KEY,
      event_key VARCHAR(255) NOT NULL UNIQUE,
      event_type VARCHAR(100) NOT NULL,
      razorpay_subscription_id VARCHAR(100),
      razorpay_payment_id VARCHAR(100),
      account_id VARCHAR(64) REFERENCES business_accounts(id) ON DELETE SET NULL,
      processing_status VARCHAR(30) NOT NULL DEFAULT 'PROCESSING',
      error_message TEXT,
      payload TEXT NOT NULL,
      received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      processed_at TIMESTAMP WITH TIME ZONE
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_rzp_webhook_event_type
    ON razorpay_webhook_events (event_type, received_at DESC);
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_rzp_webhook_sub
    ON razorpay_webhook_events (razorpay_subscription_id);
  `;

  // 6. Record migration
  await sql`
    INSERT INTO _schema_migrations (id, applied_at)
    VALUES (${MIGRATION_ID}, NOW());
  `;

  console.log(`[MIGRATION] Successfully applied ${MIGRATION_ID}.`);
  return { applied: true, migrationId: MIGRATION_ID };
}

if (process.argv[1]?.endsWith("0005_razorpay_subscriptions.mjs")) {
  runMigration()
    .then((r) => {
      console.log("[MIGRATION RESULT]", r);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[MIGRATION FAILED]", err);
      process.exit(1);
    });
}
