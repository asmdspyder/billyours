const AUTO_RELOAD_STORAGE_KEY = "billyours_skew_reload_at";
const AUTO_RELOAD_COOLDOWN_MS = 15_000;

const SKEW_ERROR_PATTERNS = [
  "chunkloaderror",
  "loading chunk",
  "loading css chunk",
  "failed to fetch dynamically imported module",
  "importing a module script failed",
  "failed to find server action",
  "an unexpected response was received from the server",
];

export function extractErrorMessage(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return String(err);
}

/**
 * Returns true when an error indicates the open tab/PWA is running an older
 * Next.js/Vercel deployment bundle whose chunks or Server Actions no longer match.
 */
export function isDeploymentSkewError(err: unknown): boolean {
  const msg = extractErrorMessage(err).toLowerCase();
  if (!msg) return false;
  return SKEW_ERROR_PATTERNS.some((pattern) => msg.includes(pattern));
}

export function recentlyAutoReloaded(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = sessionStorage.getItem(AUTO_RELOAD_STORAGE_KEY);
    if (!raw) return false;
    const elapsed = Date.now() - Number(raw);
    return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < AUTO_RELOAD_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/**
 * Reloads the page at most once per cooldown window to recover cleanly from a
 * stale deployment without ever causing an infinite reload loop.
 */
export function triggerSafeAutoReload(targetUrl?: string): boolean {
  if (typeof window === "undefined" || recentlyAutoReloaded()) {
    return false;
  }
  try {
    sessionStorage.setItem(AUTO_RELOAD_STORAGE_KEY, String(Date.now()));
  } catch {}

  if (targetUrl) {
    window.location.assign(targetUrl);
  } else {
    window.location.reload();
  }
  return true;
}
