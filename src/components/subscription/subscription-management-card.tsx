"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Calendar,
  Receipt,
  Sparkles,
  Clock,
} from "lucide-react";
import { AppLoader } from "@/components/ui/app-loader";
import { useRazorpayCheckout } from "./use-razorpay-checkout";
import { PaymentStatusOverlay } from "./payment-status-overlay";
import type { BillingFrequency } from "@/lib/razorpay-core";

export interface SubscriptionPaymentItem {
  id: string;
  razorpayPaymentId: string;
  razorpayOrderId?: string | null;
  razorpaySubscriptionId: string | null;
  billingFrequency: string | null;
  amountPaise: number;
  currency: string;
  status: string;
  method: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface SubscriptionManagementProps {
  ownerEmail: string;
  canManageBilling: boolean;
  initialState: {
    status: "TRIAL" | "ACTIVE" | "EXPIRED";
    daysRemaining: number;
    subscriptionPlan: BillingFrequency | null;
    billingFrequency: BillingFrequency | null;
    razorpaySubscriptionId: string | null;
    razorpayOrderId?: string | null;
    razorpayPlanId: string | null;
    razorpaySubscriptionStatus: string | null;
    lastPaymentId: string | null;
    lastPaymentAt: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
    cancellationReason: string | null;
    trialEndsAt: string;
    subscriptionStartsAt: string | null;
    subscriptionEndsAt: string | null;
    payments: SubscriptionPaymentItem[];
  };
}

function formatDateDisplay(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { dateStyle: "long" });
}

function formatDateTimeDisplay(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function SubscriptionManagementCard({
  ownerEmail,
  canManageBilling,
  initialState,
}: SubscriptionManagementProps) {
  const router = useRouter();
  const [subState, setSubState] = useState(initialState);
  const [isSyncing, setIsSyncing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshFromServer = async (syncRazorpay = true) => {
    setIsSyncing(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/subscriptions/status${syncRazorpay ? "?sync=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error(data?.error || "Unable to refresh subscription status.");
      }
      setSubState({
        status: data.subscriptionStatus,
        daysRemaining: data.daysRemaining,
        subscriptionPlan: data.subscriptionPlan,
        billingFrequency: data.billingFrequency,
        razorpaySubscriptionId: data.razorpaySubscriptionId,
        razorpayOrderId: data.razorpayOrderId || null,
        razorpayPlanId: data.razorpayPlanId,
        razorpaySubscriptionStatus: data.razorpaySubscriptionStatus,
        lastPaymentId: data.lastPaymentId,
        lastPaymentAt: data.lastPaymentAt,
        cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
        cancelledAt: data.cancelledAt,
        cancellationReason: data.cancellationReason,
        trialEndsAt: data.trialEndsAt,
        subscriptionStartsAt: data.subscriptionStartsAt,
        subscriptionEndsAt: data.subscriptionEndsAt,
        payments: data.payments || [],
      });
      router.refresh();
    } catch (err: any) {
      setActionError(err?.message || "Failed to refresh subscription status.");
    } finally {
      setIsSyncing(false);
    }
  };

  const checkout = useRazorpayCheckout({
    onSuccess: () => {
      refreshFromServer(false);
    },
  });

  const autoTriggeredRef = useRef(false);
  useEffect(() => {
    if (autoTriggeredRef.current || !canManageBilling) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("checkout")?.toUpperCase();
    if (requested === "MONTHLY" || requested === "YEARLY") {
      autoTriggeredRef.current = true;
      window.history.replaceState({}, "", "/app/settings#subscription");
      if (
        !(
          subState.status === "ACTIVE" &&
          (subState.billingFrequency || subState.subscriptionPlan) === requested
        )
      ) {
        checkout.startCheckout(requested);
      }
    }
  }, [canManageBilling, subState.status, subState.billingFrequency, subState.subscriptionPlan, checkout]);

  const activePlan = subState.billingFrequency || subState.subscriptionPlan;
  const isPaidActive = subState.status === "ACTIVE";
  const isTrial = subState.status === "TRIAL";
  const isPaymentDueSoon = (isPaidActive || isTrial) && subState.daysRemaining <= 3;

  const statusBadge = (() => {
    if (isPaidActive && isPaymentDueSoon) {
      return {
        label: `Payment Due (${subState.daysRemaining}d left)`,
        cls: "bg-amber-50 text-amber-800 border-amber-200",
      };
    }
    if (isPaidActive) {
      return {
        label: `Active (${subState.daysRemaining}d left)`,
        cls: "bg-green-50 text-green-700 border-green-200",
      };
    }
    if (isTrial && isPaymentDueSoon) {
      return {
        label: `Trial Ending Soon (${subState.daysRemaining}d left)`,
        cls: "bg-amber-50 text-amber-800 border-amber-200",
      };
    }
    if (isTrial) {
      return {
        label: `7-Day Free Trial (${subState.daysRemaining}d left)`,
        cls: "bg-blue-50 text-blue-700 border-blue-200",
      };
    }
    return { label: "Expired", cls: "bg-red-50 text-red-700 border-red-200" };
  })();

  const combinedError = checkout.error || actionError;
  const combinedSuccess = checkout.successMessage;

  return (
    <div id="subscription" className="lg:col-span-12 bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
      <PaymentStatusOverlay
        outcome={checkout.paymentOutcome}
        onStartBilling={() => router.push("/app/billing")}
        onDismiss={checkout.dismissOutcome}
        onRetry={checkout.retryLastPlan}
        secondaryLabel="View Plan & Payment Details"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-600" />
          <div>
            <h2 className="font-bold text-base text-slate-900">Plan &amp; Direct Payment</h2>
            <p className="text-xs text-slate-500">
              One-time direct payments via UPI QR, GPay, PhonePe, Card, or Netbanking — no AutoPay.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
          <button
            type="button"
            onClick={() => refreshFromServer(true)}
            disabled={isSyncing || checkout.isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            <span>{isSyncing ? "Syncing..." : "Refresh Status"}</span>
          </button>
        </div>
      </div>

      {/* 3-day payment due reminder */}
      {isPaymentDueSoon && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Payment Due Reminder:</strong> Your{" "}
            {isTrial ? "7-day free trial" : `${activePlan || "current"} plan`} expires{" "}
            {subState.daysRemaining <= 0
              ? "today"
              : `in ${subState.daysRemaining} day${subState.daysRemaining === 1 ? "" : "s"}`}{" "}
            ({formatDateDisplay(isPaidActive ? subState.subscriptionEndsAt : subState.trialEndsAt)}).
            Pay below to extend your access without interruption.
          </span>
        </div>
      )}

      {/* Feedback alerts */}
      {combinedSuccess && (
        <div className="p-3 bg-green-50 border border-green-200 text-green-800 rounded-xl text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
          <span>{combinedSuccess}</span>
        </div>
      )}

      {combinedError && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{combinedError}</span>
        </div>
      )}

      {checkout.isVerifying && (
        <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AppLoader size="xs" tone="current" decorative />
          <span>Confirming your payment with Razorpay...</span>
        </div>
      )}

      {/* Key Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Current Plan</span>
          <p className="font-bold text-sm text-slate-900 mt-0.5">
            {isPaidActive && activePlan === "YEARLY"
              ? "Yearly Plan (₹2,999 / yr)"
              : isPaidActive && activePlan === "MONTHLY"
              ? "Monthly Plan (₹299 / mo)"
              : isPaidActive
              ? "Active Plan (Manual Access)"
              : isTrial
              ? "7-Day Free Trial"
              : activePlan === "YEARLY"
              ? "Yearly Plan (Expired)"
              : activePlan === "MONTHLY"
              ? "Monthly Plan (Expired)"
              : "No Active Paid Plan"}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {isPaidActive ? "Valid Until" : "Trial Expiry Date"}
          </span>
          <p className="font-bold text-sm text-slate-900 mt-0.5">
            {isPaidActive && subState.subscriptionEndsAt
              ? formatDateDisplay(subState.subscriptionEndsAt)
              : formatDateDisplay(subState.trialEndsAt)}
          </p>
          {isPaidActive && subState.subscriptionStartsAt && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              Started {formatDateDisplay(subState.subscriptionStartsAt)}
            </p>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Payment Status</span>
          <p className="font-bold text-sm text-slate-900 mt-0.5 capitalize">
            {subState.lastPaymentId
              ? "Paid (Direct)"
              : isTrial
              ? "Trial (No Charge)"
              : isPaidActive
              ? "Active"
              : "Payment Due"}
          </p>
          {subState.lastPaymentId && (
            <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5" title={subState.lastPaymentId}>
              Last: {subState.lastPaymentId}
            </p>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Account Owner</span>
          <p className="font-bold text-sm text-slate-900 mt-0.5 truncate">{ownerEmail}</p>
          {(subState.razorpayOrderId || subState.razorpaySubscriptionId) && (
            <p
              className="text-[11px] text-slate-500 font-mono truncate mt-0.5"
              title={subState.razorpayOrderId || subState.razorpaySubscriptionId || undefined}
            >
              Ref: {subState.razorpayOrderId || subState.razorpaySubscriptionId}
            </p>
          )}
        </div>
      </div>

      {/* Plan Selection / Direct Pay / Early Extension */}
      {canManageBilling && (
        <div className="space-y-3 pt-1">
          {isPaidActive && subState.subscriptionEndsAt && (
            <p className="text-xs text-slate-500">
              Paying early adds <strong>30 days</strong> (Monthly) or <strong>365 days</strong> (Yearly) on top of your current expiry date ({formatDateDisplay(subState.subscriptionEndsAt)}).
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Monthly Plan Card */}
            <div
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isPaidActive && activePlan === "MONTHLY"
                  ? "border-blue-500 bg-blue-50/40"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                    Monthly Plan · 30 Days
                  </span>
                  {isPaidActive && activePlan === "MONTHLY" && (
                    <span className="text-[11px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                      Current Plan
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-slate-900">
                  ₹299 <span className="text-xs font-normal text-slate-500">/ 30 days</span>
                </div>
                <p className="text-xs text-slate-500">
                  Direct one-time payment via UPI QR, GPay, PhonePe, Card, or Netbanking. No AutoPay.
                </p>
              </div>

              <button
                type="button"
                onClick={() => checkout.startCheckout("MONTHLY")}
                disabled={checkout.isBusy}
                className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {checkout.activePlanLoading === "MONTHLY" ? (
                  <>
                    <AppLoader size="xs" tone="current" decorative />
                    <span>Opening Checkout...</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {isPaidActive ? "Extend +30 Days (₹299)" : "Pay ₹299 (30 Days)"}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Yearly Plan Card */}
            <div
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isPaidActive && activePlan === "YEARLY"
                  ? "border-blue-500 bg-blue-50/40"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Yearly Plan · Save 17%
                  </span>
                  {isPaidActive && activePlan === "YEARLY" && (
                    <span className="text-[11px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                      Current Plan
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-slate-900">
                  ₹2,999 <span className="text-xs font-normal text-slate-500">/ 365 days</span>
                </div>
                <p className="text-xs text-slate-500">
                  Best value (≈ ₹250/mo, 2 months free). Direct one-time payment — no AutoPay.
                </p>
              </div>

              <button
                type="button"
                onClick={() => checkout.startCheckout("YEARLY")}
                disabled={checkout.isBusy}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {checkout.activePlanLoading === "YEARLY" ? (
                  <>
                    <AppLoader size="xs" tone="current" decorative />
                    <span>Opening Checkout...</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {isPaidActive ? "Extend +365 Days (₹2,999)" : "Pay ₹2,999 (365 Days)"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment History */}
      {subState.payments.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
            <Receipt className="w-3.5 h-3.5 text-slate-400" />
            <span>Recent Payments</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Payment ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subState.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      {formatDateTimeDisplay(p.paidAt || p.createdAt)}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {p.billingFrequency || "—"}
                    </td>
                    <td className="px-3 py-2 font-bold text-slate-900">
                      ₹{(Number(p.amountPaise) / 100).toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-2 uppercase text-slate-600">{p.method || "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          p.status === "captured" || p.status === "authorized"
                            ? "bg-green-50 text-green-700"
                            : p.status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                      {p.razorpayPaymentId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
