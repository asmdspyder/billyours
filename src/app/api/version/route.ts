import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Inlined at build time from next.config.mjs `env.NEXT_PUBLIC_APP_BUILD_ID` so
// server and client always compare the exact same build identifier without
// needing any Vercel environment variable toggle.
const BUILD_ID = process.env.NEXT_PUBLIC_APP_BUILD_ID || "";

export async function GET() {
  return NextResponse.json(
    { buildId: BUILD_ID },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    }
  );
}
