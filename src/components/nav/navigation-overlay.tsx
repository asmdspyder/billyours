"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/page-loader";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { setPendingNavigation, usePendingNavigation } from "./navigation-state";

/** Safety net: never leave the page blocked if a navigation is cancelled or fails. */
const MAX_PENDING_MS = 15_000;

const INTERACTIVE_SELECTOR = "a[href], button, input, select, textarea, label, summary, [role='button']";

/**
 * Returns the destination when a click will navigate to another page of this app:
 * a plain left click on a same-origin link (no new tab, download or modifier key)
 * whose target differs from the current URL by more than its hash. Otherwise null.
 */
function getNavigationTarget(event: MouseEvent): URL | null {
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
  return isSamePage ? null : url;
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
  const [finishAfterCycle, setFinishAfterCycle] = useState(false);

  useEffect(() => {
    // Capture phase: Next's <Link> calls preventDefault() itself, so a bubbling
    // listener could not tell a link navigation apart from a cancelled click.
    const handleClick = (event: MouseEvent) => {
      const target = getNavigationTarget(event);
      if (target) setPendingNavigation(target.pathname);
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, []);

  // Keep the overlay until the receipt finishes its current cycle, so it is not
  // cut off halfway through printing when a route finishes quickly.
  useEffect(() => {
    if (previousRouteKey.current === routeKey) return;
    previousRouteKey.current = routeKey;
    if (!isNavigating) return;

    if (showLoader && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFinishAfterCycle(true);
    } else {
      setPendingNavigation(null);
    }
  }, [isNavigating, routeKey, showLoader]);

  useEffect(() => {
    if (!isNavigating) return;
    const timeout = window.setTimeout(() => setPendingNavigation(null), MAX_PENDING_MS);
    return () => window.clearTimeout(timeout);
  }, [isNavigating]);

  const handleCycleComplete = () => {
    if (!finishAfterCycle) return;
    setFinishAfterCycle(false);
    setPendingNavigation(null);
  };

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
        <PageLoader paused={!showLoader} onCycleComplete={handleCycleComplete} />
      </div>
    </div>
  );
}
