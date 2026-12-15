"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Phone,
  LogOut,
  ShieldAlert,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { logoutAction } from "@/actions/auth-actions";
import { AppLoader } from "@/components/ui/app-loader";
import { useRazorpayCheckout } from "./use-razorpay-checkout";
import { PaymentStatusOverlay } from "./payment-status-overlay";

interface SubscriptionExpiredScreenProps {
  businessName: string;
  ownerName?: string;
  accountId: string;
  canManageBilling?: boolean;
  razorpaySubscriptionStatus?: string | null;
  statusMessage?: string | null;
}

export function SubscriptionExpiredScreen({
  businessName,
  ownerName = "Owner",
  accountId,
  canManageBilling: initialCanManage,
  razorpaySubscriptionStatus: initialGatewayStatus,
  statusMessage: initialStatusMessage,
}: SubscriptionExpiredScreenProps) {
  const [isPending, startTransition] = useTransition();
  const [canManageBilling, setCanManageBilling] = useState<boolean>(
    initialCanManage !== undefined ? initialCanManage : true
  );
  const [gatewayStatus, setGatewayStatus] = useState<string | null>(
    initialGatewayStatus ?? null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialStatusMessage ?? null
  );
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    if (initialCanManage !== undefined) return;
    let cancelled = false;
    fetch("/api/subscriptions/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setCanManageBilling(Boolean(data.canManageBilling));
        setGatewayStatus(data.razorpaySubscriptionStatus || null);
        setStatusMessage(data.statusMessage || null);
        if (data.isActive) {
          window.location.reload();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialCanManage]);

  const checkout = useRazorpayCheckout();

  const handleSyncStatus = async () => {
    setIsSyncing(true);
    checkout.setError(null);
    try {
      const res = await fetch("/api/subscriptions/status?sync=1", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (data?.isActive) {
        window.location.reload();
        return;
      }
      if (data?.razorpaySubscriptionStatus) {
        setGatewayStatus(data.razorpaySubscriptionStatus);
      }
      if (data?.statusMessage) {
        setStatusMessage(data.statusMessage);
      }
    } catch {
      checkout.setError("Could not refresh payment status. Please try again.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogout = () => {
    startTransition(async () => {
      await logoutAction();
    });
  };

  const supportNumbers = [
    { display: "7904561269", tel: "+917904561269", wa: "917904561269" },
    { display: "7845418030", tel: "+917845418030", wa: "917845418030" },
  ];

  const headingTitle =
    gatewayStatus === "halted"
      ? "Subscription Payment Halted"
      : gatewayStatus === "paused"
      ? "Subscription Paused"
      : "Subscription Expired";

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <PaymentStatusOverlay
        outcome={checkout.paymentOutcome}
        onStartBilling={() => {
          window.location.assign("/app/billing");
        }}
        onDismiss={() => {
          if (checkout.paymentOutcome.status === "success") {
            window.location.reload();
          } else {
            checkout.dismissOutcome();
          }
        }}
        onRetry={checkout.retryLastPlan}
        secondaryLabel="Continue to Workspace"
      />
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-3xl p-6 md:p-8 shadow-2xl text-center space-y-5 animate-in fade-in zoom-in-95 duration-200 my-auto">
        {/* Lock / Expired Badge */}
        <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mx-auto shadow-inner">
          <ShieldAlert className="w-7 h-7 animate-pulse" />
        </div>

        {/* Heading & Notice */}
        <div className="space-y-1.5">
          <span className="inline-block px-3 py-1 bg-red-50 text-red-700 border border-red-100 rounded-full text-xs font-bold uppercase tracking-wider">
            Access Paused
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            {headingTitle}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
            {statusMessage ||
              "Your 7-day free trial or subscription period has ended. Historical bills and customer data are safely preserved. Choose a plan below to restore instant access."}
          </p>
        </div>

        {checkout.successMessage && (
          <div className="p-3 bg-green-50 border border-green-200 text-green-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
            <span>{checkout.successMessage}</span>
          </div>
        )}

        {checkout.error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 text-left">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{checkout.error}</span>
          </div>
        )}

        {checkout.isVerifying && (
          <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-2">
            <AppLoader size="xs" tone="current" decorative />
            <span>Verifying payment with Razorpay...</span>
          </div>
        )}

        {/* Instant Self-Serve Razorpay Checkout Plans */}
        {canManageBilling ? (
          <div className="space-y-3 text-left">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Monthly */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    Monthly Plan · 30 Days
                  </span>
                  <div className="text-2xl font-black text-slate-900 mt-0.5">
                    ₹299 <span className="text-xs font-normal text-slate-500">/ month</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Direct UPI QR, Card, or Netbanking. No AutoPay.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => checkout.startCheckout("MONTHLY")}
                  disabled={checkout.isBusy}
                  className="w-full py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {checkout.activePlanLoading === "MONTHLY" ? (
                    <>
                      <AppLoader size="xs" tone="current" decorative />
                      <span>Opening...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Pay ₹299 (30 Days)</span>
                    </>
                  )}
                </button>
              </div>

              {/* Yearly */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Yearly · Save 17%
                  </span>
                  <div className="text-2xl font-black text-slate-900 mt-0.5">
                    ₹2,999 <span className="text-xs font-normal text-slate-500">/ year</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    365 days access · No AutoPay.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => checkout.startCheckout("YEARLY")}
                  disabled={checkout.isBusy}
                  className="w-full py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {checkout.activePlanLoading === "YEARLY" ? (
                    <>
                      <AppLoader size="xs" tone="current" decorative />
                      <span>Opening...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Pay ₹2,999 (365 Days)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={handleSyncStatus}
                disabled={isSyncing || checkout.isBusy}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "Checking payment status..." : "Already paid? Refresh subscription status"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Only the business owner can renew the subscription. Please ask{" "}
            <strong>{ownerName}</strong> to sign in and activate a plan.
          </div>
        )}

        {/* Contact Numbers Box (Assisted Renewal Fallback) */}
        <div className="bg-[#faf7f0] border border-slate-200 rounded-xl p-4 space-y-2.5 text-left">
          <p className="text-[11px] font-bold text-slate-600 text-center uppercase tracking-wider">
            Need Help? Call or WhatsApp Support
          </p>

          <div className="space-y-2">
            {supportNumbers.map((num) => (
              <div
                key={num.display}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-blue-200 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Phone className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-mono font-bold text-slate-900 text-xs block">
                      +91 {num.display}
                    </span>
                    <span className="text-[10px] text-slate-500">BillYours Setup &amp; Support</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <a
                    href={`tel:${num.tel}`}
                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11px] font-bold transition-colors"
                  >
                    Call
                  </a>
                  <a
                    href={`https://wa.me/${num.wa}?text=${encodeURIComponent(
                      `Hello, I would like help renewing the subscription for my business "${businessName}" (Account: ${accountId}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 bg-green-600 hover:bg-green-500 text-white rounded-lg text-[11px] font-bold transition-colors"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Account Details Reference */}
        <div className="bg-white rounded-xl p-3 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-3">
          <div className="text-left">
            <span className="text-[10px] uppercase font-bold text-slate-500 block">Business</span>
            <span className="font-bold text-slate-800 break-words">{businessName}</span>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-500 block">Account ID</span>
            <span className="font-mono text-slate-700 break-all">{accountId}</span>
          </div>
        </div>

        {/* Sign Out Button */}
        <button
          onClick={handleLogout}
          disabled={isPending}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer py-1"
        >
          {isPending ? <AppLoader size="xs" tone="current" decorative /> : <LogOut className="w-3.5 h-3.5" />}
          <span>{isPending ? "Signing out..." : "Sign out from this account"}</span>
        </button>
      </div>
    </div>
  );
}
