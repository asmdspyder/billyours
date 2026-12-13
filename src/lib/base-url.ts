/**
 * Canonical production domain for SEO metadata, sitemaps, structured data, and robots.txt.
 */
export const CANONICAL_SITE_URL = "https://billyours.in";

/**
 * Returns the canonical public site origin used for SEO tags (`metadataBase`,
 * canonical URLs, `sitemap.xml`, `robots.txt`, and JSON-LD structured data).
 * Never emits `localhost` or ephemeral preview URLs unless explicitly overridden
 * via `NEXT_PUBLIC_SITE_URL` or a non-local `NEXT_PUBLIC_APP_URL` / `APP_URL`.
 */
export function getCanonicalBaseUrl(): string {
  const explicitSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (explicitSiteUrl) {
    return explicitSiteUrl.startsWith("http") ? explicitSiteUrl : `https://${explicitSiteUrl}`;
  }

  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL)?.trim().replace(/\/+$/, "");
  if (
    envUrl &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(envUrl) &&
    !/\.vercel\.app$/i.test(envUrl)
  ) {
    return envUrl.startsWith("http") ? envUrl : `https://${envUrl}`;
  }

  return CANONICAL_SITE_URL;
}

/**
 * Automatically resolves the application's runtime base URL across:
 * 1. Active browser window (window.location.origin) — automatically adapts to ANY domain, port, or custom domain
 * 2. Explicit environment variables (NEXT_PUBLIC_APP_URL, APP_URL)
 * 3. Vercel deployment variables (VERCEL_PROJECT_PRODUCTION_URL, VERCEL_URL)
 * 4. Hosted fallback: https://billyours.in
 */
export function getBaseUrl(): string {
  // 1. Client-side browser: always returns the active current domain/host
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }

  // 2. Custom domain environment variables if specified
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (envUrl) {
    const trimmed = envUrl.trim().replace(/\/+$/, "");
    return trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  }

  // 3. Vercel automatic system deployment variables
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelUrl) {
    const trimmed = vercelUrl.trim().replace(/\/+$/, "");
    return trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  }

  // 4. Default hosted domain
  return CANONICAL_SITE_URL;
}

export function getBillShareUrl(token: string, billNumber?: string): string {
  if (billNumber) {
    return `${getBaseUrl()}/b/${encodeURIComponent(billNumber)}?t=${encodeURIComponent(token)}`;
  }
  return `${getBaseUrl()}/b/${token}`;
}
