import crypto from "crypto";

/** @type {import('next').NextConfig} */
if (!process.env.__BILLYOURS_BUILD_ID) {
  process.env.__BILLYOURS_BUILD_ID =
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    crypto.randomUUID();
}
const BUILD_ID = process.env.__BILLYOURS_BUILD_ID;

const nextConfig = {
  distDir: process.env.BILLYOURS_NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_APP_BUILD_ID: BUILD_ID,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
        ],
      },
    ];
  },
  experimental: {
    // Client Router Cache: re-visiting a page (or a prefetched one) within 30s is
    // served from memory, so navigation is instant. Server Actions that mutate data
    // call revalidatePath / set cookies, which clears this cache immediately.
    staleTimes: {
      dynamic: 30,
      static: 30,
    },
  },
};

export default nextConfig;
