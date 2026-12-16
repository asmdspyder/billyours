"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  History,
  LayoutDashboard,
  Package,
  PlusCircle,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";

export const OPEN_WALKTHROUGH_EVENT = "billyours:open-walkthrough";

export interface AppWalkthroughProps {
  accountId: string;
  sessionId: string;
  businessName: string;
  ownerName: string;
  subscriptionStatus: "TRIAL" | "ACTIVE" | "EXPIRED";
  planLabel: string | null;
  daysRemaining: number;
  hasAddedItems: boolean;
  hasCreatedBills: boolean;
  membershipRole: "OWNER" | "STAFF" | null;
  isImpersonating: boolean;
}

interface WalkthroughStep {
  id: string;
  targetTourId?: string;
  badge?: string;
  title: string;
  description: string;
  highlightNote?: string;
  icon: typeof Sparkles;
  iconClass: string;
  isStartHere?: boolean;
}

interface AnchorLayout {
  rectTop: number;
  rectLeft: number;
  rectWidth: number;
  rectHeight: number;
  cardTop?: number;
  cardBottom?: number;
  cardLeft: number;
  cardWidth: number;
  arrowLeft: number;
  isBottomNav: boolean;
  overlayTop: number;
  overlayBottom: number;
}

export function dispatchOpenWalkthrough(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_WALKTHROUGH_EVENT));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function AppWalkthrough({
  businessName,
  ownerName,
  subscriptionStatus,
  planLabel,
  daysRemaining,
  hasAddedItems,
  hasCreatedBills,
  membershipRole,
}: AppWalkthroughProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [anchor, setAnchor] = useState<AnchorLayout | null>(null);

  const firstName = useMemo(() => {
    const trimmed = ownerName?.trim();
    if (!trimmed) return "there";
    return trimmed.split(/\s+/)[0];
  }, [ownerName]);

  const planBadge = useMemo(() => {
    if (subscriptionStatus === "TRIAL") {
      return daysRemaining <= 1
        ? "Free Trial"
        : `7-Day Free Trial · ${daysRemaining}d left`;
    }
    if (subscriptionStatus === "ACTIVE") {
      return `${planLabel ? `${planLabel} ` : ""}Paid Plan`;
    }
    return "Quick Tour";
  }, [subscriptionStatus, planLabel, daysRemaining]);

  const steps: WalkthroughStep[] = useMemo(
    () => [
      {
        id: "welcome",
        badge: planBadge,
        title: `Welcome, ${firstName}!`,
        description: `Here is a quick 20-second guide to every menu in ${businessName} so you can start billing right away.`,
        icon: Sparkles,
        iconClass: "bg-blue-500/20 text-blue-300 border-blue-400/30",
      },
      {
        id: "new-bill",
        targetTourId: "nav-billing",
        title: "New Bill",
        description:
          "Your counter screen for making bills. Tap items, add a customer phone if needed, and complete a bill in seconds.",
        highlightNote: "Tap items → Cash / UPI / Card → Complete Bill",
        icon: PlusCircle,
        iconClass: "bg-blue-500/20 text-blue-300 border-blue-400/30",
      },
      {
        id: "dashboard",
        targetTourId: "nav-dashboard",
        title: "Dashboard",
        description:
          "Your live business summary. Check today's sales, bill count, top items, and Cash vs. UPI collections.",
        highlightNote: "Today · Last 7 Days · Monthly sales totals",
        icon: LayoutDashboard,
        iconClass: "bg-indigo-500/20 text-indigo-300 border-indigo-400/30",
      },
      {
        id: "bills",
        targetTourId: "nav-bills",
        title: "Bills",
        description:
          "All your completed bills are saved here. Search any bill to print a receipt or share on WhatsApp.",
        highlightNote: "58/80mm thermal · A4 invoice · 1-tap WhatsApp",
        icon: History,
        iconClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30",
      },
      {
        id: "items",
        targetTourId: "nav-items",
        badge: "Start here first",
        isStartHere: true,
        title: "Items",
        description:
          "Save the products or services you sell here once with their prices (and optional GST). After this, billing takes 10 seconds.",
        highlightNote: "Add your products here first to unlock 1-tap billing",
        icon: Package,
        iconClass: "bg-amber-500/20 text-amber-300 border-amber-400/30",
      },
      {
        id: "customers",
        targetTourId: "nav-customers",
        title: "Customers",
        description:
          "Regular buyers are saved automatically when you enter their phone number on a bill. View their visits and past bills here.",
        highlightNote: "Phone auto-lookup · Full purchase history",
        icon: Users,
        iconClass: "bg-sky-500/20 text-sky-300 border-sky-400/30",
      },
      {
        id: "staff",
        targetTourId: "nav-staff",
        title: "Staff",
        description:
          "Add your counter staff or cashiers here so every bill records who created it.",
        highlightNote: "Track bills handled by each team member",
        icon: UserCheck,
        iconClass: "bg-violet-500/20 text-violet-300 border-violet-400/30",
      },
      {
        id: "settings",
        targetTourId: "nav-settings",
        title: "Settings",
        description:
          membershipRole === "STAFF"
            ? "Owners manage shop details shown on bills, receipt print format (Thermal or A4), and plan payments here."
            : "Add your shop address, phone, and GSTIN for receipts, choose Thermal or A4 format, and manage your plan.",
        highlightNote: "Shop details · Thermal / A4 · Subscription",
        icon: Settings,
        iconClass: "bg-slate-400/20 text-slate-200 border-slate-400/30",
      },
      {
        id: "start",
        badge: "Quick Start",
        title: "Start in 3 simple steps",
        description: "You're all set! Here is the fastest way to begin:",
        icon: CheckCircle2,
        iconClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30",
      },
    ],
    [businessName, firstName, membershipRole, planBadge]
  );

  const currentStep = steps[stepIndex] || steps[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === steps.length - 1;

  // Auto-open immediately when user hasn't added any items yet (trial or paid)
  useEffect(() => {
    setMounted(true);
    if (hasAddedItems) return;

    // Do not interrupt paid-plan checkout modal triggered directly after signup
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has("checkout")) return;
    } catch {
      // Ignore URL parse errors
    }

    setStepIndex(0);
    setIsOpen(true);
  }, [hasAddedItems]);

  // Also allow opening manually anytime from the navbar help button
  useEffect(() => {
    const handleOpen = () => {
      setStepIndex(0);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_WALKTHROUGH_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_WALKTHROUGH_EVENT, handleOpen);
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  const handleNext = useCallback(() => {
    setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
  }, [steps.length]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleFinishAction = useCallback(
    (destination: string) => {
      setIsOpen(false);
      router.push(destination);
    },
    [router]
  );

  // Measure the visible menu tab and anchor the floating card without hiding the menu bar
  const computeAnchor = useCallback(() => {
    if (!isOpen || !currentStep.targetTourId) {
      setAnchor(null);
      return;
    }

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        `[data-tour-id="${currentStep.targetTourId}"]`
      )
    );
    const target = candidates.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    if (!target) {
      setAnchor(null);
      return;
    }

    target.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });

    const measure = () => {
      const r = target.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setAnchor(null);
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isBottomNav = Boolean(target.closest(".mobile-bottom-nav"));
      const cardWidth = Math.min(368, vw - 24);
      const targetCenterX = r.left + r.width / 2;
      const cardLeft = clamp(targetCenterX - cardWidth / 2, 12, vw - cardWidth - 12);
      const arrowLeft = clamp(targetCenterX - cardLeft, 24, cardWidth - 24);

      if (isBottomNav) {
        const navContainer = target.closest(".mobile-bottom-nav");
        const navTop = navContainer
          ? navContainer.getBoundingClientRect().top
          : r.top - 6;

        setAnchor({
          rectTop: r.top - 3,
          rectLeft: r.left - 2,
          rectWidth: r.width + 4,
          rectHeight: r.height + 6,
          cardBottom: vh - navTop + 14,
          cardLeft,
          cardWidth,
          arrowLeft,
          isBottomNav: true,
          overlayTop: 0,
          overlayBottom: Math.max(0, vh - navTop),
        });
      } else {
        const headerEl = target.closest("header");
        const headerBottom = headerEl
          ? headerEl.getBoundingClientRect().bottom
          : r.bottom + 8;

        setAnchor({
          rectTop: r.top - 3,
          rectLeft: r.left - 3,
          rectWidth: r.width + 6,
          rectHeight: r.height + 6,
          cardTop: Math.max(r.bottom + 14, headerBottom + 10),
          cardLeft,
          cardWidth,
          arrowLeft,
          isBottomNav: false,
          overlayTop: headerBottom,
          overlayBottom: 0,
        });
      }
    };

    measure();
    const timer = window.setTimeout(measure, 160);
    return () => window.clearTimeout(timer);
  }, [isOpen, currentStep.targetTourId]);

  useEffect(() => {
    if (!isOpen) return;
    const cleanup = computeAnchor();
    const onChange = () => computeAnchor();
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    return () => {
      if (typeof cleanup === "function") cleanup();
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [isOpen, stepIndex, computeAnchor]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
      } else if (event.key === "ArrowRight" && !isLastStep) {
        handleNext();
      } else if (event.key === "ArrowLeft" && !isFirstStep) {
        handlePrev();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isFirstStep, isLastStep, handleClose, handleNext, handlePrev]);

  if (!mounted || !isOpen) return null;

  const portalTarget =
    document.querySelector(".app-typography") || document.body;
  const StepIcon = currentStep.icon;

  const cardBody = (
    <div className="overflow-hidden rounded-2xl border border-slate-300/90 bg-white shadow-[0_24px_60px_rgba(10,14,26,0.28),0_4px_16px_rgba(10,14,26,0.10)]">
      {/* Dark-Ink Signature Header */}
      <div className="relative bg-gradient-to-br from-[#0b1222] via-[#111c36] to-[#17284d] px-4 py-3.5 text-white">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${currentStep.iconClass}`}
            >
              <StepIcon className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold tracking-wide text-blue-200 tabular-nums">
                  STEP {stepIndex + 1} OF {steps.length}
                </span>
                {currentStep.badge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      currentStep.isStartHere
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/15 text-white"
                    }`}
                  >
                    {currentStep.badge}
                  </span>
                )}
              </div>
              <h2
                id="walkthrough-title"
                className="mt-0.5 text-[16px] font-bold leading-snug text-white"
              >
                {currentStep.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close tour"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* High-Contrast Content Body */}
      <div className="bg-white px-4 py-3.5">
        <p
          id="walkthrough-desc"
          className="text-[13.5px] font-medium leading-[1.55] text-slate-900"
        >
          {currentStep.description}
        </p>

        {currentStep.id === "welcome" && (
          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-2">
              <p className="text-[11px] font-extrabold text-amber-900">1. Items</p>
              <p className="mt-0.5 text-[10px] font-semibold text-amber-800">Add prices</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-2 py-2">
              <p className="text-[11px] font-extrabold text-blue-900">2. New Bill</p>
              <p className="mt-0.5 text-[10px] font-semibold text-blue-800">Tap &amp; bill</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-2">
              <p className="text-[11px] font-extrabold text-emerald-900">3. Sales</p>
              <p className="mt-0.5 text-[10px] font-semibold text-emerald-800">Track daily</p>
            </div>
          </div>
        )}

        {currentStep.highlightNote && (
          <div
            className={`mt-3 rounded-xl border px-3 py-2 text-xs font-semibold ${
              currentStep.isStartHere
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-blue-200 bg-blue-50 text-blue-950"
            }`}
          >
            {currentStep.highlightNote}
          </div>
        )}

        {currentStep.id === "start" && (
          <ol className="mt-3 space-y-2">
            <li className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  hasAddedItems
                    ? "bg-emerald-600 text-white"
                    : "bg-blue-600 text-white"
                }`}
              >
                1
              </span>
              <span className="font-semibold text-slate-900">
                Open <strong>Items</strong> and add a few products
              </span>
            </li>
            <li className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-700 text-[11px] font-bold text-white">
                2
              </span>
              <span className="font-semibold text-slate-900">
                Set shop details in <strong>Settings</strong>{" "}
                <span className="font-medium text-slate-600">(optional)</span>
              </span>
            </li>
            <li className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  hasCreatedBills
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-700 text-white"
                }`}
              >
                3
              </span>
              <span className="font-semibold text-slate-900">
                Make your first bill in <strong>New Bill</strong>
              </span>
            </li>
          </ol>
        )}
      </div>

      {/* Step Dots + Warm Paper Footer */}
      <div className="border-t border-slate-200 bg-[#faf7f0] px-4 py-3">
        <div className="mb-2.5 flex items-center justify-center gap-1.5">
          {steps.map((step, idx) => {
            const active = idx === stepIndex;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Step ${idx + 1}: ${step.title}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  active
                    ? "w-5 bg-blue-600"
                    : idx < stepIndex
                    ? "w-1.5 bg-blue-400 hover:bg-blue-500"
                    : "w-1.5 bg-slate-300 hover:bg-slate-400"
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 cursor-pointer"
          >
            {isLastStep ? "Close" : "Skip tour"}
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirstStep && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}

            {!isLastStep ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-[0_4px_12px_rgba(37,99,235,0.32)] transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <span>{isFirstStep ? "Start Tour" : "Next"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : !hasAddedItems ? (
              <button
                type="button"
                onClick={() => handleFinishAction("/app/items")}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-[0_4px_12px_rgba(37,99,235,0.32)] transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <span>Go to Items</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleFinishAction("/app/billing")}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-[0_4px_12px_rgba(37,99,235,0.32)] transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <span>Go to New Bill</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <div
      className="no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="walkthrough-title"
      aria-describedby="walkthrough-desc"
    >
      {anchor ? (
        <>
          {/* Light tint ONLY over page content — keeps all menu items 100% bright & readable */}
          <div
            aria-hidden="true"
            className="fixed inset-x-0 z-[9996] bg-slate-950/18 transition-opacity duration-200"
            style={{
              top: anchor.overlayTop,
              bottom: anchor.overlayBottom,
            }}
          />

          {/* Crisp glowing highlight ring around the active menu tab */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[9997] rounded-xl border-2 border-blue-600 transition-all duration-200 ease-out"
            style={{
              top: anchor.rectTop,
              left: anchor.rectLeft,
              width: anchor.rectWidth,
              height: anchor.rectHeight,
              boxShadow: "0 0 0 4px rgba(37, 99, 235, 0.25)",
            }}
          />

          {/* Floating card anchored right to the highlighted menu tab */}
          <div
            className="fixed z-[9999] transition-all duration-200 ease-out"
            style={{
              width: anchor.cardWidth,
              left: anchor.cardLeft,
              ...(anchor.isBottomNav
                ? { bottom: anchor.cardBottom }
                : { top: anchor.cardTop }),
            }}
          >
            {/* Matching pointer arrow */}
            <div
              aria-hidden="true"
              className={`absolute z-10 h-3 w-3 rotate-45 ${
                anchor.isBottomNav
                  ? "-bottom-1.5 border-b border-r border-slate-300/90 bg-[#faf7f0]"
                  : "-top-1.5 border-l border-t border-[#1c2b4f] bg-[#0e162b]"
              }`}
              style={{ left: anchor.arrowLeft - 6 }}
            />
            {cardBody}
          </div>
        </>
      ) : (
        /* Centered card for Welcome & Quick-Start steps */
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[9996] bg-slate-950/30 backdrop-blur-[2px]"
          />
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <div className="w-full max-w-[390px]">{cardBody}</div>
          </div>
        </>
      )}
    </div>,
    portalTarget
  );
}
