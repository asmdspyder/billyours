"use client";

import { useState, useCallback, useRef } from "react";
import type { BillingFrequency } from "@/lib/razorpay-core";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (response: any) => void) => void;
    };
  }
}

const CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout is only available in the browser."));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CHECKOUT_SCRIPT_URL}"]`
    );
    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Razorpay Checkout.")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Razorpay Checkout."));
    document.head.appendChild(script);
  });
}

export type PaymentOutcome =
  | { status: "idle" }
  | { status: "verifying"; plan: BillingFrequency }
  | {
      status: "success";
      plan: BillingFrequency;
      paymentId: string;
      subscriptionEndsAt: string | null;
    }
  | {
      status: "error";
      plan: BillingFrequency | null;
      message: string;
    };

export interface UseRazorpayCheckoutOptions {
  onSuccess?: () => void;
}

export function useRazorpayCheckout(options: UseRazorpayCheckoutOptions = {}) {
  const [activePlanLoading, setActivePlanLoading] = useState<BillingFrequency | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [paymentOutcome, setPaymentOutcome] = useState<PaymentOutcome>({ status: "idle" });
  const lastPlanRef = useRef<BillingFrequency | null>(null);

  const dismissOutcome = useCallback(() => {
    setPaymentOutcome({ status: "idle" });
  }, []);

  const startCheckout = useCallback(
    async (plan: BillingFrequency) => {
      lastPlanRef.current = plan;
      setError(null);
      setSuccessMessage(null);
      setPaymentOutcome({ status: "idle" });
      setActivePlanLoading(plan);

      try {
        await loadRazorpayCheckoutScript();

        const createRes = await fetch("/api/subscriptions/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan }),
        });

        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData?.orderId || !createData?.keyId) {
          throw new Error(createData?.error || "Could not initiate Razorpay payment.");
        }

        if (!window.Razorpay) {
          throw new Error("Razorpay Checkout SDK did not initialize.");
        }

        const rzp = new window.Razorpay({
          key: createData.keyId,
          amount: createData.amountPaise,
          currency: createData.currency || "INR",
          order_id: createData.orderId,
          name: "BillYours",
          description: createData.description,
          prefill: createData.prefill || {},
          notes: {
            billing_frequency: plan,
          },
          theme: {
            color: "#2563eb",
          },
          modal: {
            ondismiss: () => {
              setActivePlanLoading(null);
            },
          },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            setIsVerifying(true);
            setError(null);
            setPaymentOutcome({ status: "verifying", plan });
            try {
              const verifyRes = await fetch("/api/subscriptions/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_order_id: response.razorpay_order_id || createData.orderId,
                  razorpay_signature: response.razorpay_signature,
                }),
              });
              const verifyData = await verifyRes.json().catch(() => ({}));
              if (!verifyRes.ok || !verifyData?.success) {
                throw new Error(
                  verifyData?.error ||
                    "Payment received, but verification is pending. Please click Refresh Status."
                );
              }
              const msg = `${
                plan === "MONTHLY" ? "Monthly (₹299 · 30 days)" : "Yearly (₹2,999 · 365 days)"
              } plan activated!`;
              setSuccessMessage(msg);
              setPaymentOutcome({
                status: "success",
                plan,
                paymentId: verifyData.paymentId || response.razorpay_payment_id,
                subscriptionEndsAt: verifyData.subscriptionEndsAt || null,
              });
              options.onSuccess?.();
            } catch (verifyErr: any) {
              const msg = verifyErr?.message || "Payment verification failed.";
              setError(msg);
              setPaymentOutcome({ status: "error", plan, message: msg });
            } finally {
              setIsVerifying(false);
              setActivePlanLoading(null);
            }
          },
        });

        rzp.on("payment.failed", (failureResp: any) => {
          const reason =
            failureResp?.error?.description ||
            failureResp?.error?.reason ||
            "Payment failed or was declined. Please try again.";
          setError(reason);
          setPaymentOutcome({ status: "error", plan, message: reason });
          setActivePlanLoading(null);
        });

        rzp.open();
      } catch (err: any) {
        const msg = err?.message || "Unable to open Razorpay Checkout.";
        setError(msg);
        setPaymentOutcome({ status: "error", plan, message: msg });
        setActivePlanLoading(null);
      }
    },
    [options]
  );

  const retryLastPlan = useCallback(() => {
    const planToRetry = lastPlanRef.current || "MONTHLY";
    startCheckout(planToRetry);
  }, [startCheckout]);

  return {
    startCheckout,
    retryLastPlan,
    activePlanLoading,
    isVerifying,
    isBusy: activePlanLoading !== null || isVerifying,
    error,
    setError,
    successMessage,
    setSuccessMessage,
    paymentOutcome,
    dismissOutcome,
  };
}
