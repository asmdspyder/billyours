"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, ShieldAlert, Trash2, X } from "lucide-react";

export type AppConfirmTone = "danger" | "warning" | "primary";

interface AppConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: AppConfirmTone;
  isPending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function AppConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  isPending = false,
  onConfirm,
  onCancel,
}: AppConfirmDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isPending) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, isPending, onCancel]);

  if (!open) return null;

  const iconWrapperClass =
    tone === "danger"
      ? "bg-red-50 text-red-600"
      : tone === "warning"
      ? "bg-amber-50 text-amber-600"
      : "bg-blue-50 text-blue-600";

  const confirmButtonClass =
    tone === "danger"
      ? "bg-red-600 hover:bg-red-700 focus-visible:outline-red-600"
      : tone === "warning"
      ? "bg-amber-500 text-slate-950 hover:bg-amber-600 focus-visible:outline-amber-500"
      : "bg-blue-600 hover:bg-blue-700 focus-visible:outline-blue-600";

  const Icon =
    tone === "danger" ? Trash2 : tone === "warning" ? AlertTriangle : ShieldAlert;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) onCancel();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-confirm-title"
        aria-describedby="app-confirm-message"
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.24)]"
      >
        <div className="flex items-start gap-3 p-5">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${iconWrapperClass}`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 id="app-confirm-title" className="text-base font-bold text-slate-900">
                {title}
              </h2>
              <button
                type="button"
                disabled={isPending}
                onClick={onCancel}
                aria-label="Close confirmation"
                className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p
              id="app-confirm-message"
              className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600"
            >
              {message}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={isPending}
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer ${confirmButtonClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
