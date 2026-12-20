import crypto from "crypto";
import { sql } from "@/db";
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

/**
 * Persists a billing space's customer metadata and draft line items in a single
 * atomic database transaction (validating staff_id and item_id ownership inline
 * in SQL so no extra pre-flight round-trips are needed).
 */
export async function syncBillingSpaceDraftForAccount(
  accountId: string,
  input: SyncBillingSpaceDraftInput
): Promise<{ success: boolean; error?: string }> {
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
  const rawStaffId = input.staffId?.trim() || null;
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

  if (cleanItems.length === 0) {
    const [updatedSpaces] = await sql.transaction([
      sql`
        UPDATE billing_spaces
        SET
          customer_name = ${customerName},
          customer_phone = ${customerPhone},
          staff_id = (
            SELECT s.id
            FROM staff_members s
            WHERE s.id = ${rawStaffId} AND s.account_id = ${accountId}
            LIMIT 1
          ),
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
    catalogItemIds.push(it.itemId && it.itemId.trim() ? it.itemId.trim() : null);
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
        staff_id = (
          SELECT s.id
          FROM staff_members s
          WHERE s.id = ${rawStaffId} AND s.account_id = ${accountId}
          LIMIT 1
        ),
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
        cat.id,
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
      LEFT JOIN items cat ON cat.id = u.catalog_item_id AND cat.account_id = ${accountId}
      WHERE s.id = ${spaceId} AND s.account_id = ${accountId};
    `,
  ]);

  if (updatedSpaces.length === 0) {
    return { success: false, error: "Billing space not found." };
  }

  return { success: true };
}
