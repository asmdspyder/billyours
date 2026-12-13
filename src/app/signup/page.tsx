import type { Metadata } from "next";
import { createPublicPageMetadata } from "@/lib/seo";
import { getCurrentSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/signup-form";
import Link from "next/link";
import { Receipt } from "lucide-react";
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
  if (session) {
    redirect("/app/billing");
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
