import { ImageResponse } from "next/og";

export const OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
};

export function createBillYoursOgImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0b1020",
          backgroundImage:
            "radial-gradient(circle at 88% 18%, rgba(37, 99, 235, 0.32), transparent 45%), radial-gradient(circle at 12% 85%, rgba(244, 165, 28, 0.16), transparent 40%)",
          padding: "56px 64px",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar: Brand mark + domain */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "16px",
                backgroundColor: "#2563eb",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="34" height="34" viewBox="0 0 32 32" fill="none">
                <path
                  d="M11 7.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5l-2.17-1.5-2.16 1.5-2.17-1.5-2.17 1.5-2.16-1.5-2.17 1.5V9A1.5 1.5 0 0 1 11 7.5Z"
                  fill="#FFFFFF"
                />
                <path
                  d="M12.75 12.25h6.5M12.75 15.75h4"
                  stroke="#2563EB"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <circle cx="19.25" cy="19.25" r="1.75" fill="#F4A51C" />
              </svg>
            </div>
            <div style={{ display: "flex", fontSize: "38px", fontWeight: 800, letterSpacing: "-0.02em" }}>
              <span style={{ color: "#ffffff" }}>Bill</span>
              <span style={{ color: "#60a5fa" }}>Yours</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: "999px",
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#e2e8f0",
              fontSize: "22px",
              fontWeight: 600,
            }}
          >
            billyours.in
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "960px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              color: "#f4a51c",
              fontSize: "22px",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Built for Indian small businesses
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "68px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            <span>Bill your customers</span>
            <span>in 10 seconds flat.</span>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#cbd5e1",
            }}
          >
            Simple billing for shops, cafés, salons &amp; service providers.
          </div>
        </div>

        {/* Bottom feature pills */}
        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
          {[
            "WhatsApp Receipts",
            "58mm / 80mm & A4 Print",
            "Optional GST",
            "10-Day Free Trial",
          ].map((label) => (
            <div
              key={label}
              style={{
                display: "flex",
                padding: "12px 22px",
                borderRadius: "12px",
                backgroundColor: "rgba(37, 99, 235, 0.18)",
                border: "1px solid rgba(96, 165, 250, 0.32)",
                color: "#eff6ff",
                fontSize: "20px",
                fontWeight: 600,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
    }
  );
}
