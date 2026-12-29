export interface ResolvedLink {
  display: string;
  href: string | null;
}

const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript|file):/i;
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const SOCIAL_HOST_RE =
  /^(?:https?:\/\/)?(?:www\.|m\.|mbasic\.|l\.|mobile\.)?(?:instagram\.com|instagr\.am|ig\.me|facebook\.com|fb\.com|fb\.me|m\.me)(?:\/|$|\?|#)/i;

const IG_RESERVED_SEGMENTS = new Set([
  "p",
  "reel",
  "reels",
  "stories",
  "tv",
  "explore",
  "accounts",
  "share",
  "direct",
  "ar",
  "oauth",
]);

const FB_RESERVED_SEGMENTS = new Set([
  "profile.php",
  "share",
  "sharer",
  "sharer.php",
  "watch",
  "reel",
  "reels",
  "stories",
  "events",
  "marketplace",
  "people",
  "photo",
  "photo.php",
  "permalink.php",
  "story.php",
  "login",
  "help",
]);

/**
 * Normalizes an arbitrary external URL (e.g. website or Google Review link),
 * prepending `https://` when omitted and rejecting non-http(s) schemes.
 */
export function normalizeExternalUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (HAS_SCHEME_RE.test(candidate)) {
    if (!/^https?:\/\//i.test(candidate)) {
      return null;
    }
  } else {
    candidate = `https://${candidate.replace(/^\/+/, "")}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Formats a business website for display without `https://` while returning a clickable URL.
 */
export function resolveWebsiteLink(raw?: string | null): ResolvedLink | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const href = normalizeExternalUrl(trimmed);
  const display = trimmed.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || trimmed;
  return { display, href };
}

function extractSocialHandle(platform: "instagram" | "facebook", parsed: URL): string {
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return platform === "instagram" ? "Instagram" : "Facebook";
  }

  const firstRaw = decodeURIComponent(segments[0]);
  const firstLower = firstRaw.toLowerCase();

  if (platform === "instagram") {
    if (firstLower === "_u" && segments[1]) {
      const handle = decodeURIComponent(segments[1]).replace(/^@+/, "");
      return handle ? `@${handle}` : "Instagram";
    }
    if (IG_RESERVED_SEGMENTS.has(firstLower)) {
      return "Instagram";
    }
    const handle = firstRaw.replace(/^@+/, "");
    return handle ? `@${handle}` : "Instagram";
  }

  if (FB_RESERVED_SEGMENTS.has(firstLower)) {
    return "Facebook";
  }

  if ((firstLower === "pages" || firstLower === "pg" || firstLower === "groups") && segments[1]) {
    const slug = decodeURIComponent(segments[1]).replace(/^@+/, "");
    if (slug && !/^\d+$/.test(slug)) {
      return `@${slug}`;
    }
    return "Facebook";
  }

  const handle = firstRaw.replace(/^@+/, "");
  return handle ? `@${handle}` : "Facebook";
}

/**
 * Accepts `@handle`, `handle`, `domain/handle`, or full `https://...` social URLs.
 * Always returns a clickable `https://...` `href` and a clean `@handle`/label `display`
 * without exposing `https://` on printed or digital bills.
 */
export function resolveSocialLink(
  platform: "instagram" | "facebook",
  raw?: string | null
): ResolvedLink | null {
  const trimmed = raw?.trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) {
    return null;
  }

  const baseHost = platform === "instagram" ? "https://www.instagram.com" : "https://www.facebook.com";
  const fallbackLabel = platform === "instagram" ? "Instagram" : "Facebook";

  if (/^https?:\/\//i.test(trimmed) || SOCIAL_HOST_RE.test(trimmed)) {
    const normalizedInput = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed.replace(/^\/+/, "")}`;
    try {
      const parsed = new URL(normalizedInput);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return null;
      }

      if (platform === "instagram" && parsed.pathname.startsWith("/@")) {
        parsed.pathname = `/${parsed.pathname.slice(2)}`;
      }
      if (parsed.protocol === "http:") {
        parsed.protocol = "https:";
      }

      return {
        display: extractSocialHandle(platform, parsed),
        href: parsed.toString(),
      };
    } catch {
      return { display: fallbackLabel, href: null };
    }
  }

  const clean = trimmed.replace(/^@+/, "").trim();
  if (!clean) return null;

  if (!/\s/.test(clean)) {
    const encoded = encodeURIComponent(clean);
    const href = platform === "instagram" ? `${baseHost}/${encoded}/` : `${baseHost}/${encoded}`;
    return {
      display: `@${clean}`,
      href,
    };
  }

  const href =
    platform === "facebook"
      ? `https://www.facebook.com/search/top?q=${encodeURIComponent(trimmed)}`
      : `https://www.google.com/search?q=${encodeURIComponent(`${trimmed} instagram`)}`;

  return {
    display: trimmed,
    href,
  };
}
