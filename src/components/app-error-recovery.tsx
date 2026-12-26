"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PageLoader } from "@/components/ui/page-loader";
import {
  isDeploymentSkewError,
  recentlyAutoReloaded,
  triggerSafeAutoReload,
} from "@/lib/deployment-skew";

interface AppErrorRecoveryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export function AppErrorRecovery({ error, reset }: AppErrorRecoveryProps) {
  const isSkew = isDeploymentSkewError(error);
  const [isAutoReloading, setIsAutoReloading] = useState(
    () => isSkew && !recentlyAutoReloaded()
  );

  useEffect(() => {
    if (isSkew && triggerSafeAutoReload()) {
      setIsAutoReloading(true);
    }
  }, [isSkew]);

  if (isAutoReloading) {
    return (
      <div className="flex min-h-[60vh] flex-1 items-center justify-center p-6">
        <div className="rounded-2xl border border-slate-200 bg-white px-8 pb-5 pt-6 shadow-xl">
          <PageLoader label="Updating to latest version" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm space-y-4">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          <RefreshCw className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-base font-bold text-slate-900">
            {isSkew ? "A new update is ready" : "Something went wrong"}
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            {isSkew
              ? "BillYours was updated in the background. Refresh once to load the latest version."
              : "Please refresh to continue. Your saved bills and drafts remain safe."}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh App</span>
          </button>
          {!isSkew && (
            <button
              type="button"
              onClick={reset}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              Try Again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
