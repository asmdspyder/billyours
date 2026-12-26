import type { Metadata, Viewport } from "next";
import { CANONICAL_SITE_URL, getCanonicalBaseUrl } from "@/lib/base-url";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_TITLE,
  DEFAULT_TWITTER_IMAGE,
  SITE_NAME,
} from "@/lib/seo";
import { brandFont } from "@/components/landing/fonts";
import { DeploymentUpdateGuard } from "@/components/deployment-update-guard";
import { MobileKeyboardGuard } from "@/components/mobile-keyboard-guard";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2563eb",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(getCanonicalBaseUrl()),
  applicationName: SITE_NAME,
  title: {
    default: DEFAULT_TITLE,
    template: "%s",
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    "BillYours",
    "billYours",
    "billyours.in",
    "billing software",
    "billing software India",
    "small business billing app",
    "POS software India",
    "invoicing app",
    "WhatsApp invoice",
    "WhatsApp bill generator",
    "thermal receipt printer",
    "58mm 80mm receipt printer",
    "GST billing software",
    "shop billing app",
  ],
  authors: [{ name: SITE_NAME, url: CANONICAL_SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "Business Software",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "default",
  },
  openGraph: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: CANONICAL_SITE_URL,
    siteName: SITE_NAME,
    type: "website",
    locale: "en_IN",
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_TWITTER_IMAGE],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? {
        verification: {
          google: process.env.GOOGLE_SITE_VERIFICATION,
        },
      }
    : {}),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-IN">
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png" />
        <link rel="icon" href="/icon-512.png" sizes="512x512" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
      </head>
      <body className={`${brandFont.variable} min-h-[100dvh] bg-slate-50 text-slate-900 antialiased`}>
        <DeploymentUpdateGuard />
        <MobileKeyboardGuard />
        {children}
      </body>
    </html>
  );
}
