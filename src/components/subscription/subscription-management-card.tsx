"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRightLeft,
  XCircle,
  Calendar,
  Receipt,
  Sparkles,
} from "lucide-react";
import { AppConfirmDialog } from "@/components/ui/app-confirm-dialog";
import { AppLoader } from "@/components/ui/app-loader";
import { useRazorpayCheckout } from "./use-razorpay-checkout";
import { PaymentStatusOverlay } from "./payment-status-overlay";
import type { BillingFrequency } from "@/lib/razorpay-core";

export interface SubscriptionPaymentItem {
  id: string;
  razorpayPaymentId: string;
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
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [switchConfirmTarget, setSwitchConfirmTarget] = useState<BillingFrequency | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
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
          (subState.billingFrequency || subState.subscriptionPlan) === requested &&
          !subState.cancelAtPeriodEnd
        )
      ) {
        checkout.startCheckout(requested);
      }
    }
  }, [canManageBilling, subState.status, subState.billingFrequency, subState.subscriptionPlan, subState.cancelAtPeriodEnd, checkout]);

  const handleCancelSubscription = async () => {
    setIsCancelling(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await fetch("/api/subscriptions/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancelAtCycleEnd: true,
          reason: "Cancelled by customer from settings",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to cancel subscription.");
      }
      setCancelConfirmOpen(false);
      setActionMessage(
        data.cancelAtPeriodEnd && data.subscriptionEndsAt
          ? `Subscription cancelled. Your paid access remains active until ${formatDateDisplay(
              data.subscriptionEndsAt
            )}.`
          : "Subscription cancelled."
      );
      await refreshFromServer(false);
    } catch (err: any) {
      setActionError(err?.message || "Unable to cancel subscription.");
      setCancelConfirmOpen(false);
    } finally {
      setIsCancelling(false);
    }
  };

  const activePlan = subState.billingFrequency || subState.subscriptionPlan;
  const isPaidActive = subState.status === "ACTIVE";
  const isTrial = subState.status === "TRIAL";
  const hasActiveRazorpaySub =
    Boolean(subState.razorpaySubscriptionId) &&
    isPaidActive &&
    !subState.cancelAtPeriodEnd &&
    subState.razorpaySubscriptionStatus !== "cancelled" &&
    subState.razorpaySubscriptionStatus !== "halted";

  const otherPlan: BillingFrequency = activePlan === "YEARLY" ? "MONTHLY" : "YEARLY";

  const statusBadge = (() => {
    if (subState.razorpaySubscriptionStatus === "halted") {
      return { label: "Payment Halted", cls: "bg-red-50 text-red-700 border-red-200" };
    }
    if (subState.razorpaySubscriptionStatus === "paused") {
      return { label: "Paused", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    }
    if (isPaidActive && subState.cancelAtPeriodEnd) {
      return { label: "Cancels at Period End", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    }
    if (isPaidActive && subState.razorpaySubscriptionStatus === "pending") {
      return { label: "Renewal Pending", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    }
    if (isPaidActive) {
      return { label: "Active Paid Plan", cls: "bg-green-50 text-green-700 border-green-200" };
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
  const combinedSuccess = checkout.successMessage || actionMessage;

  return (
    <div id="subscription" className="lg:col-span-12 bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
      <PaymentStatusOverlay
        outcome={checkout.paymentOutcome}
        onStartBilling={() => router.push("/app/billing")}
        onDismiss={checkout.dismissOutcome}
        onRetry={checkout.retryLastPlan}
        secondaryLabel="View Subscription Details"
      />
      <AppConfirmDialog
        open={cancelConfirmOpen}
        title="Cancel recurring subscription?"
        message={
          subState.subscriptionEndsAt
            ? `Your recurring auto-renewal will be stopped immediately, and you will keep full access until the end of your current paid period (${formatDateDisplay(
                subState.subscriptionEndsAt
              )}).`
            : "Your recurring subscription will be cancelled at the end of the current billing period."
        }
        confirmLabel={isCancelling ? "Cancelling..." : "Cancel at Period End"}
        tone="danger"
        isPending={isCancelling}
        onConfirm={handleCancelSubscription}
        onCancel={() => setCancelConfirmOpen(false)}
      />

      <AppConfirmDialog
        open={switchConfirmTarget !== null}
        title={`Switch to ${switchConfirmTarget === "YEARLY" ? "Yearly (₹2,999/yr)" : "Monthly (₹299/mo)"}?`}
        message={
          switchConfirmTarget === "YEARLY"
            ? "Switching to the Yearly plan starts a new ₹2,999/year billing cycle today and automatically cancels your current Monthly auto-renewal so you are not double-billed."
            : "Switching to the Monthly plan starts a new ₹299/month billing cycle today and automatically cancels your current Yearly auto-renewal so you are not double-billed."
        }
        confirmLabel="Proceed to Checkout"
        tone="primary"
        isPending={checkout.isBusy}
        onConfirm={() => {
          const target = switchConfirmTarget;
          setSwitchConfirmTarget(null);
          if (target) {
            checkout.startCheckout(target);
          }
        }}
        onCancel={() => setSwitchConfirmTarget(null)}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-600" />
          <div>
            <h2 className="font-bold text-base text-slate-900">Subscription &amp; Billing</h2>
            <p className="text-xs text-slate-500">
              Manage your BillYours recurring plan, payment status, and renewals.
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
              ? "Yearly Plan (₹2,999/yr)"
              : isPaidActive && activePlan === "MONTHLY"
              ? "Monthly Plan (₹299/mo)"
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
            {isPaidActive ? "Current Period Ends" : "Trial Expiry Date"}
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
            {subState.razorpaySubscriptionStatus
              ? subState.razorpaySubscriptionStatus
              : isTrial
              ? "Trial (No Charge)"
              : "Unpaid"}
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
          {subState.razorpaySubscriptionId && (
            <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5" title={subState.razorpaySubscriptionId}>
              Sub: {subState.razorpaySubscriptionId}
            </p>
          )}
        </div>
      </div>

      {/* Scheduled cancellation banner */}
      {subState.cancelAtPeriodEnd && isPaidActive && subState.subscriptionEndsAt && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <strong>Cancellation Scheduled:</strong> Auto-renewal is turned off. You retain full access until{" "}
            <strong>{formatDateDisplay(subState.subscriptionEndsAt)}</strong>.
          </div>
          {canManageBilling && (
            <button
              type="button"
              onClick={() => checkout.startCheckout(activePlan || "MONTHLY")}
              disabled={checkout.isBusy}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-xs transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              Start New Subscription
            </button>
          )}
        </div>
      )}

      {/* Plan Selection / Upgrade / Switch / Cancel */}
      {canManageBilling && (
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Monthly Plan Card */}
            <div
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isPaidActive && activePlan === "MONTHLY" && !subState.cancelAtPeriodEnd
                  ? "border-blue-500 bg-blue-50/40"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                    Monthly Plan
                  </span>
                  {isPaidActive && activePlan === "MONTHLY" && !subState.cancelAtPeriodEnd && (
                    <span className="text-[11px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                      Current Plan
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-slate-900">
                  ₹299 <span className="text-xs font-normal text-slate-500">/ month</span>
                </div>
                <p className="text-xs text-slate-500">
                  Auto-renews every month via UPI AutoPay, Card, or eMandate. Cancel anytime.
                </p>
              </div>

              <div>
                {isPaidActive && activePlan === "MONTHLY" && !subState.cancelAtPeriodEnd ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2 px-3 rounded-xl bg-blue-100 text-blue-700 font-bold text-xs cursor-default"
                  >
                    Active Plan
                  </button>
                ) : hasActiveRazorpaySub && activePlan === "YEARLY" ? (
                  <button
                    type="button"
                    onClick={() => setSwitchConfirmTarget("MONTHLY")}
                    disabled={checkout.isBusy}
                    className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Switch to Monthly (₹299/mo)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => checkout.startCheckout("MONTHLY")}
                    disabled={checkout.isBusy}
                    className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {checkout.activePlanLoading === "MONTHLY" ? (
                      <>
                        <AppLoader size="xs" tone="current" decorative />
                        <span>Opening Checkout...</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>{isPaidActive ? "Renew Monthly (₹299/mo)" : "Subscribe Monthly (₹299/mo)"}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Yearly Plan Card */}
            <div
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isPaidActive && activePlan === "YEARLY" && !subState.cancelAtPeriodEnd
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
                  {isPaidActive && activePlan === "YEARLY" && !subState.cancelAtPeriodEnd && (
                    <span className="text-[11px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                      Current Plan
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-slate-900">
                  ₹2,999 <span className="text-xs font-normal text-slate-500">/ year</span>
                </div>
                <p className="text-xs text-slate-500">
                  Best value (≈ ₹250/mo, 2 months free). Auto-renews yearly via Razorpay.
                </p>
              </div>

              <div>
                {isPaidActive && activePlan === "YEARLY" && !subState.cancelAtPeriodEnd ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2 px-3 rounded-xl bg-blue-100 text-blue-700 font-bold text-xs cursor-default"
                  >
                    Active Plan
                  </button>
                ) : hasActiveRazorpaySub && activePlan === "MONTHLY" ? (
                  <button
                    type="button"
                    onClick={() => setSwitchConfirmTarget("YEARLY")}
                    disabled={checkout.isBusy}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Upgrade to Yearly (₹2,999/yr)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => checkout.startCheckout("YEARLY")}
                    disabled={checkout.isBusy}
                    className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {checkout.activePlanLoading === "YEARLY" ? (
                      <>
                        <AppLoader size="xs" tone="current" decorative />
                        <span>Opening Checkout...</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>{isPaidActive ? "Renew Yearly (₹2,999/yr)" : "Subscribe Yearly (₹2,999/yr)"}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Cancel / Switch footer */}
          {hasActiveRazorpaySub && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs text-slate-500">
              <span>
                Want to switch to {otherPlan === "YEARLY" ? "Yearly (₹2,999/yr)" : "Monthly (₹299/mo)"} or cancel auto-renewal?
              </span>
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(true)}
                disabled={isCancelling || checkout.isBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Subscription</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Payment History */}
      {subState.payments.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
            <Receipt className="w-3.5 h-3.5 text-slate-400" />
            <span>Recent Subscription Payments</span>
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
