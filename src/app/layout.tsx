import type { Metadata, Viewport } from "next";
import { getBaseUrl } from "@/lib/base-url";
import { brandFont } from "@/components/landing/fonts";
import { MobileKeyboardGuard } from "@/components/mobile-keyboard-guard";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(getBaseUrl()),
  title: "BillYours — Simple Billing for Every Business",
  description:
    "Fast, lightweight billing application for small businesses in India. Create bills, print receipts, share on WhatsApp, and track sales without complicated software.",
  keywords: ["billing software", "invoicing app", "pos india", "receipt printer", "whatsapp invoice"],
  openGraph: {
    title: "BillYours — Simple Billing for Every Business",
    description: "Add items. Create a bill. Print or share it. Track your sales.",
    type: "website",
    locale: "en_IN",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${brandFont.variable} min-h-[100dvh] bg-slate-50 text-slate-900 antialiased`}>
        <MobileKeyboardGuard />
        {children}
      </body>
    </html>
  );
}
