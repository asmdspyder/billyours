"use client";

import { useEffect } from "react";

const NON_TEXT_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "image",
  "hidden",
  "range",
  "color",
]);

function isMobileViewport(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}

function isEditableField(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target.hasAttribute("disabled") || target.hasAttribute("readonly")) return false;

  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true;
  }

  if (target instanceof HTMLInputElement) {
    const type = (target.type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }

  return target.isContentEditable;
}

function findScrollableAncestors(el: HTMLElement): HTMLElement[] {
  const scrollables: HTMLElement[] = [];
  let current: HTMLElement | null = el.parentElement;

  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      current.scrollHeight > current.clientHeight + 1
    ) {
      scrollables.push(current);
    }
    current = current.parentElement;
  }

  return scrollables;
}

function ensureElementVisibleAboveKeyboard(el: HTMLElement) {
  if (!isMobileViewport() || !document.contains(el)) return;

  const vv = window.visualViewport;
  const vvHeight = vv ? vv.height : window.innerHeight;
  const vvTop = vv ? vv.offsetTop : 0;

  const insideModal = Boolean(el.closest('[role="dialog"], .app-modal, .mobile-kb-modal-card'));
  const safeTop = vvTop + (insideModal ? 12 : 68);
  const safeBottom = vvTop + vvHeight - 20;

  const rect = el.getBoundingClientRect();
  if (rect.top >= safeTop && rect.bottom <= safeBottom) {
    return;
  }

  let delta = 0;
  if (rect.bottom > safeBottom) {
    delta = rect.bottom - safeBottom + 14;
    // Never push the input's top edge above safeTop when scrolling down
    if (rect.height < safeBottom - safeTop) {
      delta = Math.min(delta, rect.top - safeTop);
    }
  } else if (rect.top < safeTop) {
    delta = rect.top - safeTop - 12;
  }

  if (Math.abs(delta) <= 4) return;

  let remaining = delta;
  const ancestors = findScrollableAncestors(el);

  for (const parent of ancestors) {
    if (Math.abs(remaining) <= 2) break;
    if (remaining > 0) {
      const available = parent.scrollHeight - parent.clientHeight - parent.scrollTop;
      if (available > 0) {
        const step = Math.min(remaining, available);
        parent.scrollBy({ top: step, behavior: "smooth" });
        remaining -= step;
      }
    } else {
      const available = parent.scrollTop;
      if (available > 0) {
        const step = Math.max(remaining, -available);
        parent.scrollBy({ top: step, behavior: "smooth" });
        remaining -= step;
      }
    }
  }

  if (Math.abs(remaining) > 4 && document.documentElement.scrollHeight > window.innerHeight) {
    window.scrollBy({ top: remaining, behavior: "smooth" });
  }
}

export function MobileKeyboardGuard() {
  useEffect(() => {
    const root = document.documentElement;
    let activeEl: HTMLElement | null = null;
    let blurTimer: number | null = null;
    let settleTimers: number[] = [];
    let lastInnerHeight = window.innerHeight;
    let lastKbOpen = false;

    const clearSettleTimers = () => {
      for (const id of settleTimers) {
        window.clearTimeout(id);
      }
      settleTimers = [];
    };

    const resetKeyboardCss = () => {
      root.style.setProperty("--mobile-kb-offset", "0px");
      root.classList.remove("mobile-keyboard-open");
      root.classList.remove("mobile-input-focused");
      lastKbOpen = false;
    };

    const updateVisualViewport = () => {
      if (!isMobileViewport()) {
        resetKeyboardCss();
        lastInnerHeight = window.innerHeight;
        return;
      }

      const currentInnerHeight = window.innerHeight;
      const vv = window.visualViewport;
      if (!vv) {
        lastInnerHeight = currentInnerHeight;
        return;
      }

      const kbHeight = Math.max(0, Math.round(currentInnerHeight - vv.height - vv.offsetTop));
      const isKbOpen = kbHeight > 80;
      if (isKbOpen) {
        root.style.setProperty("--mobile-kb-offset", `${kbHeight}px`);
        root.classList.add("mobile-keyboard-open");
      } else {
        root.style.setProperty("--mobile-kb-offset", "0px");
        root.classList.remove("mobile-keyboard-open");
      }

      // If the user dismissed the virtual keyboard manually (e.g. Android back gesture)
      // while the field still holds focus, restore bottom nav cleanly.
      const heightRestored = currentInnerHeight - lastInnerHeight > 100;
      const kbClosed = (lastKbOpen && !isKbOpen) || heightRestored;
      if (kbClosed && root.classList.contains("mobile-input-focused")) {
        root.classList.remove("mobile-input-focused");
      }

      lastKbOpen = isKbOpen;
      lastInnerHeight = currentInnerHeight;

      if (activeEl && document.contains(activeEl) && root.classList.contains("mobile-input-focused")) {
        window.requestAnimationFrame(() => {
          if (activeEl) ensureElementVisibleAboveKeyboard(activeEl);
        });
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!isMobileViewport()) return;
      if (!isEditableField(event.target)) return;

      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }

      activeEl = event.target;
      root.classList.add("mobile-input-focused");
      updateVisualViewport();

      clearSettleTimers();
      settleTimers.push(
        window.setTimeout(() => {
          if (activeEl) ensureElementVisibleAboveKeyboard(activeEl);
        }, 80),
        window.setTimeout(() => {
          updateVisualViewport();
          if (activeEl) ensureElementVisibleAboveKeyboard(activeEl);
        }, 320)
      );
    };

    const handleFocusOut = (event: FocusEvent) => {
      if (!isEditableField(event.target)) return;

      const nextTarget = event.relatedTarget;
      if (isEditableField(nextTarget)) {
        return;
      }

      clearSettleTimers();
      // Delay clearing mobile-input-focused slightly so button taps right after typing
      // land cleanly before the bottom mobile nav bar reappears.
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (!isEditableField(document.activeElement)) {
          activeEl = null;
          root.classList.remove("mobile-input-focused");
          updateVisualViewport();
        }
      }, 180);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    window.visualViewport?.addEventListener("resize", updateVisualViewport);
    window.visualViewport?.addEventListener("scroll", updateVisualViewport);
    window.addEventListener("resize", updateVisualViewport);

    return () => {
      clearSettleTimers();
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.visualViewport?.removeEventListener("resize", updateVisualViewport);
      window.visualViewport?.removeEventListener("scroll", updateVisualViewport);
      window.removeEventListener("resize", updateVisualViewport);
      resetKeyboardCss();
    };
  }, []);

  return null;
}
