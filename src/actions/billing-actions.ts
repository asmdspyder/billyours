"use server";

import crypto from "crypto";
import { sql } from "@/db";
import { rethrowIfNextControlFlow, requireActiveSubscription, requireBusinessAccount } from "@/lib/auth";
import { calculateBillTotals } from "@/lib/billing-calculations";
import { allocateNextBillNumber } from "@/lib/bill-sequence";
import { normalizePhone } from "@/lib/phone-utils";
import { createSharedBillLink, generateSecureToken, hashToken } from "@/lib/share-link";
import { normalizeAndValidateEmail } from "@/lib/email-validation";
import { getBillShareUrl } from "@/lib/base-url";
import { sendEmail } from "@/lib/mail";
import { buildBillReceiptEmail } from "@/lib/email-templates";
import { revalidatePath } from "next/cache";

export interface CompleteBillInput {
  items: {
    itemId?: string | null;
    name: string;
    unitPrice: number;
    quantity: number;
    unitLabel?: string;
    hsnSacCode?: string | null;
    taxTreatment?: "TAXABLE" | "EXEMPT" | "NIL_RATED" | "NON_GST" | null;
    gstRate?: number | null;
    priceType?: "INCLUSIVE" | "EXCLUSIVE" | null;
  }[];
  idempotencyKey?: string;
  spaceId?: string;
  customerName?: string;
  customerPhone?: string;
  customerState?: string;
  customerGstin?: string;
  placeOfSupplyState?: string;
  staffId?: string;
  staffName?: string;
  discountType?: "FIXED" | "PERCENTAGE" | null;
  discountValue?: number;
  taxEnabled?: boolean;
  taxRate?: number;
  taxInclusive?: boolean;
  taxLabel?: string;
  paymentStatus?: "PAID" | "UNPAID";
  paymentMethod?: "CASH" | "UPI" | "CARD" | "OTHER";
  notes?: string;
}

export interface CompleteBillResponse {
  success: boolean;
  error?: string;
  billId?: string;
  billNumber?: string;
  shareToken?: string;
  grandTotal?: string;
  isIdempotentReplay?: boolean;
}

export async function completeBillAction(input: CompleteBillInput): Promise<CompleteBillResponse> {
  let accountId: string = "";
  let payloadHash: string | null = null;

  try {
    const session = await requireActiveSubscription();
    const account = session.account;
    accountId = account.id;

    if (!input.items || input.items.length === 0) {
      return { success: false, error: "Cannot create an empty bill. Please add at least one item." };
    }

    // 1. Strict validation of all line items
    for (let i = 0; i < input.items.length; i++) {
      const it = input.items[i];
      if (!it.name || typeof it.name !== "string" || it.name.trim().length === 0) {
        return { success: false, error: `Item at position ${i + 1} has an empty or invalid name.` };
      }
      if (typeof it.unitPrice !== "number" || isNaN(it.unitPrice) || it.unitPrice < 0) {
        return { success: false, error: `Item "${it.name}" has an invalid unit price.` };
      }
      if (typeof it.quantity !== "number" || isNaN(it.quantity) || it.quantity <= 0) {
        return { success: false, error: `Item "${it.name}" has an invalid quantity (must be greater than 0).` };
      }
    }

    const cleanIdempotencyKey = input.idempotencyKey?.trim() || null;
    const cleanSpaceId = input.spaceId?.trim() || null;
    const rawPhone = input.customerPhone?.trim() || null;
    const normalizedPhone = normalizePhone(rawPhone);
    const customerState = input.customerState?.trim() || null;
    const customerGstin = input.customerGstin?.trim()?.toUpperCase() || null;

    // 2. Cryptographic payload fingerprint bound to idempotency key
    payloadHash = crypto
      .createHash("sha256")
      .update(
        JSON.stringify({
          accountId,
          items: input.items.map((it) => ({
            id: it.itemId || null,
            name: it.name.trim(),
            price: Number(it.unitPrice),
            qty: Number(it.quantity),
            tax: it.taxTreatment || "TAXABLE",
            rate: Number(it.gstRate || 0),
            priceType: it.priceType || "EXCLUSIVE",
          })),
          discountType: input.discountType || null,
          discountValue: Number(input.discountValue || 0),
          customerPhone: normalizedPhone || null,
          customerState: customerState || null,
          staffId: input.staffId || null,
        })
      )
      .digest("hex");

    // 3. Idempotency Check: Return existing bill if replay, or reject if payload mismatch
    if (cleanIdempotencyKey) {
      const existingBills = await sql`
        SELECT b.id, b.bill_number, b.grand_total, b.payload_hash
        FROM bills b
        WHERE b.account_id = ${accountId} AND b.idempotency_key = ${cleanIdempotencyKey}
        LIMIT 1;
      `;

      if (existingBills.length > 0) {
        const existing = existingBills[0];
        if (existing.payload_hash && existing.payload_hash !== payloadHash) {
          return {
            success: false,
            error: "Idempotency key conflict: This key was already used for a different checkout request.",
          };
        }
        return {
          success: true,
          billId: existing.id,
          billNumber: existing.bill_number,
          grandTotal: existing.grand_total,
          isIdempotentReplay: true,
        };
      }
    }

    const supplierState = account.state || "";
    const placeOfSupply = input.placeOfSupplyState?.trim() || input.customerState?.trim() || supplierState;

    // 4. Authoritative Recalculation on server using Decimal-safe Item-Level GST Engine
    const calc = calculateBillTotals({
      items: input.items.map((it) => ({
        itemId: it.itemId,
        name: it.name,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        unitLabel: it.unitLabel,
        hsnSacCode: it.hsnSacCode,
        taxTreatment: it.taxTreatment,
        gstRate: it.gstRate,
        priceType: it.priceType,
      })),
      discountType: input.discountType,
      discountValue: input.discountValue,
      supplierState,
      placeOfSupplyState: placeOfSupply,
      gstRegistrationType: account.gstRegistrationType,
      taxEnabled: input.taxEnabled,
      taxRate: input.taxRate,
      taxInclusive: input.taxInclusive,
      taxLabel: input.taxLabel,
    });

    // 5. Handle tenant-scoped customer linking or atomic upsert (race-free)
    let customerId: string | null = null;
    let customerNameSnapshot = input.customerName?.trim() || null;

    if (normalizedPhone) {
      const newCustId = "cst_" + crypto.randomBytes(8).toString("hex");
      const defaultName = customerNameSnapshot || "Customer";

      // Atomic upsert guarantees zero race conditions or duplicate customer creation
      const custRes = await sql`
        INSERT INTO customers (
          id, account_id, name, phone, normalized_phone, state, gstin, created_at, updated_at
        ) VALUES (
          ${newCustId}, ${accountId}, ${defaultName}, ${rawPhone}, ${normalizedPhone},
          ${customerState}, ${customerGstin}, NOW(), NOW()
        )
        ON CONFLICT (account_id, normalized_phone) WHERE archived_at IS NULL AND normalized_phone IS NOT NULL
        DO UPDATE SET
          name = CASE WHEN customers.name IN ('Customer', 'Walk-in Customer') THEN EXCLUDED.name ELSE customers.name END,
          state = COALESCE(EXCLUDED.state, customers.state),
          gstin = COALESCE(EXCLUDED.gstin, customers.gstin),
          updated_at = NOW()
        RETURNING id, name;
      `;

      if (custRes.length > 0) {
        customerId = custRes[0].id;
        if (!customerNameSnapshot) {
          customerNameSnapshot = custRes[0].name;
        }
      }
    }

    // 4. Verify catalog item ownership to strictly prevent cross-tenant catalog references
    const candidateItemIds = input.items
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

    // 5. Prepare arrays for unnest() batch insertion inside CTE
    const itemIds: string[] = [];
    const catalogItemIds: (string | null)[] = [];
    const itemNames: string[] = [];
    const unitPrices: string[] = [];
    const quantities: number[] = [];
    const lineSubtotals: string[] = [];
    const hsnCodes: (string | null)[] = [];
    const taxTreatments: string[] = [];
    const priceTypes: string[] = [];
    const gstRates: string[] = [];
    const taxableAmounts: string[] = [];
    const cgstRates: string[] = [];
    const cgstAmounts: string[] = [];
    const sgstRates: string[] = [];
    const sgstAmounts: string[] = [];
    const igstRates: string[] = [];
    const igstAmounts: string[] = [];
    const totalTaxes: string[] = [];
    const lineTotals: string[] = [];

    for (let i = 0; i < input.items.length; i++) {
      const raw = input.items[i];
      const processed = calc.items[i];

      itemIds.push("bli_" + crypto.randomBytes(8).toString("hex"));
      const safeItemId = raw.itemId && validItemIds.has(raw.itemId) ? raw.itemId : null;
      catalogItemIds.push(safeItemId);
      itemNames.push(raw.name.trim());
      unitPrices.push(processed.unitPrice);
      quantities.push(Number(processed.quantity));
      lineSubtotals.push(processed.grossSubtotal);
      hsnCodes.push(processed.hsnSacCode || null);
      taxTreatments.push(processed.taxTreatment);
      priceTypes.push(processed.priceType);
      gstRates.push(processed.gstRate);
      taxableAmounts.push(processed.taxableAmount);
      cgstRates.push(processed.cgstRate);
      cgstAmounts.push(processed.cgstAmount);
      sgstRates.push(processed.sgstRate);
      sgstAmounts.push(processed.sgstAmount);
      igstRates.push(processed.igstRate);
      igstAmounts.push(processed.igstAmount);
      totalTaxes.push(processed.totalTax);
      lineTotals.push(processed.lineTotal);
    }

    // Explicit cardinality check: Validate that all 19 arrays have the exact same length as input.items
    const expectedCount = input.items.length;
    const unnestArrays = [
      itemIds, catalogItemIds, itemNames, unitPrices, quantities, lineSubtotals,
      hsnCodes, taxTreatments, priceTypes, gstRates, taxableAmounts,
      cgstRates, cgstAmounts, sgstRates, sgstAmounts, igstRates, igstAmounts,
      totalTaxes, lineTotals
    ];
    for (const arr of unnestArrays) {
      if (arr.length !== expectedCount) {
        throw new Error(`[MULTI_ARRAY_UNNEST_CARDINALITY_ERROR] Expected ${expectedCount} elements in unnest array, but found ${arr.length}. Aborting checkout.`);
      }
    }

    // 6. Setup IDs and tokens for the single atomic write operation
    const billId = "bil_" + crypto.randomBytes(8).toString("hex");
    const seqId = "seq_" + crypto.randomBytes(8).toString("hex");
    const linkId = "shl_" + crypto.randomBytes(8).toString("hex");
    const shareToken = generateSecureToken();
    const tokenHash = hashToken(shareToken);
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

    const currentYear = new Date().getFullYear();
    const prefix = (account.invoicePrefix || "BY").trim().toUpperCase();
    const staffNameSnapshot = input.staffName?.trim() || session.user.name || "Owner";
    const paymentStatus = "PAID";
    const paymentMethod = input.paymentMethod || "CASH";
    const amountPaid = calc.grandTotal;
    const taxLabel = input.taxLabel?.trim() || account.defaultTaxLabel || "GST";

    // 7. Execute sequence allocation, bill insert, line items insert, share link, and optional space reset atomically
    const checkoutQuery = sql`
      WITH next_seq AS (
        INSERT INTO bill_sequences (id, account_id, year, current_number, updated_at)
        VALUES (${seqId}, ${accountId}, ${currentYear}, 1, NOW())
        ON CONFLICT (account_id, year)
        DO UPDATE SET
          current_number = bill_sequences.current_number + 1,
          updated_at = NOW()
        RETURNING current_number
      ),
      inserted_bill AS (
        INSERT INTO bills (
          id, account_id, bill_number, idempotency_key, payload_hash, customer_id, customer_name_snapshot, customer_phone_snapshot,
          staff_id, staff_name_snapshot,
          subtotal, discount_type, discount_value, discount_amount, tax_enabled, tax_label,
          tax_rate, tax_inclusive, taxable_amount, tax_amount,
          place_of_supply_state, is_inter_state, total_cgst, total_sgst, total_igst, total_tax, round_off,
          grand_total, payment_status, payment_method, amount_paid, status, notes,
          completed_at, created_by_user_id, created_at, updated_at
        )
        SELECT
          ${billId},
          ${accountId},
          ${prefix} || '-' || ${currentYear} || '-' || LPAD(next_seq.current_number::text, 6, '0'),
          ${cleanIdempotencyKey},
          ${payloadHash},
          ${customerId},
          ${customerNameSnapshot},
          ${normalizedPhone},
          ${input.staffId || null},
          ${staffNameSnapshot},
          ${calc.subtotal},
          ${calc.discountType},
          ${calc.discountValue},
          ${calc.discountAmount},
          ${calc.taxEnabled},
          ${taxLabel},
          ${calc.taxRate},
          ${calc.taxInclusive},
          ${calc.taxableAmount},
          ${calc.totalTax},
          ${placeOfSupply || null},
          ${calc.isInterState},
          ${calc.totalCgst},
          ${calc.totalSgst},
          ${calc.totalIgst},
          ${calc.totalTax},
          ${calc.roundOff},
          ${calc.grandTotal},
          ${paymentStatus},
          ${paymentMethod},
          ${amountPaid},
          'COMPLETED',
          ${input.notes?.trim() || null},
          NOW(),
          ${session.user.id},
          NOW(),
          NOW()
        FROM next_seq
        RETURNING id, bill_number
      ),
      inserted_items AS (
        INSERT INTO bill_items (
          id, account_id, bill_id, item_id, item_name_snapshot, unit_price, quantity, line_subtotal,
          hsn_sac_code, tax_treatment, price_type, gst_rate, taxable_amount,
          cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount, total_tax, line_total, created_at
        )
        SELECT
          u.id,
          ${accountId},
          b.id,
          u.catalog_item_id,
          u.item_name,
          u.unit_price,
          u.quantity,
          u.line_subtotal,
          u.hsn_code,
          u.tax_treatment,
          u.price_type,
          u.gst_rate,
          u.taxable_amount,
          u.cgst_rate,
          u.cgst_amount,
          u.sgst_rate,
          u.sgst_amount,
          u.igst_rate,
          u.igst_amount,
          u.total_tax,
          u.line_total,
          NOW()
        FROM inserted_bill b
        CROSS JOIN unnest(
          ${itemIds}::varchar[],
          ${catalogItemIds}::varchar[],
          ${itemNames}::varchar[],
          ${unitPrices}::numeric[],
          ${quantities}::numeric[],
          ${lineSubtotals}::numeric[],
          ${hsnCodes}::varchar[],
          ${taxTreatments}::varchar[],
          ${priceTypes}::varchar[],
          ${gstRates}::numeric[],
          ${taxableAmounts}::numeric[],
          ${cgstRates}::numeric[],
          ${cgstAmounts}::numeric[],
          ${sgstRates}::numeric[],
          ${sgstAmounts}::numeric[],
          ${igstRates}::numeric[],
          ${igstAmounts}::numeric[],
          ${totalTaxes}::numeric[],
          ${lineTotals}::numeric[]
        ) AS u(
          id, catalog_item_id, item_name, unit_price, quantity, line_subtotal,
          hsn_code, tax_treatment, price_type, gst_rate, taxable_amount,
          cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount, total_tax, line_total
        )
        RETURNING id
      ),
      inserted_link AS (
        INSERT INTO shared_bill_links (
          id, bill_id, token_hash, expires_at, created_at
        )
        SELECT
          ${linkId},
          b.id,
          ${tokenHash},
          ${expiresAt}::timestamptz,
          NOW()
        FROM inserted_bill b
        RETURNING id
      ),
      reset_space AS (
        UPDATE billing_spaces
        SET
          customer_name = NULL,
          customer_phone = NULL,
          staff_id = NULL,
          discount_type = NULL,
          discount_value = 0,
          payment_method = 'CASH',
          updated_at = NOW()
        WHERE id = ${cleanSpaceId}
          AND account_id = ${accountId}
          AND EXISTS (SELECT 1 FROM inserted_bill)
      )
      SELECT id, bill_number FROM inserted_bill;
    `;

    const createdBills = cleanSpaceId
      ? (
          await sql.transaction([
            checkoutQuery,
            sql`
              DELETE FROM billing_space_items
              WHERE account_id = ${accountId}
                AND space_id = ${cleanSpaceId}
                AND EXISTS (
                  SELECT 1 FROM billing_spaces WHERE id = ${cleanSpaceId} AND account_id = ${accountId}
                );
            `,
          ])
        )[0]
      : await checkoutQuery;

    if (!createdBills || createdBills.length === 0) {
      throw new Error("Failed to insert invoice record atomically.");
    }

    const createdBill = createdBills[0];

    // 8. Revalidate paths outside of the database write
    revalidatePath("/app/bills");
    revalidatePath("/app/billing");
    revalidatePath("/app/dashboard");
    revalidatePath("/app/staff");

    return {
      success: true,
      billId: createdBill.id,
      billNumber: createdBill.bill_number,
      shareToken,
      grandTotal: calc.grandTotal,
    };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    // 9. Concurrency race handler: If two simultaneous requests pass the initial check,
    // the database unique constraint idx_bills_account_idempotency catches the second one.
    if (err.code === "23505" && err.constraint === "idx_bills_account_idempotency" && input.idempotencyKey) {
      const existing = await sql`
        SELECT b.id, b.bill_number, b.grand_total, b.payload_hash
        FROM bills b
        WHERE b.account_id = ${accountId} AND b.idempotency_key = ${input.idempotencyKey}
        LIMIT 1;
      `;
      if (existing.length > 0) {
        if (existing[0].payload_hash && existing[0].payload_hash !== payloadHash) {
          return {
            success: false,
            error: "Idempotency key conflict: This key was already used for a different bill payload.",
          };
        }
        return {
          success: true,
          billId: existing[0].id,
          billNumber: existing[0].bill_number,
          grandTotal: existing[0].grand_total,
          isIdempotentReplay: true,
        };
      }
    }

    console.error("[ATOMIC_BILL_ERROR]", err?.message || err);
    return { success: false, error: err.message || "Failed to complete bill. Please try again." };
  }
}

export async function cancelBillAction(
  billId: string,
  cancellationReason: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;

    if (!cancellationReason || cancellationReason.trim().length < 3) {
      return { success: false, error: "A valid cancellation reason is required." };
    }

    // Scoped update ensuring only tenant's bill can be cancelled
    const result = await sql`
      UPDATE bills
      SET
        status = 'CANCELLED',
        cancelled_at = NOW(),
        cancellation_reason = ${cancellationReason.trim()},
        updated_at = NOW()
      WHERE id = ${billId}
        AND account_id = ${accountId}
        AND status = 'COMPLETED'
      RETURNING id, bill_number;
    `;

    if (result.length === 0) {
      return { success: false, error: "Bill not found or already cancelled." };
    }

    revalidatePath(`/app/bills/${billId}`);
    revalidatePath("/app/bills");
    revalidatePath("/app/dashboard");

    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("Cancel bill error:", err);
    return { success: false, error: err.message || "Failed to cancel bill." };
  }
}

/**
 * Soft delete bill from bills history (marks status as CANCELLED)
 */
export async function deleteBillAction(
  billId: string,
  reason: string = "Deleted by user"
): Promise<{ success: boolean; error?: string }> {
  return cancelBillAction(billId, reason || "Deleted by user");
}

export async function lookupCustomerPhoneAction(phone: string): Promise<{
  found: boolean;
  customer?: { id: string; name: string; phone: string };
}> {
  try {
    const session = await requireBusinessAccount();
    const normalized = normalizePhone(phone);
    if (!normalized) return { found: false };

    const customers = await sql`
      SELECT id, name, phone FROM customers
      WHERE account_id = ${session.account.id}
        AND (normalized_phone = ${normalized} OR phone = ${phone.trim()})
        AND archived_at IS NULL
      LIMIT 1;
    `;

    if (customers.length > 0) {
      return {
        found: true,
        customer: {
          id: customers[0].id,
          name: customers[0].name,
          phone: customers[0].phone || normalized,
        },
      };
    }

    return { found: false };
  } catch (err) {
    rethrowIfNextControlFlow(err);
    return { found: false };
  }
}

export async function prepareBillWhatsAppShareAction(
  billId: string,
  customerName: string,
  customerPhone: string
): Promise<{ success: boolean; error?: string; customerName?: string; customerPhone?: string; shareToken?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;
    const name = customerName.trim();
    const normalizedPhone = normalizePhone(customerPhone);
    const whatsappNumber = normalizedPhone?.replace(/\D/g, "") || "";

    if (!name || name.length > 255) {
      return { success: false, error: "Enter a customer name (up to 255 characters)." };
    }
    if (!normalizedPhone || !/^[1-9]\d{6,14}$/.test(whatsappNumber)) {
      return { success: false, error: "Enter a valid phone number with its country code." };
    }

    const customerId = "cst_" + crypto.randomBytes(8).toString("hex");
    const linkId = "shl_" + crypto.randomBytes(8).toString("hex");
    const shareToken = generateSecureToken();
    const tokenHash = hashToken(shareToken);
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

    const result = await sql`
      WITH bill_scope AS (
        SELECT id FROM bills
        WHERE id = ${billId} AND account_id = ${accountId}
      ),
      customer_upsert AS (
        INSERT INTO customers (
          id, account_id, name, phone, normalized_phone, created_at, updated_at
        )
        SELECT
          ${customerId}, ${accountId}, ${name}, ${normalizedPhone}, ${normalizedPhone}, NOW(), NOW()
        FROM bill_scope
        ON CONFLICT (account_id, normalized_phone)
          WHERE archived_at IS NULL AND normalized_phone IS NOT NULL
        DO UPDATE SET
          name = EXCLUDED.name,
          phone = EXCLUDED.phone,
          updated_at = NOW()
        RETURNING id, name, phone
      ),
      updated_bill AS (
        UPDATE bills b
        SET
          customer_id = c.id,
          customer_name_snapshot = c.name,
          customer_phone_snapshot = c.phone,
          updated_at = NOW()
        FROM customer_upsert c
        WHERE b.id = ${billId} AND b.account_id = ${accountId}
        RETURNING b.id
      ),
      inserted_link AS (
        INSERT INTO shared_bill_links (id, bill_id, token_hash, expires_at, created_at)
        SELECT ${linkId}, b.id, ${tokenHash}, ${expiresAt}::timestamptz, NOW()
        FROM updated_bill b
        RETURNING bill_id
      )
      SELECT c.name, c.phone
      FROM customer_upsert c
      JOIN inserted_link l ON TRUE;
    `;

    if (result.length === 0) {
      return { success: false, error: "Bill not found or unavailable for sharing." };
    }

    revalidatePath(`/app/bills/${billId}`);
    revalidatePath("/app/bills");
    revalidatePath("/app/customers");

    return {
      success: true,
      customerName: result[0].name,
      customerPhone: result[0].phone,
      shareToken,
    };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("Prepare bill WhatsApp share error:", err);
    return { success: false, error: err.message || "Failed to prepare bill sharing." };
  }
}

export async function emailBillReceiptAction(input: {
  billId: string;
  recipientEmail: string;
  shareToken?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireActiveSubscription();
    const accountId = session.account.id;

    const emailCheck = normalizeAndValidateEmail(input.recipientEmail);
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error || "Please enter a valid customer email." };
    }
    const recipientEmail = emailCheck.email;

    const billRows = await sql`
      SELECT
        b.id,
        b.bill_number,
        b.customer_id,
        b.customer_name_snapshot,
        c.name AS linked_customer_name,
        b.subtotal,
        b.discount_amount,
        b.tax_enabled,
        b.tax_label,
        b.tax_amount,
        b.grand_total,
        b.payment_status,
        b.payment_method,
        b.completed_at,
        ba.business_name,
        ba.business_phone,
        ba.business_email,
        ba.address AS business_address,
        ba.gstin AS business_gstin
      FROM bills b
      JOIN business_accounts ba ON ba.id = b.account_id
      LEFT JOIN customers c ON c.id = b.customer_id AND c.account_id = b.account_id
      WHERE b.id = ${input.billId}
        AND b.account_id = ${accountId}
      LIMIT 1;
    `;

    if (billRows.length === 0) {
      return { success: false, error: "Bill not found." };
    }

    const bill = billRows[0];
    const itemRows = await sql`
      SELECT
        item_name_snapshot,
        unit_price,
        quantity,
        COALESCE(line_total, line_subtotal) AS line_total
      FROM bill_items
      WHERE bill_id = ${input.billId}
        AND account_id = ${accountId}
      ORDER BY created_at ASC;
    `;

    let token = input.shareToken?.trim() || "";
    if (!token) {
      const link = await createSharedBillLink(input.billId);
      token = link.token;
    }

    const shareUrl = getBillShareUrl(token, String(bill.bill_number));
    const customerName =
      bill.customer_name_snapshot &&
      !["Customer", "Walk-in Customer"].includes(String(bill.customer_name_snapshot))
        ? String(bill.customer_name_snapshot)
        : String(bill.linked_customer_name || bill.customer_name_snapshot || "Valued Customer");

    const completedAt = new Date(bill.completed_at).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });

    const mailContent = buildBillReceiptEmail({
      businessName: String(bill.business_name || session.account.businessName),
      businessPhone: bill.business_phone ? String(bill.business_phone) : null,
      businessAddress: bill.business_address ? String(bill.business_address) : null,
      businessGstin: bill.business_gstin ? String(bill.business_gstin) : null,
      billNumber: String(bill.bill_number),
      completedAt,
      customerName,
      paymentMethod: String(bill.payment_method || "CASH"),
      paymentStatus: String(bill.payment_status || "PAID"),
      subtotal: Number(bill.subtotal).toFixed(2),
      discountAmount: Number(bill.discount_amount || 0).toFixed(2),
      taxEnabled: Boolean(bill.tax_enabled),
      taxLabel: String(bill.tax_label || "GST"),
      taxAmount: Number(bill.tax_amount || 0).toFixed(2),
      grandTotal: Number(bill.grand_total).toFixed(2),
      shareUrl,
      items: (itemRows as any[]).map((it) => ({
        name: String(it.item_name_snapshot),
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price).toFixed(2),
        lineTotal: Number(it.line_total).toFixed(2),
      })),
    });

    const mailResult = await sendEmail({
      to: recipientEmail,
      subject: mailContent.subject,
      html: mailContent.html,
      text: mailContent.text,
      fromName: `${String(bill.business_name || session.account.businessName)} via BillYours`,
      replyTo: bill.business_email ? String(bill.business_email) : undefined,
    });

    if (!mailResult.sent) {
      return {
        success: false,
        error: mailResult.error || "Failed to send email receipt. Please try again.",
      };
    }

    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    console.error("Email bill receipt error:", err);
    return { success: false, error: err.message || "Failed to email receipt." };
  }
}
