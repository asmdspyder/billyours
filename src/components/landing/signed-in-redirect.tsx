"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageLoader } from "@/components/ui/page-loader";

export function SignedInRedirect({ href }: { href: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(href);
  }, [href, router]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#faf7f0] p-6">
      <div className="rounded-2xl border border-slate-200 bg-white px-8 pb-5 pt-6 shadow-xl">
        <PageLoader label="Loading" />
      </div>
    </main>
  );
}
