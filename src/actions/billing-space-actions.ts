"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { sql } from "@/db";
import { rethrowIfNextControlFlow, requireActiveSubscription } from "@/lib/auth";
import {
  MAX_BILLING_SPACES,
  MAX_BILLING_SPACE_NAME_LENGTH,
  type BillingSpaceData,
} from "@/lib/billing-spaces";
import { formatMoney } from "@/lib/billing-calculations";

export interface SyncSpaceItemInput {
  itemId?: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  unitLabel?: string | null;
  hsnSacCode?: string | null;
  taxTreatment?: "TAXABLE" | "EXEMPT" | "NIL_RATED" | "NON_GST" | null;
  gstRate?: number | null;
  priceType?: "EXCLUSIVE" | "INCLUSIVE" | null;
}

export interface SyncBillingSpaceDraftInput {
  spaceId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  staffId?: string | null;
  discountType?: "FIXED" | "PERCENTAGE" | null;
  discountValue?: number;
  paymentMethod?: "CASH" | "UPI" | "CARD" | "OTHER";
  items: SyncSpaceItemInput[];
}

export async function createBillingSpaceAction(customName?: string): Promise<{
  success: boolean;
  error?: string;
  space?: BillingSpaceData;
}> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;
    const newId = "spc_" + crypto.randomBytes(8).toString("hex");
    const cleanCustomName = (customName || "").trim().slice(0, MAX_BILLING_SPACE_NAME_LENGTH);

    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtext('billing_spaces_' || ${accountId}));`,
      sql`
        WITH existing AS (
          SELECT
            COUNT(*)::int AS cnt,
            COALESCE(MAX(position), 0)::int AS max_pos,
            ARRAY_AGG(LOWER(TRIM(name))) AS used_names
          FROM billing_spaces
          WHERE account_id = ${accountId}
        ),
        chosen_name AS (
          SELECT
            COALESCE(
              NULLIF(${cleanCustomName}, ''),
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
          SELECT
            ${newId},
            ${accountId},
            chosen_name.space_name,
            chosen_name.max_pos + 1,
            (chosen_name.cnt = 0),
            NOW(),
            NOW()
          FROM chosen_name
          WHERE chosen_name.cnt < ${MAX_BILLING_SPACES}
          RETURNING id, name, position, is_default, customer_name, customer_phone, staff_id, discount_type, discount_value, payment_method
        )
        SELECT * FROM inserted;
      `,
    ]);

    if (rows.length === 0) {
      return {
        success: false,
        error: `Maximum of ${MAX_BILLING_SPACES} billing spaces allowed.`,
      };
    }

    const row = rows[0];
    revalidatePath("/app/billing");
    return {
      success: true,
      space: {
        id: row.id,
        name: row.name,
        position: Number(row.position),
        isDefault: Boolean(row.is_default),
        customerName: row.customer_name || "",
        customerPhone: row.customer_phone || "",
        staffId: row.staff_id || "",
        discountType: (row.discount_type || null) as "FIXED" | "PERCENTAGE" | null,
        discountValue: row.discount_value !== null ? String(Number(row.discount_value)) : "0",
        paymentMethod: (row.payment_method || "CASH") as "CASH" | "UPI" | "CARD" | "OTHER",
        items: [],
      },
    };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("[CREATE_BILLING_SPACE_ERROR]", err?.message || err);
    return { success: false, error: err?.message || "Failed to create billing space." };
  }
}

export async function renameBillingSpaceAction(
  spaceId: string,
  name: string
): Promise<{ success: boolean; error?: string; name?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;
    const trimmed = (name || "").trim();

    if (!spaceId || !spaceId.trim()) {
      return { success: false, error: "Invalid billing space." };
    }
    if (!trimmed) {
      return { success: false, error: "Space name cannot be empty." };
    }
    if (trimmed.length > MAX_BILLING_SPACE_NAME_LENGTH) {
      return {
        success: false,
        error: `Space name must be ${MAX_BILLING_SPACE_NAME_LENGTH} characters or less.`,
      };
    }

    const updated = await sql`
      UPDATE billing_spaces
      SET name = ${trimmed}, updated_at = NOW()
      WHERE id = ${spaceId} AND account_id = ${accountId}
      RETURNING id, name;
    `;

    if (updated.length === 0) {
      return { success: false, error: "Billing space not found." };
    }

    revalidatePath("/app/billing");
    return { success: true, name: updated[0].name };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("[RENAME_BILLING_SPACE_ERROR]", err?.message || err);
    return { success: false, error: err?.message || "Failed to rename billing space." };
  }
}

export async function deleteBillingSpaceAction(
  spaceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;

    if (!spaceId || !spaceId.trim()) {
      return { success: false, error: "Invalid billing space." };
    }

    const deleted = await sql`
      DELETE FROM billing_spaces
      WHERE id = ${spaceId}
        AND account_id = ${accountId}
        AND is_default = false
        AND (SELECT COUNT(*) FROM billing_spaces WHERE account_id = ${accountId}) > 1
      RETURNING id;
    `;

    if (deleted.length === 0) {
      return {
        success: false,
        error: "Default billing space cannot be deleted.",
      };
    }

    revalidatePath("/app/billing");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("[DELETE_BILLING_SPACE_ERROR]", err?.message || err);
    return { success: false, error: err?.message || "Failed to delete billing space." };
  }
}

export async function syncBillingSpaceDraftAction(
  input: SyncBillingSpaceDraftInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;
    const spaceId = input.spaceId?.trim();

    if (!spaceId) {
      return { success: false, error: "Invalid billing space." };
    }

    const cleanItems = (input.items || []).filter(
      (it) =>
        it &&
        typeof it.name === "string" &&
        it.name.trim().length > 0 &&
        Number.isFinite(Number(it.unitPrice)) &&
        Number(it.unitPrice) >= 0 &&
        Number.isFinite(Number(it.quantity)) &&
        Number(it.quantity) > 0
    );

    const customerName = input.customerName?.trim().slice(0, 255) || null;
    const customerPhone = input.customerPhone?.trim().slice(0, 50) || null;
    const discountType =
      input.discountType === "FIXED" || input.discountType === "PERCENTAGE"
        ? input.discountType
        : null;
    const discountValue = formatMoney(Math.max(0, Number(input.discountValue) || 0));
    const paymentMethod =
      input.paymentMethod === "UPI" ||
      input.paymentMethod === "CARD" ||
      input.paymentMethod === "OTHER"
        ? input.paymentMethod
        : "CASH";

    // Validate optional staffId and catalog itemIds belong to this tenant
    let safeStaffId: string | null = null;
    if (input.staffId && input.staffId.trim()) {
      const staffRes = await sql`
        SELECT id FROM staff_members
        WHERE id = ${input.staffId.trim()} AND account_id = ${accountId}
        LIMIT 1;
      `;
      if (staffRes.length > 0) {
        safeStaffId = staffRes[0].id;
      }
    }

    const candidateItemIds = cleanItems
      .map((it) => it.itemId)
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0);

    let validItemIds = new Set<string>();
    if (candidateItemIds.length > 0) {
      const existingItems = await sql`
        SELECT id FROM items
        WHERE account_id = ${accountId} AND id = ANY(${candidateItemIds}::varchar[])
      `;
      validItemIds = new Set(existingItems.map((r: any) => r.id));
    }

    if (cleanItems.length === 0) {
      const [updatedSpaces] = await sql.transaction([
        sql`
          UPDATE billing_spaces
          SET
            customer_name = ${customerName},
            customer_phone = ${customerPhone},
            staff_id = ${safeStaffId},
            discount_type = ${discountType},
            discount_value = ${discountValue},
            payment_method = ${paymentMethod},
            updated_at = NOW()
          WHERE id = ${spaceId} AND account_id = ${accountId}
          RETURNING id;
        `,
        sql`
          DELETE FROM billing_space_items
          WHERE account_id = ${accountId}
            AND space_id = ${spaceId}
            AND EXISTS (
              SELECT 1 FROM billing_spaces WHERE id = ${spaceId} AND account_id = ${accountId}
            );
        `,
      ]);

      if (updatedSpaces.length === 0) {
        return { success: false, error: "Billing space not found." };
      }
      revalidatePath("/app/billing");
      return { success: true };
    }

    const rowIds: string[] = [];
    const catalogItemIds: (string | null)[] = [];
    const itemNames: string[] = [];
    const unitPrices: string[] = [];
    const quantities: number[] = [];
    const unitLabels: (string | null)[] = [];
    const hsnCodes: (string | null)[] = [];
    const taxTreatments: string[] = [];
    const gstRates: string[] = [];
    const priceTypes: string[] = [];
    const sortOrders: number[] = [];

    for (let i = 0; i < cleanItems.length; i++) {
      const it = cleanItems[i];
      rowIds.push("bsi_" + crypto.randomBytes(8).toString("hex"));
      catalogItemIds.push(it.itemId && validItemIds.has(it.itemId) ? it.itemId : null);
      itemNames.push(it.name.trim().slice(0, 255));
      unitPrices.push(formatMoney(Number(it.unitPrice)));
      quantities.push(Number(it.quantity));
      unitLabels.push(it.unitLabel?.trim().slice(0, 50) || null);
      hsnCodes.push(it.hsnSacCode?.trim().slice(0, 20) || null);
      taxTreatments.push(
        it.taxTreatment === "EXEMPT" ||
          it.taxTreatment === "NIL_RATED" ||
          it.taxTreatment === "NON_GST"
          ? it.taxTreatment
          : "TAXABLE"
      );
      gstRates.push(formatMoney(Math.max(0, Number(it.gstRate) || 0)));
      priceTypes.push(it.priceType === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE");
      sortOrders.push(i);
    }

    const [updatedSpaces] = await sql.transaction([
      sql`
        UPDATE billing_spaces
        SET
          customer_name = ${customerName},
          customer_phone = ${customerPhone},
          staff_id = ${safeStaffId},
          discount_type = ${discountType},
          discount_value = ${discountValue},
          payment_method = ${paymentMethod},
          updated_at = NOW()
        WHERE id = ${spaceId} AND account_id = ${accountId}
        RETURNING id;
      `,
      sql`
        DELETE FROM billing_space_items
        WHERE account_id = ${accountId}
          AND space_id = ${spaceId}
          AND EXISTS (
            SELECT 1 FROM billing_spaces WHERE id = ${spaceId} AND account_id = ${accountId}
          );
      `,
      sql`
        INSERT INTO billing_space_items (
          id, account_id, space_id, item_id, item_name, unit_price, quantity,
          unit_label, hsn_sac_code, tax_treatment, gst_rate, price_type, sort_order,
          created_at, updated_at
        )
        SELECT
          u.id,
          ${accountId},
          s.id,
          u.catalog_item_id,
          u.item_name,
          u.unit_price,
          u.quantity,
          u.unit_label,
          u.hsn_code,
          u.tax_treatment,
          u.gst_rate,
          u.price_type,
          u.sort_order,
          NOW(),
          NOW()
        FROM billing_spaces s
        CROSS JOIN unnest(
          ${rowIds}::varchar[],
          ${catalogItemIds}::varchar[],
          ${itemNames}::varchar[],
          ${unitPrices}::numeric[],
          ${quantities}::numeric[],
          ${unitLabels}::varchar[],
          ${hsnCodes}::varchar[],
          ${taxTreatments}::varchar[],
          ${gstRates}::numeric[],
          ${priceTypes}::varchar[],
          ${sortOrders}::integer[]
        ) AS u(
          id, catalog_item_id, item_name, unit_price, quantity,
          unit_label, hsn_code, tax_treatment, gst_rate, price_type, sort_order
        )
        WHERE s.id = ${spaceId} AND s.account_id = ${accountId};
      `,
    ]);

    if (updatedSpaces.length === 0) {
      return { success: false, error: "Billing space not found." };
    }

    revalidatePath("/app/billing");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("[SYNC_BILLING_SPACE_ERROR]", err?.message || err);
    return { success: false, error: err?.message || "Failed to save space draft." };
  }
}

export async function clearBillingSpaceAction(
  spaceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;
    const cleanSpaceId = spaceId?.trim();

    if (!cleanSpaceId) {
      return { success: false, error: "Invalid billing space." };
    }

    const [updatedSpaces] = await sql.transaction([
      sql`
        UPDATE billing_spaces
        SET
          customer_name = NULL,
          customer_phone = NULL,
          staff_id = NULL,
          discount_type = NULL,
          discount_value = 0,
          payment_method = 'CASH',
          updated_at = NOW()
        WHERE id = ${cleanSpaceId} AND account_id = ${accountId}
        RETURNING id;
      `,
      sql`
        DELETE FROM billing_space_items
        WHERE account_id = ${accountId}
          AND space_id = ${cleanSpaceId}
          AND EXISTS (
            SELECT 1 FROM billing_spaces WHERE id = ${cleanSpaceId} AND account_id = ${accountId}
          );
      `,
    ]);

    if (updatedSpaces.length === 0) {
      return { success: false, error: "Billing space not found." };
    }

    revalidatePath("/app/billing");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("[CLEAR_BILLING_SPACE_ERROR]", err?.message || err);
    return { success: false, error: err?.message || "Failed to clear billing space." };
  }
}
