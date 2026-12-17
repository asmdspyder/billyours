"use client";

import { Suspense, useActionState, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Receipt, CheckCircle2, ArrowLeft, AlertCircle } from "lucide-react";
import { AppTypography } from "@/components/app-typography";
import { AppLoader } from "@/components/ui/app-loader";
import { resetPasswordWithOtpAction } from "@/actions/auth-actions";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(() => searchParams.get("email") || "");
  const [code, setCode] = useState(() => searchParams.get("code") || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [state, formAction, isPending] = useActionState(resetPasswordWithOtpAction, null);

  useEffect(() => {
    const qEmail = searchParams.get("email");
    const qCode = searchParams.get("code");
    if (qEmail && !email) setEmail(qEmail);
    if (qCode && !code) setCode(qCode);
  }, [searchParams, email, code]);

  return (
    <div className="w-full max-w-md bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-xl space-y-6">
      <div className="text-center space-y-1">
        <Link href="/" className="inline-flex items-center gap-2 mb-2">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black shadow-sm">
            <Receipt className="w-6 h-6" />
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-slate-900">BillYours</span>
        </Link>
        <h1 className="text-xl font-bold text-slate-900">Set New Password</h1>
        <p className="text-xs text-slate-500">
          Enter the 6-digit code sent to your email and choose a new password
        </p>
      </div>

      {state?.success ? (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-center text-xs text-emerald-900">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="font-bold text-sm">Password Updated!</p>
          <p>You can now sign in using your new password.</p>
          <div className="pt-2">
            <Link
              href="/login"
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl inline-block"
            >
              Sign In Now
            </Link>
          </div>
        </div>
      ) : (
        <form action={formAction} className="space-y-4 text-xs">
          {state?.error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2 font-medium">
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@business.com"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              6-Digit Verification Code
            </label>
            <input
              type="text"
              name="code"
              inputMode="numeric"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              className="w-full px-3.5 py-2.5 text-base tracking-[0.35em] font-mono font-bold text-center bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">New Password</label>
            <input
              type="password"
              name="newPassword"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Confirm New Password</label>
            <input
              type="password"
              name="confirmPassword"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {isPending && <AppLoader size="xs" tone="current" decorative />}
            <span>{isPending ? "Updating..." : "Update Password"}</span>
          </button>
        </form>
      )}

      <div className="text-center text-xs text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
        <Link href="/login" className="hover:text-slate-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </Link>
        <Link href="/forgot-password" className="text-blue-600 font-semibold hover:underline">
          Resend code
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <AppTypography>
      <div className="auth-shell min-h-screen bg-[#faf7f0] flex items-center justify-center p-4">
        <Suspense fallback={<div className="w-full max-w-md h-80 rounded-2xl bg-white border border-slate-200" />}>
          <ResetPasswordInner />
        </Suspense>
      </div>
    </AppTypography>
  );
}
