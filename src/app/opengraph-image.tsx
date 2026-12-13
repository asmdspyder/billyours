import { createBillYoursOgImage, OG_IMAGE_SIZE } from "@/lib/og-image";

export const alt = "BillYours — Simple Billing & POS Software for Small Businesses";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return createBillYoursOgImage();
}
