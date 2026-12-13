import type { Metadata } from "next";
import { CANONICAL_SITE_URL } from "./base-url";

export const SITE_NAME = "BillYours";
export const DEFAULT_TITLE = "BillYours — Simple Billing & POS Software for Small Businesses";
export const DEFAULT_DESCRIPTION =
  "BillYours (billyours.in) is a fast, lightweight billing and POS app for small businesses in India. Create bills in 10 seconds, print 58mm/80mm or A4 receipts, share on WhatsApp, and track daily sales.";

export const DEFAULT_OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: DEFAULT_TITLE,
};

export const DEFAULT_TWITTER_IMAGE = {
  url: "/twitter-image",
  width: 1200,
  height: 630,
  alt: DEFAULT_TITLE,
};

export function createPublicPageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      type: "website",
      locale: "en_IN",
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [DEFAULT_TWITTER_IMAGE],
    },
  };
}

export { CANONICAL_SITE_URL };
