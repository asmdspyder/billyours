"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Receipt, ArrowLeft, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";
import { AppTypography } from "@/components/app-typography";
import { AppLoader } from "@/components/ui/app-loader";
import { requestPasswordResetAction } from "@/actions/auth-actions";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [state, formAction, isPending] = useActionState(requestPasswordResetAction, null);

  return (
    <AppTypography>
      <div className="auth-shell min-h-screen bg-[#faf7f0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <Link href="/" className="inline-flex items-center gap-2 mb-2">
              <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black shadow-sm">
                <Receipt className="w-5 h-5" />
              </div>
              <span className="font-extrabold text-2xl tracking-tight text-slate-900">BillYours</span>
            </Link>
            <h1 className="text-xl font-bold text-slate-900">Reset your password</h1>
            <p className="text-xs text-slate-500">
              Enter your Sign-In Login Email to receive a 6-digit verification code
            </p>
          </div>

          {state?.success ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3 text-center text-xs text-emerald-900">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="font-bold text-sm">Check your inbox</p>
              <p className="leading-relaxed">
                If an account exists for <strong>{state.email || email}</strong>, we have sent a
                6-digit reset code.
              </p>
              <div className="pt-1">
                <Link
                  href={`/reset-password?email=${encodeURIComponent(state.email || email)}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
                >
                  <span>Enter 6-Digit Code</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <form action={formAction} className="space-y-4 text-xs">
              {state?.error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{state.error}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sign-In Login Email
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="you@business.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isPending && <AppLoader size="xs" tone="current" decorative />}
                <span>{isPending ? "Sending Code..." : "Send 6-Digit Reset Code"}</span>
              </button>
            </form>
          )}

          <div className="text-center text-xs text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
            <Link href="/login" className="hover:text-slate-700 inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
            <Link href="/reset-password" className="text-blue-600 font-semibold hover:underline">
              Already have a code?
            </Link>
          </div>
        </div>
      </div>
    </AppTypography>
  );
}
