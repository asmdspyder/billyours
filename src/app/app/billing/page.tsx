import crypto from "crypto";
import { requireBusinessAccount, checkSubscriptionStatus } from "@/lib/auth";
import { sql } from "@/db";
import { BillingWorkspace } from "@/components/billing/billing-workspace";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import type { BillingSpaceData, BillingSpaceLine } from "@/lib/billing-spaces";
import type { PriceType, TaxTreatment } from "@/lib/billing-calculations";

export const metadata = {
  title: "New Bill — BillYours",
};

export default async function BillingPage() {
  const session = await requireBusinessAccount();
  const subStatus = checkSubscriptionStatus(session.account);

  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <SubscriptionExpiredScreen
        businessName={session.account.businessName}
        ownerName={session.user.name}
        accountId={session.account.id}
      />
    );
  }

  const accountId = session.account.id;

  // Fetch catalog items, staff, categories, billing spaces, and pending space items concurrently
  const [activeItems, activeStaff, distinctCategories, rawSpaces, rawSpaceItems] = await Promise.all([
    sql`
      SELECT id, name, category, unit_label, unit_price, tax_treatment, gst_rate, price_type, hsn_sac_code
      FROM items
      WHERE account_id = ${accountId} AND is_active = true AND archived_at IS NULL
      ORDER BY name ASC
      LIMIT 500;
    `,
    sql`
      SELECT id, name, is_default
      FROM staff_members
      WHERE account_id = ${accountId} AND is_active = true
      ORDER BY is_default DESC, name ASC;
    `,
    sql`
      SELECT DISTINCT category
      FROM items
      WHERE account_id = ${accountId} AND is_active = true AND archived_at IS NULL AND category IS NOT NULL
      ORDER BY category ASC;
    `,
    sql`
      SELECT
        id, name, position, is_default,
        customer_name, customer_phone, staff_id,
        discount_type, discount_value, payment_method
      FROM billing_spaces
      WHERE account_id = ${accountId}
      ORDER BY is_default DESC, position ASC, created_at ASC;
    `,
    sql`
      SELECT
        id, space_id, item_id, item_name, unit_price, quantity,
        unit_label, hsn_sac_code, tax_treatment, gst_rate, price_type
      FROM billing_space_items
      WHERE account_id = ${accountId}
      ORDER BY sort_order ASC, created_at ASC;
    `,
  ]);

  let spaceRows = rawSpaces;
  if (spaceRows.length === 0) {
    const defaultSpaceId = "spc_" + crypto.randomBytes(8).toString("hex");
    await sql`
      INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
      VALUES (${defaultSpaceId}, ${accountId}, '1', 1, true, NOW(), NOW())
      ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
    `;
    spaceRows = await sql`
      SELECT
        id, name, position, is_default,
        customer_name, customer_phone, staff_id,
        discount_type, discount_value, payment_method
      FROM billing_spaces
      WHERE account_id = ${accountId}
      ORDER BY is_default DESC, position ASC, created_at ASC;
    `;
  }

  const activeItemIds = new Set(activeItems.map((it: any) => it.id as string));
  const itemsBySpace = new Map<string, BillingSpaceLine[]>();

  for (const row of rawSpaceItems as any[]) {
    const list = itemsBySpace.get(row.space_id) || [];
    list.push({
      tempId: row.id,
      itemId: row.item_id && activeItemIds.has(row.item_id) ? row.item_id : null,
      name: row.item_name,
      unitPrice: Number(row.unit_price),
      quantity: Number(row.quantity),
      unitLabel: row.unit_label || undefined,
      taxTreatment: (row.tax_treatment || "TAXABLE") as TaxTreatment,
      gstRate: Number(row.gst_rate || 0),
      priceType: (row.price_type || "EXCLUSIVE") as PriceType,
      hsnSacCode: row.hsn_sac_code || null,
    });
    itemsBySpace.set(row.space_id, list);
  }

  const initialSpaces: BillingSpaceData[] = (spaceRows as any[]).map((sp) => ({
    id: sp.id,
    name: sp.name,
    position: Number(sp.position),
    isDefault: Boolean(sp.is_default),
    customerName: sp.customer_name || "",
    customerPhone: sp.customer_phone || "",
    staffId: sp.staff_id || "",
    discountType: (sp.discount_type || null) as "FIXED" | "PERCENTAGE" | null,
    discountValue: sp.discount_value !== null ? String(Number(sp.discount_value)) : "0",
    paymentMethod: (sp.payment_method || "CASH") as "CASH" | "UPI" | "CARD" | "OTHER",
    items: itemsBySpace.get(sp.id) || [],
  }));

  const categories = distinctCategories.map((c: any) => c.category).filter(Boolean) as string[];

  return (
    <BillingWorkspace
      business={session.account}
      initialItems={activeItems.map((it) => ({
        id: it.id,
        name: it.name,
        category: it.category || null,
        unitLabel: it.unit_label || "",
        unitPrice: Number(it.unit_price),
        taxTreatment: (it.tax_treatment || "TAXABLE") as "TAXABLE" | "EXEMPT" | "NIL_RATED" | "NON_GST",
        gstRate: Number(it.gst_rate || 0),
        priceType: (it.price_type || "EXCLUSIVE") as "EXCLUSIVE" | "INCLUSIVE",
        hsnSacCode: it.hsn_sac_code || null,
      }))}
      categories={categories}
      staffList={activeStaff.map((s: any) => ({
        id: s.id,
        name: s.name,
        isDefault: Boolean(s.is_default),
      }))}
      initialSpaces={initialSpaces}
      serverRenderedAt={Date.now()}
    />
  );
}
