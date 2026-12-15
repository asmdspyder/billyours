"use client";

import Link from "next/link";
import { AlertTriangle, Clock } from "lucide-react";

interface TrialBannerProps {
  status: "TRIAL" | "ACTIVE" | "EXPIRED";
  daysRemaining: number;
  isExpired: boolean;
  expiryDateLabel?: string | null;
  planLabel?: string | null;
  isImpersonating?: boolean;
}

export function TrialBanner({
  status,
  daysRemaining,
  isExpired,
  expiryDateLabel,
  planLabel,
  isImpersonating = false,
}: TrialBannerProps) {
  if (isImpersonating) {
    return null;
  }

  if (isExpired) {
    return (
      <div className="bg-red-50 border-b border-red-200 text-red-800 px-4 py-2 text-xs md:text-sm font-medium flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>
            <strong>Plan Expired:</strong> Payment due to continue creating new bills. Historical records are safely preserved.
          </span>
        </div>
        <Link
          href="/app/settings#subscription"
          className="shrink-0 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors"
        >
          Pay Now
        </Link>
      </div>
    );
  }

  // Show a gentle reminder 3 days prior to expiry for both Trial and Paid plans
  if ((status === "TRIAL" || status === "ACTIVE") && daysRemaining <= 3) {
    const dayText =
      daysRemaining <= 0
        ? "today"
        : daysRemaining === 1
        ? "in 1 day"
        : `in ${daysRemaining} days`;

    return (
      <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-3 sm:px-4 py-1.5 text-xs font-medium flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="truncate sm:whitespace-normal">
            <strong>Payment due:</strong>{" "}
            {status === "TRIAL"
              ? `Your 7-day free trial ends ${dayText}`
              : `Your ${planLabel || "subscription"} plan expires ${dayText}`}
            {expiryDateLabel ? ` (${expiryDateLabel})` : ""}. Pay now to keep uninterrupted access.
          </span>
        </div>
        <Link
          href="/app/settings#subscription"
          className="shrink-0 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition-colors"
        >
          Pay Now
        </Link>
      </div>
    );
  }

  return null;
}
