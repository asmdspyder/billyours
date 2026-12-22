"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/page-loader";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { setPendingNavigation, usePendingNavigation } from "./navigation-state";

/** Safety net: never leave the page blocked if a navigation is cancelled or fails. */
const MAX_PENDING_MS = 8_000;

const INTERACTIVE_SELECTOR = "a[href], button, input, select, textarea, label, summary, [role='button']";

/**
 * Returns the destination when a click will navigate to another page of this app:
 * a plain left click on a same-origin link (no new tab, download or modifier key),
 * plus whether it resolves to the current URL.
 */
function classifyLinkClick(event: MouseEvent): { url: URL; isSamePage: boolean } | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if (!(event.target instanceof Element)) return null;

  const anchor = event.target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  // A button or field nested inside the link handles the click itself.
  if (event.target.closest(INTERACTIVE_SELECTOR) !== anchor) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;

  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const isSamePage = url.pathname === window.location.pathname && url.search === window.location.search;
  return { url, isSamePage };
}

/**
 * The single page-transition indicator: while a link navigation is in flight it
 * blurs the content area and shows one loader, until the next page has rendered.
 * Render it inside a `relative` container (the app's <main>).
 */
export function NavigationOverlay() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const pendingNavigation = usePendingNavigation();
  const isNavigating = pendingNavigation !== null;
  // Cached or fast pages render before this flips, so they appear with no loader at all.
  const showLoader = useDelayedFlag(isNavigating);
  const previousRouteKey = useRef(routeKey);

  useEffect(() => {
    // Capture phase: Next's <Link> calls preventDefault() itself, so a bubbling
    // listener could not tell a link navigation apart from a cancelled click.
    const handleClick = (event: MouseEvent) => {
      const target = classifyLinkClick(event);
      if (!target) return;
      // Clicking back to the already-active route cancels an in-flight transition.
      if (target.isSamePage) {
        setPendingNavigation(null);
      } else {
        setPendingNavigation(target.url.pathname);
      }
    };
    const handlePopState = () => setPendingNavigation(null);
    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  // Dismiss the overlay immediately once the destination route has rendered so
  // users never wait on an extra animation cycle after the page is already ready.
  useEffect(() => {
    if (previousRouteKey.current === routeKey) return;
    previousRouteKey.current = routeKey;
    if (isNavigating) {
      setPendingNavigation(null);
    }
  }, [isNavigating, routeKey]);

  useEffect(() => {
    if (!isNavigating) return;
    const timeout = window.setTimeout(() => setPendingNavigation(null), MAX_PENDING_MS);
    return () => window.clearTimeout(timeout);
  }, [isNavigating]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!showLoader}
      className={cn(
        "no-print absolute inset-0 z-30 flex items-center justify-center bg-white/40 backdrop-blur-[3px] transition-[opacity,visibility] duration-150",
        showLoader ? "visible opacity-100" : "invisible opacity-0"
      )}
    >
      <div
        className={cn(
          "rounded-2xl border border-slate-200 bg-white px-8 pb-5 pt-6 shadow-xl transition-transform duration-200 ease-out",
          showLoader ? "scale-100" : "scale-95"
        )}
      >
        {/* Paused while hidden, so the idle overlay costs nothing and still fades out intact. */}
        <PageLoader paused={!showLoader} />
      </div>
    </div>
  );
}
