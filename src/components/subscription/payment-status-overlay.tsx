"use client";

import { CheckCircle2, AlertCircle, ArrowRight, RefreshCw, Sparkles, X } from "lucide-react";
import { AppLoader } from "@/components/ui/app-loader";
import type { PaymentOutcome } from "./use-razorpay-checkout";

interface PaymentStatusOverlayProps {
  outcome: PaymentOutcome;
  onStartBilling: () => void;
  onDismiss: () => void;
  onRetry?: () => void;
  secondaryLabel?: string;
}

function formatExpiry(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { dateStyle: "long" });
}

export function PaymentStatusOverlay({
  outcome,
  onStartBilling,
  onDismiss,
  onRetry,
  secondaryLabel = "View Subscription Details",
}: PaymentStatusOverlayProps) {
  if (outcome.status === "idle") return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-in zoom-in-95 duration-150">
        {outcome.status === "verifying" && (
          <>
            <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center mx-auto">
              <AppLoader size="md" tone="current" decorative />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-bold uppercase tracking-wider">
                Verifying Payment
              </span>
              <h3 className="text-xl font-black text-slate-900">
                Confirming Your Subscription...
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Please wait a moment while we confirm your{" "}
                <strong>
                  {outcome.plan === "YEARLY" ? "Yearly (₹2,999/yr)" : "Monthly (₹299/mo)"}
                </strong>{" "}
                payment with Razorpay. Do not close or refresh this page.
              </p>
            </div>
          </>
        )}

        {outcome.status === "success" && (
          <>
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Payment Successful
              </span>
              <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                You&apos;re All Set &amp; Ready!
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your payment went through smoothly and your BillYours subscription is now active. You&apos;re fully onboarded and ready to create unlimited bills.
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Selected Plan</span>
                <span className="font-bold text-slate-900">
                  {outcome.plan === "YEARLY" ? "Yearly Plan (₹2,999/yr)" : "Monthly Plan (₹299/mo)"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">Status</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  Active
                </span>
              </div>
              {formatExpiry(outcome.subscriptionEndsAt) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium">Valid Until</span>
                  <span className="font-bold text-slate-900">
                    {formatExpiry(outcome.subscriptionEndsAt)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-slate-500 font-medium">Payment ID</span>
                <span className="font-mono text-[11px] text-slate-700 truncate max-w-[190px]">
                  {outcome.paymentId}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onStartBilling}
                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-500/20 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Start Billing Now</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
              >
                {secondaryLabel}
              </button>
            </div>
          </>
        )}

        {outcome.status === "error" && (
          <>
            <div className="flex justify-end -mt-2 -mr-2">
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close payment error dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mx-auto -mt-4">
              <AlertCircle className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block px-3 py-1 bg-red-50 text-red-700 border border-red-200 rounded-full text-xs font-bold uppercase tracking-wider">
                Payment Not Completed
              </span>
              <h3 className="text-xl font-black text-slate-900">
                Unable to Complete Payment
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {outcome.message}
              </p>
            </div>
            <div className="space-y-2.5 pt-1">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Try Payment Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={onDismiss}
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
