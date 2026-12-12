import type { Metadata, Viewport } from "next";
import { getBaseUrl } from "@/lib/base-url";
import { brandFont } from "@/components/landing/fonts";
import { MobileKeyboardGuard } from "@/components/mobile-keyboard-guard";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2563eb",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(getBaseUrl()),
  applicationName: "BillYours",
  title: "BillYours — Simple Billing for Every Business",
  description:
    "Fast, lightweight billing application for small businesses in India. Create bills, print receipts, share on WhatsApp, and track sales without complicated software.",
  keywords: ["billing software", "invoicing app", "pos india", "receipt printer", "whatsapp invoice"],
  appleWebApp: {
    capable: true,
    title: "BillYours",
    statusBarStyle: "default",
  },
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
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png" />
        <link rel="icon" href="/icon-512.png" sizes="512x512" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
      </head>
      <body className={`${brandFont.variable} min-h-[100dvh] bg-slate-50 text-slate-900 antialiased`}>
        <MobileKeyboardGuard />
        {children}
      </body>
    </html>
  );
}
