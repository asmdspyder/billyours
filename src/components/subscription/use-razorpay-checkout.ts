"use client";

import { useState, useCallback } from "react";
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

export interface UseRazorpayCheckoutOptions {
  onSuccess?: () => void;
}

export function useRazorpayCheckout(options: UseRazorpayCheckoutOptions = {}) {
  const [activePlanLoading, setActivePlanLoading] = useState<BillingFrequency | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const startCheckout = useCallback(
    async (plan: BillingFrequency) => {
      setError(null);
      setSuccessMessage(null);
      setActivePlanLoading(plan);

      try {
        await loadRazorpayCheckoutScript();

        const createRes = await fetch("/api/subscriptions/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan }),
        });

        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData?.subscriptionId || !createData?.keyId) {
          throw new Error(createData?.error || "Could not create Razorpay subscription.");
        }

        if (!window.Razorpay) {
          throw new Error("Razorpay Checkout SDK did not initialize.");
        }

        const rzp = new window.Razorpay({
          key: createData.keyId,
          subscription_id: createData.subscriptionId,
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
            razorpay_subscription_id: string;
            razorpay_signature: string;
          }) => {
            setIsVerifying(true);
            setError(null);
            try {
              const verifyRes = await fetch("/api/subscriptions/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_subscription_id: response.razorpay_subscription_id,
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
              setSuccessMessage(
                `${plan === "MONTHLY" ? "Monthly (₹299/mo)" : "Yearly (₹2,999/yr)"} subscription activated!`
              );
              options.onSuccess?.();
            } catch (verifyErr: any) {
              setError(verifyErr?.message || "Subscription verification failed.");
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
          setActivePlanLoading(null);
        });

        rzp.open();
      } catch (err: any) {
        setError(err?.message || "Unable to open Razorpay Checkout.");
        setActivePlanLoading(null);
      }
    },
    [options]
  );

  return {
    startCheckout,
    activePlanLoading,
    isVerifying,
    isBusy: activePlanLoading !== null || isVerifying,
    error,
    setError,
    successMessage,
    setSuccessMessage,
  };
}
