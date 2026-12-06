import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { neon, neonConfig } from "@neondatabase/serverless";
import {
  MAX_BILLING_SPACES,
  getNextSpaceNumberName,
} from "../src/lib/billing-spaces.ts";

const rawConnectionString =
  process.env.DATABASE_URL ||
  "postgresql://neondb_owner:npg_0MdJsyABDk3S@ep-plain-dew-azwdsnvh-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const connectionString = rawConnectionString
  .replace(/&channel_binding=require/g, "")
  .replace(/\?channel_binding=require&?/g, "?");

neonConfig.fetchEndpoint = (h) => `https://${h}/sql`;

const originalFetch = globalThis.fetch;
neonConfig.fetchFunction = async (url, options) => {
  let attempts = 0;
  while (attempts < 3) {
    try {
      const response = await originalFetch(url, options);
      if ((response.status === 503 || response.status === 504) && attempts < 2) {
        attempts++;
        await new Promise((r) => setTimeout(r, 400 * attempts));
        continue;
      }
      return response;
    } catch (err) {
      attempts++;
      if (attempts >= 3) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempts));
    }
  }
  return originalFetch(url, options);
};

const sql = neon(connectionString);

function genId(prefix = "tst") {
  return prefix + "_" + crypto.randomBytes(8).toString("hex");
}

test("Billing Spaces Helpers: max limit and next space numbering", () => {
  assert.equal(MAX_BILLING_SPACES, 8);
  assert.equal(getNextSpaceNumberName([]), "1");
  assert.equal(getNextSpaceNumberName([{ name: "1" }]), "2");
  assert.equal(getNextSpaceNumberName([{ name: "Table 1" }]), "2");
  assert.equal(getNextSpaceNumberName([{ name: "Table 1" }, { name: "Table 2" }]), "3");
  assert.equal(getNextSpaceNumberName([{ name: "1" }, { name: "2" }, { name: "3" }]), "4");
});

test("Billing Spaces DB Suite: creation limit (max 8), isolation, checkout reset, and tenant FKs", async (t) => {
  const accountA = genId("acc_spA");
  const accountB = genId("acc_spB");
  const trialEnds = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    await sql`
      INSERT INTO business_accounts (id, business_name, owner_name, trial_starts_at, trial_ends_at, created_at, updated_at)
      VALUES
        (${accountA}, 'Cafe Space Test', 'Owner A', NOW(), ${trialEnds}, NOW(), NOW()),
        (${accountB}, 'Salon Space Test', 'Owner B', NOW(), ${trialEnds}, NOW(), NOW())
    `;

    const itemA1 = genId("itm_spA1");
    const itemA2 = genId("itm_spA2");
    await sql`
      INSERT INTO items (id, account_id, name, unit_price, is_active, created_at, updated_at)
      VALUES
        (${itemA1}, ${accountA}, 'Masala Chai', '25.00', true, NOW(), NOW()),
        (${itemA2}, ${accountA}, 'Veg Sandwich', '80.00', true, NOW(), NOW())
    `;

    // 1. Default space "1" uniqueness per tenant
    const sp1 = genId("spc");
    await sql`
      INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
      VALUES (${sp1}, ${accountA}, '1', 1, true, NOW(), NOW())
      ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
    `;
    const sp1Dup = genId("spc");
    await sql`
      INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
      VALUES (${sp1Dup}, ${accountA}, '1', 1, true, NOW(), NOW())
      ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
    `;
    const afterDefault = await sql`
      SELECT id, name, is_default FROM billing_spaces WHERE account_id = ${accountA};
    `;
    assert.equal(afterDefault.length, 1);
    assert.equal(afterDefault[0].id, sp1);
    assert.equal(afterDefault[0].is_default, true);

    // Rename default space first to verify subsequent spaces still start from "2"
    await sql`
      UPDATE billing_spaces SET name = 'Table 1', updated_at = NOW()
      WHERE id = ${sp1} AND account_id = ${accountA};
    `;

    // 2. Concurrent / atomic space creation capped strictly at 8
    const createCalls = Array.from({ length: 10 }, () => {
      const newId = genId("spc");
      return sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtext('billing_spaces_' || ${accountA}));`,
        sql`
          WITH existing AS (
            SELECT
              COUNT(*)::int AS cnt,
              COALESCE(MAX(position), 0)::int AS max_pos,
              ARRAY_AGG(LOWER(TRIM(name))) AS used_names
            FROM billing_spaces
            WHERE account_id = ${accountA}
          ),
          chosen_name AS (
            SELECT
              COALESCE(
                CASE WHEN existing.cnt = 0 THEN '1' END,
                (
                  SELECT n::text
                  FROM generate_series(GREATEST(2, existing.cnt + 1), ${MAX_BILLING_SPACES}) AS n, existing
                  WHERE existing.used_names IS NULL OR NOT (n::text = ANY(existing.used_names))
                  ORDER BY n
                  LIMIT 1
                ),
                (
                  SELECT n::text
                  FROM generate_series(2, ${MAX_BILLING_SPACES}) AS n, existing
                  WHERE existing.used_names IS NULL OR NOT (n::text = ANY(existing.used_names))
                  ORDER BY n
                  LIMIT 1
                ),
                (existing.cnt + 1)::text
              ) AS space_name,
              existing.cnt,
              existing.max_pos
            FROM existing
          ),
          inserted AS (
            INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
            SELECT ${newId}, ${accountA}, chosen_name.space_name, chosen_name.max_pos + 1, false, NOW(), NOW()
            FROM chosen_name
            WHERE chosen_name.cnt < ${MAX_BILLING_SPACES}
            RETURNING id, name
          )
          SELECT * FROM inserted;
        `,
      ]);
    });

    await Promise.all(createCalls);
    const allSpacesA = await sql`
      SELECT id, name, position, is_default
      FROM billing_spaces
      WHERE account_id = ${accountA}
      ORDER BY position ASC;
    `;
    assert.equal(allSpacesA.length, 8, "Account must never exceed 8 billing spaces");
    assert.deepEqual(
      allSpacesA.map((s) => s.name),
      ["Table 1", "2", "3", "4", "5", "6", "7", "8"]
    );

    const sp2 = allSpacesA[1].id;

    // 3. Rename space 2
    await sql`
      UPDATE billing_spaces SET name = 'Parcel', updated_at = NOW()
      WHERE id = ${sp2} AND account_id = ${accountA};
    `;

    // 4. Space item isolation: add items to Space 1 and Space 2
    const bsi1 = genId("bsi");
    const bsi2 = genId("bsi");
    await sql`
      INSERT INTO billing_space_items (
        id, account_id, space_id, item_id, item_name, unit_price, quantity, sort_order
      ) VALUES
        (${bsi1}, ${accountA}, ${sp1}, ${itemA1}, 'Masala Chai', '25.00', 2, 0),
        (${bsi2}, ${accountA}, ${sp2}, ${itemA2}, 'Veg Sandwich', '80.00', 1, 0);
    `;

    // Clearing Space 1 must leave Space 2 intact
    await sql`
      WITH updated_space AS (
        UPDATE billing_spaces
        SET customer_name = NULL, customer_phone = NULL, discount_type = NULL, discount_value = 0, payment_method = 'CASH'
        WHERE id = ${sp1} AND account_id = ${accountA}
        RETURNING id
      )
      DELETE FROM billing_space_items
      WHERE account_id = ${accountA} AND space_id = ${sp1} AND EXISTS (SELECT 1 FROM updated_space);
    `;

    const sp1ItemsAfterClear = await sql`
      SELECT id FROM billing_space_items WHERE account_id = ${accountA} AND space_id = ${sp1};
    `;
    const sp2ItemsAfterClear = await sql`
      SELECT id, item_name, quantity FROM billing_space_items WHERE account_id = ${accountA} AND space_id = ${sp2};
    `;
    assert.equal(sp1ItemsAfterClear.length, 0, "Space 1 items cleared");
    assert.equal(sp2ItemsAfterClear.length, 1, "Space 2 items untouched");
    assert.equal(sp2ItemsAfterClear[0].item_name, "Veg Sandwich");

    // 4b. Concurrent space draft syncs must never duplicate billing_space_items
    const concurrentSyncs = Array.from({ length: 6 }, (_, idx) => {
      const rowId = genId("bsi_sync");
      return sql.transaction([
        sql`
          UPDATE billing_spaces
          SET customer_name = ${"Sync Cust " + idx}, updated_at = NOW()
          WHERE id = ${sp2} AND account_id = ${accountA}
          RETURNING id;
        `,
        sql`
          DELETE FROM billing_space_items
          WHERE account_id = ${accountA}
            AND space_id = ${sp2}
            AND EXISTS (SELECT 1 FROM billing_spaces WHERE id = ${sp2} AND account_id = ${accountA});
        `,
        sql`
          INSERT INTO billing_space_items (
            id, account_id, space_id, item_id, item_name, unit_price, quantity, sort_order
          )
          SELECT ${rowId}, ${accountA}, s.id, ${itemA2}, 'Veg Sandwich', '80.00', 2, 0
          FROM billing_spaces s
          WHERE s.id = ${sp2} AND s.account_id = ${accountA};
        `,
      ]);
    });
    await Promise.all(concurrentSyncs);
    const sp2ItemsAfterConcurrentSync = await sql`
      SELECT id FROM billing_space_items WHERE account_id = ${accountA} AND space_id = ${sp2};
    `;
    assert.equal(
      sp2ItemsAfterConcurrentSync.length,
      1,
      "6 concurrent draft syncs on the same space must leave exactly 1 item row (no duplicates)"
    );

    // 5. Cross-tenant FK isolation: Account B cannot insert space item into Account A's space
    let crossTenantRejected = false;
    try {
      await sql`
        INSERT INTO billing_space_items (
          id, account_id, space_id, item_name, unit_price, quantity
        ) VALUES (
          ${genId("bsi_x")}, ${accountB}, ${sp2}, 'Illicit Item', '10.00', 1
        );
      `;
    } catch (err) {
      crossTenantRejected =
        err.code === "23503" || String(err.message).includes("fk_billing_space_items_account_space");
    }
    assert.ok(crossTenantRejected, "Composite FK must reject cross-tenant billing_space_items");

    // 6. Deleting non-default space cascades its items while keeping other spaces
    await sql`
      DELETE FROM billing_spaces
      WHERE id = ${sp2} AND account_id = ${accountA} AND is_default = false;
    `;
    const sp2AfterDelete = await sql`
      SELECT id FROM billing_space_items WHERE space_id = ${sp2};
    `;
    assert.equal(sp2AfterDelete.length, 0, "Deleting space cascades its pending items");
  } finally {
    await sql`DELETE FROM billing_space_items WHERE account_id IN (${accountA}, ${accountB})`;
    await sql`DELETE FROM billing_spaces WHERE account_id IN (${accountA}, ${accountB})`;
    await sql`DELETE FROM items WHERE account_id IN (${accountA}, ${accountB})`;
    await sql`DELETE FROM business_accounts WHERE id IN (${accountA}, ${accountB})`;
  }
});
