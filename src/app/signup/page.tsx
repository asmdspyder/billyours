import type { Metadata } from "next";
import { createPublicPageMetadata } from "@/lib/seo";
import { getCurrentSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/signup-form";
import { logoutAction } from "@/actions/auth-actions";
import Link from "next/link";
import { Receipt, AlertCircle, LogOut } from "lucide-react";
import { AppTypography } from "@/components/app-typography";

export const metadata: Metadata = createPublicPageMetadata({
  title: "Start Free — BillYours",
  description:
    "Create your free BillYours account in 2 minutes. Get a 7-day full access trial for fast billing, thermal printing, and WhatsApp receipts.",
  path: "/signup",
});

interface SignupPageProps {
  searchParams?: Promise<{ plan?: string | string[] }>;
}

export default async function SignupPage(props: SignupPageProps) {
  const session = await getCurrentSession();
  if (session?.user.role === "ADMIN" && !session.account) {
    redirect("/admin");
  }
  if (session?.account) {
    redirect("/app/billing");
  }

  // Break any redirect loop if a signed-in user has no linked business account membership
  if (session && !session.account) {
    return (
      <AppTypography>
        <div className="auth-shell min-h-screen bg-[#faf7f0] flex flex-col">
          <header className="px-5 py-4">
            <Link href="/?home=1" className="inline-flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
                <Receipt className="w-4 h-4 text-white" />
              </div>
              <span className="font-black text-slate-900 text-base">BillYours</span>
            </Link>
          </header>

          <div className="flex-1 flex items-center justify-center px-5 py-8">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-950">No Business Account Linked</h1>
              <p className="text-xs leading-relaxed text-slate-600">
                You are currently signed in as{" "}
                <strong className="text-slate-900">{session.user.email}</strong>, which is not
                linked to any active business account.
              </p>
              <p className="rounded-xl border border-slate-200 bg-[#faf7f0] p-3 text-xs leading-relaxed text-slate-600">
                If you updated <strong>Email Printed on Bills</strong> in Account settings, note
                that it is only printed on receipts — please sign in using your{" "}
                <strong>Sign-In Login Email</strong> instead.
              </p>
              <form action={logoutAction} className="pt-1">
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out &amp; Use Another Email</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      </AppTypography>
    );
  }

  const resolvedParams = props.searchParams ? await props.searchParams : {};
  const rawPlan = Array.isArray(resolvedParams.plan)
    ? resolvedParams.plan[0]
    : resolvedParams.plan;
  const upperPlan = rawPlan?.trim().toUpperCase();
  const initialPlan: "TRIAL" | "MONTHLY" | "YEARLY" =
    upperPlan === "MONTHLY" || upperPlan === "YEARLY" ? upperPlan : "TRIAL";

  return (
    <AppTypography>
      <div className="auth-shell min-h-screen bg-[#faf7f0] flex flex-col">
        <header className="px-5 py-4">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
              <Receipt className="w-4 h-4 text-white" />
            </div>
            <span className="font-black text-slate-900 text-base">BillYours</span>
          </Link>
        </header>

        <div className="flex-1 flex items-start sm:items-center justify-center px-5 py-8">
          <SignupForm initialPlan={initialPlan} />
        </div>
      </div>
    </AppTypography>
  );
}
