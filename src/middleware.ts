import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PREVIEW_BOT_RE = /^(?:WhatsApp(?:\/|$|\s)|facebookexternalhit\/|Facebot)/i;

export function middleware(request: NextRequest) {
  const userAgent = request.headers.get("user-agent") || "";
  const isBrowser = /Mozilla\/5\.0/i.test(userAgent);

  // Block link-preview scrapers on public receipt links so WhatsApp shows no site preview card,
  // while keeping Chrome, Safari, and WhatsApp's in-app browser working normally.
  if (!isBrowser && PREVIEW_BOT_RE.test(userAgent)) {
    return new NextResponse(null, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/b/:path*"],
};
