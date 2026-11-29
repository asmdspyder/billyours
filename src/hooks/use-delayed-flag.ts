"use client";

import { useEffect, useState } from "react";

/**
 * How long work must take before a loader is shown. Anything faster (cached
 * pages, quick responses) completes without a loader flashing on screen.
 */
export const LOADER_DELAY_MS = 250;

/**
 * Returns true only once `active` has stayed true for `delayMs`, and false as
 * soon as `active` turns false. Use it to show loaders only for slow work.
 */
export function useDelayedFlag(active: boolean, delayMs: number = LOADER_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);

  // Reset as soon as the work finishes (adjusting state during render).
  if (!active && elapsed) setElapsed(false);

  useEffect(() => {
    if (!active) return;
    const timeout = window.setTimeout(() => setElapsed(true), delayMs);
    return () => window.clearTimeout(timeout);
  }, [active, delayMs]);

  return active && elapsed;
}
