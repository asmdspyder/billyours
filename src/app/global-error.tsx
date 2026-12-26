"use client";

import { useEffect } from "react";
import { isDeploymentSkewError, triggerSafeAutoReload } from "@/lib/deployment-skew";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isSkew = isDeploymentSkewError(error);

  useEffect(() => {
    if (isSkew) {
      triggerSafeAutoReload();
    }
  }, [isSkew]);

  return (
    <html lang="en-IN">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#faf7f0",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "420px",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "16px",
            padding: "24px",
            textAlign: "center",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.06)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
            {isSkew ? "Updating BillYours..." : "Something went wrong"}
          </h2>
          <p style={{ margin: "0 0 18px", fontSize: "13px", lineHeight: 1.5, color: "#475569" }}>
            {isSkew
              ? "A newer version was deployed. Refreshing automatically to continue safely."
              : "Please refresh to continue. Your saved bills and drafts remain safe."}
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                backgroundColor: "#2563eb",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                padding: "9px 16px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Refresh App
            </button>
            {!isSkew && (
              <button
                type="button"
                onClick={reset}
                style={{
                  backgroundColor: "#ffffff",
                  color: "#334155",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "9px 16px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Try Again
              </button>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
