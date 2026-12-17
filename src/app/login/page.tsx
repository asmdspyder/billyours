import type { Metadata } from "next";
import { createPublicPageMetadata } from "@/lib/seo";
import { getCurrentSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { AppTypography } from "@/components/app-typography";

export const metadata: Metadata = createPublicPageMetadata({
  title: "Sign In — BillYours",
  description:
    "Sign in to your BillYours business billing account to create bills, print receipts, and track daily sales.",
  path: "/login",
});

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ reason?: string | string[] }>;
}) {
  const session = await getCurrentSession();
  if (session) {
    if (session.user.role === "ADMIN" && !session.account) {
      redirect("/admin");
    }
    if (session.account) {
      redirect("/app/billing");
    }
    redirect("/signup");
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const rawReason = Array.isArray(resolvedParams?.reason)
    ? resolvedParams?.reason[0]
    : resolvedParams?.reason;
  const sessionNotice =
    rawReason === "signed_out"
      ? "You were signed out because your account was logged in on another device, or your session ended. Please sign in again."
      : null;

  return (
    <AppTypography>
      <div className="auth-shell min-h-screen bg-[#faf7f0] flex flex-col">
        {/* Minimal header */}
        <header className="px-5 py-4">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
              <Receipt className="w-4 h-4 text-white" />
            </div>
            <span className="font-black text-slate-900 text-base">BillYours</span>
          </Link>
        </header>

        <div className="flex-1 flex items-center justify-center p-5">
          <LoginForm sessionNotice={sessionNotice} />
        </div>
      </div>
    </AppTypography>
  );
}
