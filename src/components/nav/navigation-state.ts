import { useSyncExternalStore } from "react";

/**
 * Shared state for an in-flight page navigation: the pathname being navigated to,
 * or null when idle. Set by <NavigationOverlay /> when a link is clicked and read
 * by the navbar so the clicked tab is highlighted immediately, before the new page
 * has finished loading.
 */

let pendingPathname: string | null = null;
const listeners = new Set<() => void>();

export function setPendingNavigation(pathname: string | null): void {
  if (pendingPathname === pathname) return;
  pendingPathname = pathname;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => pendingPathname;
const getServerSnapshot = () => null;

/** The pathname currently being navigated to, or null when no navigation is pending. */
export function usePendingNavigation(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
