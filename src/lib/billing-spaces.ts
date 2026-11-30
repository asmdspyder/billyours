import type { PriceType, TaxTreatment } from "@/lib/billing-calculations";

export const MAX_BILLING_SPACES = 8;
export const MAX_BILLING_SPACE_NAME_LENGTH = 40;

export interface BillingSpaceLine {
  tempId: string;
  itemId?: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  unitLabel?: string;
  taxTreatment: TaxTreatment;
  gstRate: number;
  priceType: PriceType;
  hsnSacCode?: string | null;
}

export interface BillingSpaceData {
  id: string;
  name: string;
  position: number;
  isDefault: boolean;
  customerName: string;
  customerPhone: string;
  staffId: string;
  discountType: "FIXED" | "PERCENTAGE" | null;
  discountValue: string;
  paymentMethod: "CASH" | "UPI" | "CARD" | "OTHER";
  items: BillingSpaceLine[];
}

export function getNextSpaceNumberName(existingSpaces: ReadonlyArray<{ name: string }>): string {
  if (existingSpaces.length === 0) return "1";
  const usedNames = new Set(existingSpaces.map((s) => s.name.trim().toLowerCase()));
  const startFrom = Math.max(2, existingSpaces.length + 1);
  for (let i = startFrom; i <= MAX_BILLING_SPACES; i++) {
    if (!usedNames.has(String(i))) {
      return String(i);
    }
  }
  for (let i = 2; i <= MAX_BILLING_SPACES; i++) {
    if (!usedNames.has(String(i))) {
      return String(i);
    }
  }
  return String(Math.min(existingSpaces.length + 1, MAX_BILLING_SPACES));
}
