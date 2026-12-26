"use client";

import { useEffect, useRef } from "react";
import { isDeploymentSkewError, triggerSafeAutoReload } from "@/lib/deployment-skew";

const CLIENT_BUILD_ID = process.env.NEXT_PUBLIC_APP_BUILD_ID || "";
const MIN_CHECK_INTERVAL_MS = 30_000;
const BACKGROUND_POLL_INTERVAL_MS = 5 * 60_000;

function hasActiveUserInputOrDialog(): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    (active instanceof HTMLElement && active.isContentEditable)
  ) {
    return true;
  }
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

/**
 * Keeps installed PWAs and long-lived browser tabs synchronized with new Vercel
 * deployments without requiring manual refreshes or showing deployment-skew errors.
 *
 * - On resume (`visibilitychange` / `pageshow` / `online`) after a new deploy, reloads
 *   immediately if the user isn't mid-input, or queues a seamless hard navigation on
 *   their next menu/link click.
 * - Catches runtime ChunkLoadError / stale Server Action errors and self-heals once.
 */
export function DeploymentUpdateGuard() {
  const lastCheckAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const updatePendingRef = useRef<boolean>(false);

  useEffect(() => {
    if (!CLIENT_BUILD_ID) return;

    const checkForUpdate = async (reason: "resume" | "poll") => {
      if (inFlightRef.current || updatePendingRef.current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;

      const now = Date.now();
      if (now - lastCheckAtRef.current < MIN_CHECK_INTERVAL_MS) return;

      inFlightRef.current = true;
      lastCheckAtRef.current = now;

      try {
        const res = await fetch("/api/version", {
          cache: "no-store",
          signal: AbortSignal.timeout(4_000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (!data?.buildId || data.buildId === CLIENT_BUILD_ID) return;

        updatePendingRef.current = true;

        // Also nudge any registered PWA service worker to fetch updates.
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.update())
            .catch(() => {});
        }

        // On app resume (e.g., opening PWA the next morning), reload immediately
        // unless the user is actively typing or has a modal open.
        if (reason === "resume" && !hasActiveUserInputOrDialog()) {
          triggerSafeAutoReload();
        }
      } catch {
        // Ignore transient offline/timeout failures during background checks.
      } finally {
        inFlightRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate("resume");
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted || document.visibilityState === "visible") {
        void checkForUpdate("resume");
      }
    };

    const handleOnline = () => {
      void checkForUpdate("resume");
    };

    // If an update is waiting while the user was busy, apply it seamlessly on the
    // very next link/tab click via hard navigation instead of a stale RSC transition.
    const handleLinkClick = (event: MouseEvent) => {
      if (!updatePendingRef.current) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;

      event.preventDefault();
      event.stopPropagation();
      triggerSafeAutoReload(url.href);
    };

    const handleWindowError = (event: ErrorEvent) => {
      if (isDeploymentSkewError(event.error || event.message)) {
        triggerSafeAutoReload();
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isDeploymentSkewError(event.reason)) {
        triggerSafeAutoReload();
      }
    };

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkForUpdate("poll");
      }
    }, BACKGROUND_POLL_INTERVAL_MS);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", handleOnline);
    document.addEventListener("click", handleLinkClick, true);
    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.clearInterval(pollInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("click", handleLinkClick, true);
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  return null;
}
