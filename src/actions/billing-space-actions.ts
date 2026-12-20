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
import {
  syncBillingSpaceDraftForAccount,
  type SyncBillingSpaceDraftInput,
  type SyncSpaceItemInput,
} from "@/lib/billing-space-sync";

export type { SyncSpaceItemInput, SyncBillingSpaceDraftInput };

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
    return await syncBillingSpaceDraftForAccount(session.account.id, input);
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
