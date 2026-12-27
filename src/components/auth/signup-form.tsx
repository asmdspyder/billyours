"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Receipt,
  AlertCircle,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
} from "lucide-react";
import { signupAction } from "@/actions/auth-actions";
import { AppLoader } from "@/components/ui/app-loader";
import { AppSelect } from "@/components/ui/app-select";
import { INDIAN_STATES } from "@/lib/billing-calculations";
import { normalizeAndValidateEmail } from "@/lib/email-validation";
import { normalizePhone } from "@/lib/phone-utils";

type SignupPlanChoice = "TRIAL" | "MONTHLY" | "YEARLY";

interface SignupFormProps {
  initialPlan?: SignupPlanChoice;
}

export function SignupForm({ initialPlan = "TRIAL" }: SignupFormProps) {
  const [selectedPlan, setSelectedPlan] = useState<SignupPlanChoice>(initialPlan);
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const emailCheck = normalizeAndValidateEmail(email);
  const showEmailError = emailTouched && email.trim().length > 0 && !emailCheck.valid;
  const normalizedPhone = normalizePhone(phone);
  const phoneDigits = normalizedPhone ? normalizedPhone.replace(/\D/g, "") : "";
  const isPhoneValid = Boolean(normalizedPhone && /^[1-9]\d{9,14}$/.test(phoneDigits));
  const showPhoneError = phoneTouched && phone.trim().length > 0 && !isPhoneValid;
  const passwordsEntered = password.length > 0 && confirmPassword.length > 0;
  const passwordsMismatch = passwordsEntered && password !== confirmPassword;
  const passwordsMatch = passwordsEntered && password.length >= 6 && password === confirmPassword;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setEmailTouched(true);
    setPhoneTouched(true);

    const validatedEmail = normalizeAndValidateEmail(email);
    if (!validatedEmail.valid) {
      setErrorMsg(validatedEmail.error || "Please enter a valid email address.");
      return;
    }

    if (!phone.trim() || !isPhoneValid || !normalizedPhone) {
      setErrorMsg("Please enter a valid 10-digit phone number.");
      return;
    }

    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match. Please re-enter the same password.");
      return;
    }

    const form = e.currentTarget;
    const formData = new FormData(form);
    formData.set("selectedPlan", selectedPlan);
    formData.set("email", validatedEmail.email);
    formData.set("phone", normalizedPhone);

    startTransition(async () => {
      const res = await signupAction(null, formData);
      if (res && !res.success) {
        setErrorMsg(res.error || "Failed to create account. Please try again.");
      }
    });
  };

  return (
    <div className="w-full max-w-lg md:max-w-2xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:p-10">
      {/* Brand */}
      <div className="text-center">
        <Link href="/" className="inline-flex items-center gap-2.5 mb-4 group">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/25 transition-transform group-hover:scale-105">
            <Receipt className="w-5 h-5 text-white" />
          </div>
          <span className="font-black text-2xl tracking-tight text-slate-900">
            Bill<span className="text-blue-600">Yours</span>
          </span>
        </Link>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Create your account
        </h1>
        <p className="text-slate-500 text-sm sm:text-base mt-1">
          Set up your shop and start billing in 2 minutes
        </p>
      </div>

      {/* Plan Choice: Free Trial (No card) or Direct Paid Plan */}
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Choose how to start
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              {
                value: "TRIAL",
                title: "7-Day Free Trial",
                price: "₹0",
                sub: "No payment needed",
              },
              {
                value: "MONTHLY",
                title: "Monthly Plan",
                price: "₹299/mo",
                sub: "30 days · Direct pay",
              },
              {
                value: "YEARLY",
                title: "Yearly Plan",
                price: "₹2,999/yr",
                sub: "365 days · Save 17%",
              },
            ] as const
          ).map((opt) => {
            const active = selectedPlan === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedPlan(opt.value)}
                className={`rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                  active
                    ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20"
                    : "border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${active ? "text-blue-700" : "text-slate-800"}`}>
                    {opt.title}
                  </span>
                  <span className={`text-xs font-black ${active ? "text-blue-600" : "text-slate-900"}`}>
                    {opt.price}
                  </span>
                </div>
                <span className="block text-[11px] text-slate-500 mt-0.5">{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-center gap-2.5 border border-red-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <input type="hidden" name="selectedPlan" value={selectedPlan} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-sm font-semibold text-slate-700">
              Login Email *
            </label>
            <input
              id="signup-email"
              type="email"
              name="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setEmailTouched(true)}
              aria-invalid={showEmailError ? "true" : undefined}
              placeholder="you@business.com"
              className={`w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:bg-white transition-all ${
                showEmailError
                  ? "border-red-400 focus:ring-red-500"
                  : "border-slate-200 focus:ring-blue-500"
              }`}
            />
            {showEmailError ? (
              <p className="text-xs text-red-600 font-medium">{emailCheck.error}</p>
            ) : (
              <p className="text-[11px] text-slate-500">
                Used to sign in to your account (also printed on bills unless changed later).
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-phone" className="block text-sm font-semibold text-slate-700">
              Phone Number *
            </label>
            <input
              id="signup-phone"
              type="tel"
              name="phone"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhoneTouched(true)}
              aria-invalid={showPhoneError ? "true" : undefined}
              placeholder="+91 98765 43210"
              className={`w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:bg-white transition-all ${
                showPhoneError
                  ? "border-red-400 focus:ring-red-500"
                  : "border-slate-200 focus:ring-blue-500"
              }`}
            />
            {showPhoneError && (
              <p className="text-xs text-red-600 font-medium">
                Please enter a valid 10-digit phone number.
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="w-full px-4 py-3 pr-11 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-confirm-password" className="block text-sm font-semibold text-slate-700">
              Re-enter Password *
            </label>
            <div className="relative">
              <input
                id="signup-confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                name="confirmPassword"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={passwordsMismatch ? "true" : undefined}
                placeholder="Re-enter password"
                className={`w-full px-4 py-3 pr-11 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:bg-white transition-all ${
                  passwordsMismatch
                    ? "border-red-400 focus:ring-red-500"
                    : passwordsMatch
                    ? "border-emerald-400 focus:ring-emerald-500"
                    : "border-slate-200 focus:ring-blue-500"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {passwordsMismatch && (
              <p className="text-xs text-red-600 font-medium">Passwords do not match.</p>
            )}
            {passwordsMatch && (
              <p className="text-xs text-emerald-600 font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Passwords match
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            <label htmlFor="signup-state" className="block text-sm font-semibold text-slate-700">
              State *
            </label>
            <AppSelect
              id="signup-state"
              name="state"
              defaultValue="Karnataka"
              ariaLabel="State"
              options={INDIAN_STATES.map((st) => ({ value: st, label: st }))}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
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
          : "Direct payment via UPI, Card, or Netbanking (No AutoPay)"}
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
