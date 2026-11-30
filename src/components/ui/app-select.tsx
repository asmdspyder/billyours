"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface AppSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface FloatingMenuStyle {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function useFloatingDropdownPosition(
  triggerRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  options?: {
    preferredMaxHeight?: number;
    minMenuWidth?: number;
  }
): FloatingMenuStyle | null {
  const [style, setStyle] = useState<FloatingMenuStyle | null>(null);
  const preferredMax = options?.preferredMaxHeight ?? 240;
  const minMenuWidth = options?.minMenuWidth ?? 0;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const vv = window.visualViewport;
    const vvTop = vv ? vv.offsetTop : 0;
    const vvHeight = vv ? vv.height : window.innerHeight;
    const vvBottom = vvTop + vvHeight;
    const viewportWidth = vv ? vv.width : window.innerWidth;

    const spaceBelow = Math.max(0, vvBottom - rect.bottom - 10);
    const spaceAbove = Math.max(0, rect.top - vvTop - 10);
    const isMobile = window.innerWidth < 768;
    const cap = isMobile ? Math.min(preferredMax, 220) : preferredMax;

    const openBelow = spaceBelow >= Math.min(cap, 150) || spaceBelow >= spaceAbove;
    const available = openBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(96, Math.min(cap, available));

    const width = Math.min(
      Math.max(rect.width, minMenuWidth),
      Math.max(160, viewportWidth - 16)
    );
    const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));

    if (openBelow) {
      setStyle({
        top: rect.bottom + 4,
        left,
        width,
        maxHeight,
      });
    } else {
      setStyle({
        bottom: window.innerHeight - rect.top + 4,
        left,
        width,
        maxHeight,
      });
    }
  }, [triggerRef, preferredMax, minMenuWidth]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setStyle(null);
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [isOpen, menuRef, updatePosition]);

  return style;
}

interface AppSelectProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: ReadonlyArray<AppSelectOption>;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  menuClassName?: string;
  minMenuWidth?: number;
  disabled?: boolean;
}

export function AppSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  options,
  placeholder = "Select an option",
  ariaLabel,
  className = "",
  menuClassName = "",
  minMenuWidth = 0,
  disabled = false,
}: AppSelectProps) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue ?? options[0]?.value ?? ""
  );
  const currentValue = isControlled ? value : internalValue;

  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const menuStyle = useFloatingDropdownPosition(triggerRef, menuRef, isOpen, {
    preferredMaxHeight: 256,
    minMenuWidth,
  });

  // Close on outside click/tap or Escape
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Keep selected option scrolled into view when opening
  useEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const selectedEl = menuRef.current.querySelector<HTMLElement>('[aria-selected="true"]');
    selectedEl?.scrollIntoView({ block: "nearest" });
  }, [isOpen, menuStyle]);

  const selectedOption = options.find((opt) => opt.value === currentValue);

  const selectOption = (nextValue: string) => {
    if (!isControlled) {
      setInternalValue(nextValue);
    }
    onChange?.(nextValue);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      const enabledOptions = options.filter((o) => !o.disabled);
      if (enabledOptions.length === 0) return;
      const idx = enabledOptions.findIndex((o) => o.value === currentValue);
      const nextIdx =
        event.key === "ArrowDown"
          ? (idx + 1) % enabledOptions.length
          : (idx - 1 + enabledOptions.length) % enabledOptions.length;
      const nextVal = enabledOptions[nextIdx]?.value;
      if (nextVal !== undefined) {
        if (!isControlled) setInternalValue(nextVal);
        onChange?.(nextVal);
      }
    }
  };

  return (
    <>
      {name ? <input type="hidden" hidden name={name} value={currentValue} /> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) setIsOpen((open) => !open);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`app-select-trigger flex items-center justify-between gap-2 text-left ${className}`}
      >
        <span className={`min-w-0 flex-1 truncate ${selectedOption ? "" : "text-slate-400"}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {mounted &&
        isOpen &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              top: menuStyle.top,
              bottom: menuStyle.bottom,
              left: menuStyle.left,
              width: menuStyle.width,
              maxHeight: menuStyle.maxHeight,
            }}
            className={`app-scroll z-[10000] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 shadow-[0_12px_36px_rgba(15,23,42,0.18)] ${menuClassName}`}
          >
            {options.map((opt) => {
              const isSelected = opt.value === currentValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  disabled={opt.disabled}
                  aria-selected={isSelected}
                  onClick={() => selectOption(opt.value)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors sm:text-[13px] ${
                    isSelected
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-700 hover:bg-slate-50"
                  } ${opt.disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"}`}
                >
                  <span className="min-w-0 flex-1 break-words leading-snug">{opt.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
