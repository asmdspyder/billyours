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
const MIGRATION_ID = "0006_razorpay_direct_orders";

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

  await sql`ALTER TABLE business_accounts ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100);`;
  await sql`ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100);`;
  await sql`ALTER TABLE razorpay_webhook_events ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100);`;

  await sql`
    CREATE TABLE IF NOT EXISTS subscription_orders (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
      initiated_by_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
      razorpay_order_id VARCHAR(100) NOT NULL UNIQUE,
      razorpay_payment_id VARCHAR(100),
      billing_frequency VARCHAR(20) NOT NULL,
      duration_days INTEGER NOT NULL,
      amount_paise INTEGER NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      status VARCHAR(30) NOT NULL DEFAULT 'created',
      period_start TIMESTAMP WITH TIME ZONE,
      period_end TIMESTAMP WITH TIME ZONE,
      paid_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sub_orders_account
    ON subscription_orders (account_id, created_at DESC);
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_sub_orders_status
    ON subscription_orders (account_id, status);
  `;

  await sql`
    INSERT INTO _schema_migrations (id, applied_at)
    VALUES (${MIGRATION_ID}, NOW());
  `;

  console.log(`[MIGRATION] Successfully applied ${MIGRATION_ID}.`);
  return { applied: true, migrationId: MIGRATION_ID };
}

if (process.argv[1]?.endsWith("0006_razorpay_direct_orders.mjs")) {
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
