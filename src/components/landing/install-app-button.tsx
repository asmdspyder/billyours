"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, Info, Share, Smartphone, X } from "lucide-react";
import styles from "./landing.module.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type BrowserSupportKind =
  | "chromium"
  | "ios-safari"
  | "ios-other"
  | "in-app"
  | "unsupported";

type ModalKind = Exclude<BrowserSupportKind, "chromium"> | "chromium-manual" | "already-installed";

interface RelatedApp {
  id?: string;
  platform?: string;
  url?: string;
}

interface NavigatorWithPwa extends Navigator {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedApp[]>;
}

interface PwaSnapshot {
  mounted: boolean;
  isStandalone: boolean;
  isAlreadyInstalled: boolean;
  promptEvent: BeforeInstallPromptEvent | null;
  browserKind: BrowserSupportKind;
}

const listeners = new Set<() => void>();
let initialized = false;
let snapshot: PwaSnapshot = {
  mounted: false,
  isStandalone: false,
  isAlreadyInstalled: false,
  promptEvent: null,
  browserKind: "unsupported",
};

function notify() {
  listeners.forEach((listener) => listener());
}

function detectBrowserKind(): BrowserSupportKind {
  if (typeof navigator === "undefined") return "unsupported";
  const ua = navigator.userAgent || "";
  const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Snapchat|Line|MicroMessenger|; wv\)/i.test(ua);
  const isAppleTouch =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isAppleTouch) {
    const isSafari =
      /Safari/i.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|WhatsApp|Snapchat|Line/i.test(ua);
    return isSafari ? "ios-safari" : "ios-other";
  }

  if (isInApp) return "in-app";

  const isChromiumSupported =
    /Chrome|Chromium|Edg|EdgA|SamsungBrowser/i.test(ua) &&
    !/OPR|Opera Mini/i.test(ua);

  if (isChromiumSupported) return "chromium";
  return "unsupported";
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function initPwaTracking() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  snapshot = {
    ...snapshot,
    mounted: true,
    isStandalone: isStandaloneMode(),
    browserKind: detectBrowserKind(),
  };
  notify();

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    snapshot = {
      ...snapshot,
      promptEvent: event as BeforeInstallPromptEvent,
      browserKind: "chromium",
    };
    notify();
  });

  window.addEventListener("appinstalled", () => {
    snapshot = {
      ...snapshot,
      promptEvent: null,
      isStandalone: true,
    };
    notify();
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .catch(() => {
        // Ignore registration failures (e.g. private browsing restrictions)
      });
  }

  const nav = navigator as NavigatorWithPwa;
  if (typeof nav.getInstalledRelatedApps === "function") {
    nav
      .getInstalledRelatedApps()
      .then((apps) => {
        if (apps && apps.length > 0) {
          snapshot = { ...snapshot, isAlreadyInstalled: true };
          notify();
        }
      })
      .catch(() => {});
  }
}

export function InstallAppButton({ className }: { className?: string }) {
  const [state, setState] = useState<PwaSnapshot>(snapshot);
  const [modalKind, setModalKind] = useState<ModalKind | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const sync = () => setState({ ...snapshot });
    listeners.add(sync);
    initPwaTracking();
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  useEffect(() => {
    if (!modalKind) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModalKind(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalKind]);

  // Never show when already running as an installed Home Screen / Desktop app
  if (state.isStandalone) {
    return null;
  }

  const handleInstallClick = async () => {
    setCopied(false);

    // Give freshly registering Service Worker / beforeinstallprompt a brief window if needed
    if (!snapshot.promptEvent && state.browserKind === "chromium") {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
    }

    const activePrompt = snapshot.promptEvent;
    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        snapshot = {
          ...snapshot,
          promptEvent: null,
          isStandalone: choice.outcome === "accepted" ? true : snapshot.isStandalone,
          isAlreadyInstalled: choice.outcome === "accepted" ? true : snapshot.isAlreadyInstalled,
        };
        notify();
        return;
      } catch {
        // Fall through to browser-specific instructions if prompt could not be shown
      }
    }

    if (snapshot.isAlreadyInstalled) {
      setModalKind("already-installed");
      return;
    }

    if (state.browserKind === "chromium") {
      setModalKind("chromium-manual");
      return;
    }

    setModalKind(state.browserKind);
  };

  const handleCopyUrl = async () => {
    try {
      const targetUrl = window.location.origin;
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted webviews
    }
  };

  const renderModalContent = () => {
    if (!modalKind) return null;

    if (modalKind === "ios-safari") {
      return (
        <>
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="install-guide-title" className="text-base font-bold text-slate-900">
                Add BillYours to Home Screen
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Apple iPhone &amp; iPad require adding web apps through Safari&apos;s Share menu:
              </p>
            </div>
          </div>
          <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                1
              </span>
              <span className="leading-5">
                Tap the <strong className="inline-flex items-center gap-1 text-slate-900"><Share className="h-3.5 w-3.5 text-blue-600" /> Share</strong> button in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                2
              </span>
              <span className="leading-5">
                Scroll down, tap <strong className="text-slate-900">Add to Home Screen</strong>, then tap <strong className="text-slate-900">Add</strong>.
              </span>
            </li>
          </ol>
        </>
      );
    }

    const instructionMap: Record<
      Exclude<ModalKind, "ios-safari">,
      { title: string; body: string; tip: string; showCopy: boolean }
    > = {
      "ios-other": {
        title: "Open in Safari to Install",
        body: "This browser cannot add BillYours as an app on iPhone or iPad.",
        tip: "Open this link in Apple Safari, then tap Share → Add to Home Screen.",
        showCopy: true,
      },
      "in-app": {
        title: "Open in Your Main Browser",
        body: "In-app browsers (like WhatsApp or Instagram) do not support installing web apps.",
        tip: "Open this link in Google Chrome or Microsoft Edge (Android/Windows), or Safari (iPhone/iPad).",
        showCopy: true,
      },
      unsupported: {
        title: "Browser Not Supported for Install",
        body: "Your current browser does not support installing BillYours as a standalone app.",
        tip: "Open BillYours in Google Chrome or Microsoft Edge (Android, Windows, Mac), or Safari (iPhone/iPad) to install.",
        showCopy: true,
      },
      "already-installed": {
        title: "BillYours Is Already Installed",
        body: "This browser already has BillYours installed as an app.",
        tip: "Open BillYours from your Desktop, Start Menu, App Drawer, or click the Open App icon in the browser address bar.",
        showCopy: false,
      },
      "chromium-manual": {
        title: "Install BillYours",
        body: "Your browser did not open the automatic install popup (for example, if a shortcut/app was added before, previously dismissed, or the browser install icon is already in the address bar).",
        tip: "Click the Install icon at the right side of your address bar, or open the browser menu (⋮ / …) → Cast, save, and share / Apps → Install BillYours.",
        showCopy: false,
      },
    };

    const details = instructionMap[modalKind];
    return (
      <>
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Info className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="install-guide-title" className="text-base font-bold text-slate-900">
              {details.title}
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">{details.body}</p>
          </div>
        </div>
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-5 text-slate-700">
          {details.tip}
        </div>
        {details.showCopy && (
          <button
            type="button"
            onClick={handleCopyUrl}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-slate-500" />}
            <span>{copied ? "Link copied" : "Copy website link"}</span>
          </button>
        )}
      </>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          className ||
          `${styles.btn} ${styles.btnLg} ${styles.btnGhostLight} ${styles.installBtn} cursor-pointer`
        }
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>

      {modalKind &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setModalKind(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="install-guide-title"
              className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.28)]"
            >
              <div className="relative p-5">
                <button
                  type="button"
                  onClick={() => setModalKind(null)}
                  aria-label="Close install instructions"
                  className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="pr-7">{renderModalContent()}</div>
              </div>
              <div className="flex justify-end border-t border-slate-100 bg-slate-50/80 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setModalKind(null)}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </section>
          </div>,
          document.body
        )}
    </>
  );
}
