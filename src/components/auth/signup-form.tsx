"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Receipt, AlertCircle, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { signupAction } from "@/actions/auth-actions";
import { AppLoader } from "@/components/ui/app-loader";
import { AppSelect } from "@/components/ui/app-select";

type SignupPlanChoice = "TRIAL" | "MONTHLY" | "YEARLY";

interface SignupFormProps {
  initialPlan?: SignupPlanChoice;
}

export function SignupForm({ initialPlan = "TRIAL" }: SignupFormProps) {
  const [selectedPlan, setSelectedPlan] = useState<SignupPlanChoice>(initialPlan);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const form = e.currentTarget;
    const formData = new FormData(form);
    formData.set("selectedPlan", selectedPlan);

    startTransition(async () => {
      const res = await signupAction(null, formData);
      if (res && !res.success) {
        setErrorMsg(res.error || "Failed to create account. Please try again.");
      }
    });
  };

  return (
    <div className="w-full max-w-sm space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      {/* Brand */}
      <div className="text-center">
        <Link href="/" className="inline-flex items-center gap-2.5 mb-5 group">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/25 transition-transform group-hover:scale-105">
            <Receipt className="w-5 h-5 text-white" />
          </div>
          <span className="font-black text-2xl tracking-tight text-slate-900">
            Bill<span className="text-blue-600">Yours</span>
          </span>
        </Link>
        <h1 className="text-2xl font-black text-slate-900">Create your account</h1>
        <p className="text-slate-500 text-sm mt-1">Set up your shop and start billing in 2 minutes</p>
      </div>

      {/* Plan Choice: Free Trial (No card) or Direct Paid Plan */}
      <div className="space-y-1.5">
        <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Choose how to start
        </span>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
          {(
            [
              { value: "TRIAL", title: "7-Day Trial", sub: "Free" },
              { value: "MONTHLY", title: "Monthly", sub: "₹299/mo" },
              { value: "YEARLY", title: "Yearly", sub: "₹2,999/yr" },
            ] as const
          ).map((opt) => {
            const active = selectedPlan === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedPlan(opt.value)}
                className={`rounded-lg px-2 py-2 text-center transition-all cursor-pointer ${
                  active
                    ? "bg-white text-blue-600 shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900 font-medium"
                }`}
              >
                <span className="block text-[11px] leading-tight">{opt.title}</span>
                <span className="block text-[10px] text-slate-400 mt-0.5">{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-center gap-2.5 border border-red-100">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <input type="hidden" name="selectedPlan" value={selectedPlan} />
        <div className="space-y-1.5">
          <label htmlFor="signup-business-name" className="block text-sm font-semibold text-slate-700">
            Business / Shop Name *
          </label>
          <input
            id="signup-business-name"
            type="text"
            name="businessName"
            required
            placeholder="Enter business name"
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-owner-name" className="block text-sm font-semibold text-slate-700">
            Owner&apos;s Full Name *
          </label>
          <input
            id="signup-owner-name"
            type="text"
            name="ownerName"
            required
            placeholder="Enter your name"
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="block text-sm font-semibold text-slate-700">
            Business Email *
          </label>
          <input
            id="signup-email"
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@business.com"
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-password" className="block text-sm font-semibold text-slate-700">
            Password *
          </label>
          <div className="relative">
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Min. 6 characters"
              className="w-full px-4 py-3 pr-11 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-business-type" className="block text-sm font-semibold text-slate-700">
            Business Type
          </label>
          <AppSelect
            id="signup-business-type"
            name="businessType"
            defaultValue="retail"
            ariaLabel="Business Type"
            options={[
              { value: "retail", label: "Retail Shop / Grocery" },
              { value: "restaurant", label: "Restaurant / Cafe / Food" },
              { value: "salon", label: "Salon / Spa / Beauty" },
              { value: "service", label: "Services / Repairs / Tailoring" },
              { value: "other", label: "Other Business" },
            ]}
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-phone" className="block text-sm font-semibold text-slate-700">
            Phone Number <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="signup-phone"
            type="tel"
            name="phone"
            placeholder="+91 98765 43210"
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {isPending ? (
            <AppLoader size="sm" tone="current" label="Setting up your shop..." />
          ) : selectedPlan === "MONTHLY" ? (
            "Create Account & Subscribe ₹299/mo"
          ) : selectedPlan === "YEARLY" ? (
            "Create Account & Subscribe ₹2,999/yr"
          ) : (
            "Create Account & Start 7-Day Free Trial"
          )}
        </button>
      </form>

      <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
        {selectedPlan === "TRIAL"
          ? "7-day full access · No payment details needed"
          : "Secure recurring billing via Razorpay"}
      </div>

      <p className="text-center text-sm text-slate-500 border-t border-slate-100 pt-4">
        Already have an account?{" "}
        <Link href="/login" className="font-bold text-blue-600 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
