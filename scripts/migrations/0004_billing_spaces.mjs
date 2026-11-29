import { neon, neonConfig } from "@neondatabase/serverless";
import fs from "fs";
import crypto from "crypto";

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
const MIGRATION_ID = "0004_billing_spaces";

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

  // 1. Create billing_spaces table
  await sql`
    CREATE TABLE IF NOT EXISTS billing_spaces (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
      name VARCHAR(80) NOT NULL DEFAULT '1',
      position INTEGER NOT NULL DEFAULT 1,
      is_default BOOLEAN NOT NULL DEFAULT false,
      customer_name VARCHAR(255),
      customer_phone VARCHAR(50),
      staff_id VARCHAR(64) REFERENCES staff_members(id) ON DELETE SET NULL,
      discount_type VARCHAR(20),
      discount_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
      payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_spaces_account_id
    ON billing_spaces (account_id, id);
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_billing_spaces_account_pos
    ON billing_spaces (account_id, position, created_at);
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_spaces_account_default
    ON billing_spaces (account_id)
    WHERE is_default = true;
  `;

  // Composite FK ensuring billing_spaces.staff_id belongs to the same account
  await sql`
    ALTER TABLE billing_spaces DROP CONSTRAINT IF EXISTS fk_billing_spaces_account_staff;
  `;
  await sql`
    ALTER TABLE billing_spaces
    ADD CONSTRAINT fk_billing_spaces_account_staff
    FOREIGN KEY (account_id, staff_id)
    REFERENCES staff_members (account_id, id)
    ON DELETE SET NULL (staff_id);
  `;

  console.log("[MIGRATION] Created billing_spaces table and indexes.");

  // 2. Create billing_space_items table
  await sql`
    CREATE TABLE IF NOT EXISTS billing_space_items (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
      space_id VARCHAR(64) NOT NULL REFERENCES billing_spaces(id) ON DELETE CASCADE,
      item_id VARCHAR(64) REFERENCES items(id) ON DELETE SET NULL,
      item_name VARCHAR(255) NOT NULL,
      unit_price NUMERIC(12, 2) NOT NULL,
      quantity NUMERIC(12, 3) NOT NULL DEFAULT 1,
      unit_label VARCHAR(50),
      hsn_sac_code VARCHAR(20),
      tax_treatment VARCHAR(30) NOT NULL DEFAULT 'TAXABLE',
      gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
      price_type VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_space_items_account_id
    ON billing_space_items (account_id, id);
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_billing_space_items_account_space
    ON billing_space_items (account_id, space_id, sort_order, created_at);
  `;

  // Composite FKs enforcing strict tenant isolation at DB level
  await sql`
    ALTER TABLE billing_space_items DROP CONSTRAINT IF EXISTS fk_billing_space_items_account_space;
  `;
  await sql`
    ALTER TABLE billing_space_items
    ADD CONSTRAINT fk_billing_space_items_account_space
    FOREIGN KEY (account_id, space_id)
    REFERENCES billing_spaces (account_id, id)
    ON DELETE CASCADE;
  `;

  await sql`
    ALTER TABLE billing_space_items DROP CONSTRAINT IF EXISTS fk_billing_space_items_account_item;
  `;
  await sql`
    ALTER TABLE billing_space_items
    ADD CONSTRAINT fk_billing_space_items_account_item
    FOREIGN KEY (account_id, item_id)
    REFERENCES items (account_id, id)
    ON DELETE SET NULL (item_id);
  `;

  console.log("[MIGRATION] Created billing_space_items table and composite FKs.");

  // 3. Backfill default Space "1" for all existing business accounts
  const accounts = await sql`SELECT id FROM business_accounts;`;
  for (const acc of accounts) {
    const spaceId = "spc_" + crypto.randomBytes(8).toString("hex");
    await sql`
      INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
      VALUES (${spaceId}, ${acc.id}, '1', 1, true, NOW(), NOW())
      ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
    `;
  }
  console.log(`[MIGRATION] Backfilled default space '1' for ${accounts.length} account(s).`);

  // 4. Record migration
  await sql`
    INSERT INTO _schema_migrations (id, applied_at)
    VALUES (${MIGRATION_ID}, NOW());
  `;

  console.log(`[MIGRATION] Successfully applied ${MIGRATION_ID}.`);
  return { applied: true, migrationId: MIGRATION_ID };
}

if (process.argv[1]?.endsWith("0004_billing_spaces.mjs")) {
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
