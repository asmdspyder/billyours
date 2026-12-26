"use client";

import { useState, useMemo, useTransition, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ReceiptText,
  User,
  Phone,
  Tag,
  X,
  ArrowRight,
  Banknote,
  QrCode,
  CreditCard,
  Percent,
  CheckCircle2,
  ShoppingBag,
  RotateCcw,
  Pencil,
} from "lucide-react";
import {
  calculateBillTotals,
  calculateItemGstPreview,
  STANDARD_GST_RATES,
  type TaxTreatment,
  type PriceType,
} from "@/lib/billing-calculations";
import { completeBillAction, lookupCustomerPhoneAction } from "@/actions/billing-actions";
import {
  clearBillingSpaceAction,
  createBillingSpaceAction,
  deleteBillingSpaceAction,
  renameBillingSpaceAction,
} from "@/actions/billing-space-actions";
import {
  MAX_BILLING_SPACES,
  MAX_BILLING_SPACE_NAME_LENGTH,
  type BillingSpaceData,
  type BillingSpaceLine,
} from "@/lib/billing-spaces";
import { AppLoader } from "@/components/ui/app-loader";
import { PageLoader } from "@/components/ui/page-loader";
import { AppModal } from "@/components/ui/app-modal";
import { AppSelect } from "@/components/ui/app-select";
import { CategoryFilter } from "@/components/ui/category-filter";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import { dispatchOpenWalkthrough } from "@/components/onboarding/app-walkthrough";
import { isDeploymentSkewError, triggerSafeAutoReload } from "@/lib/deployment-skew";

interface Item {
  id: string;
  name: string;
  category: string | null;
  unitLabel: string;
  unitPrice: number;
  taxTreatment?: TaxTreatment;
  gstRate?: number;
  priceType?: PriceType;
  hsnSacCode?: string | null;
}

type CartLine = BillingSpaceLine;

interface StaffOption {
  id: string;
  name: string;
  isDefault?: boolean;
}

interface BillingWorkspaceProps {
  business: {
    id: string;
    businessName: string;
    ownerName?: string | null;
    invoicePrefix: string;
    defaultTaxRate: string | null;
    defaultTaxLabel: string | null;
    receiptPreference: string;
    state?: string | null;
    gstRegistrationType?: "REGULAR" | "COMPOSITION" | "UNREGISTERED" | null;
    gstin?: string | null;
  };
  initialItems: Item[];
  categories: string[];
  staffList?: StaffOption[];
  initialSpaces?: BillingSpaceData[];
  serverRenderedAt?: number;
}

export function BillingWorkspace({
  business,
  initialItems,
  categories,
  staffList,
  initialSpaces,
  serverRenderedAt = 0,
}: BillingWorkspaceProps) {
  const router = useRouter();
  const DRAFT_STORAGE_KEY = `billyours_billing_draft_${business.id}`;
  const ACTIVE_SPACE_STORAGE_KEY = `billyours_active_space_${business.id}`;
  const SPACES_MIRROR_STORAGE_KEY = `billyours_spaces_mirror_${business.id}`;

  // Mobile: active tab — "items" or "bill"
  const [mobileTab, setMobileTab] = useState<"items" | "bill">("items");

  // Catalog search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const defaultStaff =
    staffList?.find((s) => s.isDefault) || (staffList && staffList.length > 0 ? staffList[0] : null);
  const defaultStaffId = defaultStaff?.id || "";

  // ─── Multi-Space State (up to 8 concurrent billing spaces) ─────────────────
  const [spaces, setSpaces] = useState<BillingSpaceData[]>(() => {
    if (initialSpaces && initialSpaces.length > 0) {
      return initialSpaces.map((sp) => ({
        ...sp,
        staffId: sp.staffId || defaultStaffId,
      }));
    }
    return [
      {
        id: "default",
        name: "1",
        position: 1,
        isDefault: true,
        customerName: "",
        customerPhone: "",
        staffId: defaultStaffId,
        discountType: null,
        discountValue: "0",
        paymentMethod: "CASH",
        items: [],
      },
    ];
  });
  const [activeSpaceId, setActiveSpaceId] = useState<string>(() => {
    if (initialSpaces && initialSpaces.length > 0) {
      return initialSpaces[0].id;
    }
    return "default";
  });

  const activeSpace = useMemo(
    () => spaces.find((s) => s.id === activeSpaceId) || spaces[0],
    [spaces, activeSpaceId]
  );

  // Per-space transient UI states
  const [cashReceivedBySpace, setCashReceivedBySpace] = useState<Record<string, string>>({});
  const [existingCustomerFoundBySpace, setExistingCustomerFoundBySpace] = useState<Record<string, boolean>>({});
  const [showTaxBreakdownModal, setShowTaxBreakdownModal] = useState(false);
  const [showClearBillModal, setShowClearBillModal] = useState(false);

  // Space CRUD UI states (create, rename, delete)
  const [isSpaceMutating, setIsSpaceMutating] = useState(false);
  const [editingSpace, setEditingSpace] = useState<BillingSpaceData | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deletingSpace, setDeletingSpace] = useState<BillingSpaceData | null>(null);

  // Custom Item Modal state - GST disabled by default
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customQty, setCustomQty] = useState("1");
  const [customUnit, setCustomUnit] = useState("");
  const [customHsn, setCustomHsn] = useState("");
  const [customApplyGst, setCustomApplyGst] = useState(false);
  const [customGstRate, setCustomGstRate] = useState<number>(18);
  const [customIsCustomRate, setCustomIsCustomRate] = useState(false);
  const [customCustomRateStr, setCustomCustomRateStr] = useState("");
  const [customPriceType, setCustomPriceType] = useState<PriceType>("EXCLUSIVE");
  const [customTaxTreatment, setCustomTaxTreatment] = useState<TaxTreatment>("TAXABLE");

  // Submission state
  const [isPending, startTransition] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showExpiredPopup, setShowExpiredPopup] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);

  // Refs for debounced DB sync and per-space idempotency keys
  const latestSpacesRef = useRef<BillingSpaceData[]>(spaces);
  latestSpacesRef.current = spaces;
  const hasLocalMutationRef = useRef(false);
  const syncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const inFlightSyncPromisesRef = useRef<Map<string, Promise<void>>>(new Map());
  const pendingResyncSpacesRef = useRef<Set<string>>(new Set());
  const spaceMutationEpochRef = useRef<Record<string, number>>({});
  const checkoutIdempotencyBySpaceRef = useRef<Record<string, string | null>>({});
  const desktopSpacesListRef = useRef<HTMLDivElement>(null);
  const mobileSpacesListRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const isCompositionOrUnregistered =
    business.gstRegistrationType === "COMPOSITION" ||
    business.gstRegistrationType === "UNREGISTERED";

  // Derived active space fields (preserves exact interface for existing UI & totals)
  const cart = activeSpace.items;
  const customerPhone = activeSpace.customerPhone;
  const customerName = activeSpace.customerName;
  const selectedStaffId = activeSpace.staffId || defaultStaffId;
  const discountType = activeSpace.discountType;
  const discountValue = activeSpace.discountValue;
  const paymentMethod = activeSpace.paymentMethod;
  const cashReceived = cashReceivedBySpace[activeSpace.id] || "";
  const existingCustomerFound = Boolean(existingCustomerFoundBySpace[activeSpace.id]);

  // ─── Background Debounced DB Sync per Space (serialized per spaceId) ──────
  // Uses a lightweight API endpoint (never a Server Action with revalidatePath)
  // so typing/tapping never triggers server-side RSC re-renders or busts router cache.
  const flushSpaceSync = useCallback((spaceId: string, keepalive = false) => {
    const existingTimer = syncTimersRef.current.get(spaceId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      syncTimersRef.current.delete(spaceId);
    }

    const space = latestSpacesRef.current.find((s) => s.id === spaceId);
    if (!space || space.id === "default") return;

    if (inFlightSyncPromisesRef.current.has(spaceId)) {
      pendingResyncSpacesRef.current.add(spaceId);
      return;
    }

    const epochAtStart = spaceMutationEpochRef.current[spaceId] || 0;
    const payload = JSON.stringify({
      spaceId: space.id,
      customerName: space.customerName,
      customerPhone: space.customerPhone,
      staffId: space.staffId || null,
      discountType: space.discountType,
      discountValue: Number(space.discountValue) || 0,
      paymentMethod: space.paymentMethod,
      items: space.items.map((line) => ({
        itemId: line.itemId || null,
        name: line.name,
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        unitLabel: line.unitLabel || null,
        hsnSacCode: line.hsnSacCode || null,
        taxTreatment: line.taxTreatment,
        gstRate: line.gstRate,
        priceType: line.priceType,
      })),
    });

    const syncController = !keepalive ? new AbortController() : null;
    const syncTimeoutId = syncController
      ? setTimeout(() => syncController.abort(), 6_000)
      : null;

    const syncPromise = fetch("/api/app/billing-spaces/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive,
      ...(syncController ? { signal: syncController.signal } : {}),
    })
      .then(() => undefined)
      .catch((err) => {
        console.error("[SPACE_SYNC_ERROR]", err);
      })
      .finally(() => {
        if (syncTimeoutId) clearTimeout(syncTimeoutId);
        inFlightSyncPromisesRef.current.delete(spaceId);
        if (
          pendingResyncSpacesRef.current.has(spaceId) &&
          (spaceMutationEpochRef.current[spaceId] || 0) === epochAtStart
        ) {
          pendingResyncSpacesRef.current.delete(spaceId);
          flushSpaceSync(spaceId);
        }
      });

    inFlightSyncPromisesRef.current.set(spaceId, syncPromise);
  }, []);

  const scheduleSpaceSync = useCallback(
    (spaceId: string) => {
      if (!spaceId || spaceId === "default") return;
      const existingTimer = syncTimersRef.current.get(spaceId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        syncTimersRef.current.delete(spaceId);
        flushSpaceSync(spaceId);
      }, 500);
      syncTimersRef.current.set(spaceId, timer);
    },
    [flushSpaceSync]
  );

  // Flush any pending space syncs on unmount with keepalive so tab switches never cancel the write
  useEffect(() => {
    const timers = syncTimersRef.current;
    return () => {
      const pendingIds = Array.from(timers.keys());
      for (const id of pendingIds) {
        flushSpaceSync(id, true);
      }
    };
  }, [flushSpaceSync]);

  // Persist local space edits to sessionStorage mirror so <30s Client Router Cache hits stay fresh
  useEffect(() => {
    if (!hasLocalMutationRef.current) return;
    try {
      sessionStorage.setItem(
        SPACES_MIRROR_STORAGE_KEY,
        JSON.stringify({ updatedAt: Date.now(), spaces })
      );
    } catch {}
  }, [spaces, SPACES_MIRROR_STORAGE_KEY]);

  // Helper to update a specific space (defaults to activeSpace.id)
  const updateSpaceById = useCallback(
    (spaceId: string, updater: (prev: BillingSpaceData) => BillingSpaceData, shouldSync = true) => {
      checkoutIdempotencyBySpaceRef.current[spaceId] = null;
      try {
        sessionStorage.removeItem(`pos_active_checkout_key_${spaceId}`);
      } catch {}

      hasLocalMutationRef.current = true;
      setSpaces((prev) =>
        prev.map((sp) => (sp.id === spaceId ? updater(sp) : sp))
      );

      if (shouldSync) {
        scheduleSpaceSync(spaceId);
      }
    },
    [scheduleSpaceSync]
  );

  // Restore fresher client-side draft mirror (if navigated back via Client Router Cache),
  // restore last active space, & migrate legacy localStorage draft (once)
  useEffect(() => {
    try {
      let currentSpaces = latestSpacesRef.current;
      const rawMirror = sessionStorage.getItem(SPACES_MIRROR_STORAGE_KEY);
      if (rawMirror) {
        const parsedMirror = JSON.parse(rawMirror);
        if (
          parsedMirror &&
          typeof parsedMirror.updatedAt === "number" &&
          parsedMirror.updatedAt > serverRenderedAt &&
          Array.isArray(parsedMirror.spaces) &&
          parsedMirror.spaces.length > 0
        ) {
          currentSpaces = parsedMirror.spaces;
          latestSpacesRef.current = currentSpaces;
          setSpaces(currentSpaces);
        }
      }

      const savedActiveId = localStorage.getItem(ACTIVE_SPACE_STORAGE_KEY);
      if (savedActiveId && currentSpaces.some((s) => s.id === savedActiveId)) {
        setActiveSpaceId(savedActiveId);
      }

      const legacySaved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (legacySaved) {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        const parsed = JSON.parse(legacySaved);
        const firstSpace = currentSpaces[0];
        if (
          firstSpace &&
          firstSpace.items.length === 0 &&
          !firstSpace.customerName &&
          !firstSpace.customerPhone &&
          (Array.isArray(parsed.cart) && parsed.cart.length > 0 || parsed.customerName || parsed.customerPhone)
        ) {
          const validIds = new Set(initialItems.map((it) => it.id));
          const migratedItems: CartLine[] = Array.isArray(parsed.cart)
            ? parsed.cart.map((line: any) => ({
                tempId: line.tempId || "tmp_" + Math.random().toString(36).substring(2, 7),
                itemId: line.itemId && validIds.has(line.itemId) ? line.itemId : null,
                name: line.name || "Item",
                unitPrice: Number(line.unitPrice) || 0,
                quantity: Number(line.quantity) || 1,
                unitLabel: line.unitLabel || "",
                taxTreatment: (line.taxTreatment || "TAXABLE") as TaxTreatment,
                gstRate: Number(line.gstRate !== undefined ? line.gstRate : 18),
                priceType: (line.priceType || "EXCLUSIVE") as PriceType,
                hsnSacCode: line.hsnSacCode || null,
              }))
            : [];
          updateSpaceById(firstSpace.id, (sp) => ({
            ...sp,
            items: migratedItems,
            customerPhone: typeof parsed.customerPhone === "string" ? parsed.customerPhone : "",
            customerName: typeof parsed.customerName === "string" ? parsed.customerName : "",
          }));
        }
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure default staff is assigned on spaces missing staffId when staffList updates
  useEffect(() => {
    if (!defaultStaffId) return;
    setSpaces((prev) => {
      let changed = false;
      const next = prev.map((sp) => {
        if (!sp.staffId) {
          changed = true;
          return { ...sp, staffId: defaultStaffId };
        }
        return sp;
      });
      return changed ? next : prev;
    });
  }, [defaultStaffId]);

  // Focus & select rename input when rename modal opens
  useEffect(() => {
    if (editingSpace) {
      const id = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 20);
      return () => clearTimeout(id);
    }
  }, [editingSpace]);

  // Switch active billing space (instant in-memory switch, flushes previous space in background)
  const selectSpace = (targetSpaceId: string) => {
    if (targetSpaceId === activeSpace.id) return;
    if (syncTimersRef.current.has(activeSpace.id)) {
      flushSpaceSync(activeSpace.id);
    }
    setShowTaxBreakdownModal(false);
    setShowClearBillModal(false);
    setSubmitError(null);
    setRecentlyAddedId(null);
    setIsSearchingCustomer(false);
    setActiveSpaceId(targetSpaceId);
    try {
      localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, targetSpaceId);
    } catch {}
  };

  // Create a new billing space (up to MAX_BILLING_SPACES = 8)
  const handleCreateSpace = async () => {
    if (spaces.length >= MAX_BILLING_SPACES || isSpaceMutating) return;
    setIsSpaceMutating(true);
    setSubmitError(null);

    try {
      const res = await createBillingSpaceAction();
      if (!res) {
        return;
      }
      if (!res.success || !res.space) {
        if (
          res.error?.toLowerCase().includes("expired") ||
          res.error?.toLowerCase().includes("subscription") ||
          res.error?.toLowerCase().includes("suspended")
        ) {
          setShowExpiredPopup(true);
        } else {
          setSubmitError(res.error || "Could not create billing space.");
        }
        return;
      }

      if (syncTimersRef.current.has(activeSpace.id)) {
        flushSpaceSync(activeSpace.id);
      }

      const newSpace: BillingSpaceData = {
        ...res.space,
        staffId: res.space.staffId || defaultStaffId,
      };
      hasLocalMutationRef.current = true;
      setSpaces((prev) => [...prev, newSpace]);
      setActiveSpaceId(newSpace.id);
      setShowTaxBreakdownModal(false);
      setShowClearBillModal(false);
      setRecentlyAddedId(null);
      try {
        localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, newSpace.id);
      } catch {}

      // Smoothly scroll new space tab into view
      setTimeout(() => {
        [desktopSpacesListRef.current, mobileSpacesListRef.current].forEach((container) => {
          const el = container?.querySelector<HTMLElement>(`[data-space-id="${newSpace.id}"]`);
          el?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
        });
      }, 30);
    } catch {
      setSubmitError("Failed to create billing space. Please try again.");
    } finally {
      setIsSpaceMutating(false);
    }
  };

  const openRenameModal = (space: BillingSpaceData) => {
    setEditingSpace(space);
    setRenameValue(space.name);
    setRenameError(null);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpace || isSpaceMutating) return;

    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("Please enter a space name.");
      return;
    }
    if (trimmed.length > MAX_BILLING_SPACE_NAME_LENGTH) {
      setRenameError(`Name must be ${MAX_BILLING_SPACE_NAME_LENGTH} characters or less.`);
      return;
    }

    const targetId = editingSpace.id;
    setIsSpaceMutating(true);
    setRenameError(null);

    try {
      const res = await renameBillingSpaceAction(targetId, trimmed);
      if (!res) {
        return;
      }

      if (!res.success) {
        setRenameError(res.error || "Failed to rename space.");
        return;
      }
      hasLocalMutationRef.current = true;
      setSpaces((prev) =>
        prev.map((sp) => (sp.id === targetId ? { ...sp, name: res.name || trimmed } : sp))
      );
      setEditingSpace(null);
    } catch {
      setRenameError("Failed to rename space. Please try again.");
    } finally {
      setIsSpaceMutating(false);
    }
  };

  const executeDeleteSpace = async (space: BillingSpaceData) => {
    if (space.isDefault || spaces.length <= 1 || isSpaceMutating) return;
    setIsSpaceMutating(true);
    setSubmitError(null);

    const existingTimer = syncTimersRef.current.get(space.id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      syncTimersRef.current.delete(space.id);
    }
    pendingResyncSpacesRef.current.delete(space.id);
    spaceMutationEpochRef.current[space.id] =
      (spaceMutationEpochRef.current[space.id] || 0) + 1;

    try {
      const res = await deleteBillingSpaceAction(space.id);
      if (!res) {
        return;
      }

      if (!res.success) {
        setSubmitError(res.error || "Failed to delete billing space.");
        return;
      }

      const currentIndex = spaces.findIndex((s) => s.id === space.id);
      const remaining = spaces.filter((s) => s.id !== space.id);
      hasLocalMutationRef.current = true;
      setSpaces(remaining);

      if (activeSpace.id === space.id && remaining.length > 0) {
        const fallback = remaining[Math.max(0, currentIndex - 1)] || remaining[0];
        setActiveSpaceId(fallback.id);
        try {
          localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, fallback.id);
        } catch {}
      }

      setCashReceivedBySpace((prev) => {
        const copy = { ...prev };
        delete copy[space.id];
        return copy;
      });
      setExistingCustomerFoundBySpace((prev) => {
        const copy = { ...prev };
        delete copy[space.id];
        return copy;
      });
      setDeletingSpace(null);
      setEditingSpace(null);
    } catch {
      setSubmitError("Failed to delete billing space.");
    } finally {
      setIsSpaceMutating(false);
    }
  };

  const requestDeleteSpace = (space: BillingSpaceData) => {
    if (space.isDefault || spaces.length <= 1) return;
    const hasDraftContent =
      space.items.length > 0 ||
      space.customerPhone.trim().length > 0 ||
      space.customerName.trim().length > 0 ||
      space.discountType !== null;
    if (hasDraftContent) {
      setEditingSpace(null);
      setDeletingSpace(space);
    } else {
      void executeDeleteSpace(space);
    }
  };

  // Categories count
  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    initialItems.forEach((it) => {
      if (it.category) {
        map[it.category] = (map[it.category] || 0) + 1;
      }
    });
    return map;
  }, [initialItems]);

  // Filter items
  const filteredItems = useMemo(() => {
    return initialItems.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.category && item.category.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.hsnSacCode && item.hsnSacCode.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesCat = selectedCategory ? item.category === selectedCategory : true;
      return matchesSearch && matchesCat;
    });
  }, [initialItems, searchQuery, selectedCategory]);

  // Live Cart Calculations with Centralized GST Engine (for active space)
  const totals = useMemo(() => {
    return calculateBillTotals({
      items: cart.map((c) => ({
        itemId: c.itemId,
        name: c.name,
        unitPrice: c.unitPrice,
        quantity: c.quantity,
        unitLabel: c.unitLabel,
        hsnSacCode: c.hsnSacCode,
        taxTreatment: c.taxTreatment,
        gstRate: c.gstRate,
        priceType: c.priceType,
      })),
      discountType,
      discountValue: Number(discountValue) || 0,
      supplierState: business.state || "",
      placeOfSupplyState: business.state || "",
      gstRegistrationType: business.gstRegistrationType,
    });
  }, [cart, discountType, discountValue, business]);

  // Add catalog item to active space's cart
  const addToCart = (item: Item) => {
    const targetSpaceId = activeSpace.id;
    let affectedTempId = "";
    const existingLine = activeSpace.items.find((l) => l.itemId === item.id);
    if (existingLine) {
      affectedTempId = existingLine.tempId;
    } else {
      affectedTempId = "tmp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
    }

    updateSpaceById(targetSpaceId, (sp) => {
      const existingIndex = sp.items.findIndex((l) => l.itemId === item.id);
      if (existingIndex > -1) {
        const copy = [...sp.items];
        copy[existingIndex] = {
          ...copy[existingIndex],
          quantity: copy[existingIndex].quantity + 1,
        };
        return { ...sp, items: copy };
      }
      return {
        ...sp,
        items: [
          ...sp.items,
          {
            tempId: affectedTempId,
            itemId: item.id,
            name: item.name,
            unitPrice: item.unitPrice,
            quantity: 1,
            unitLabel: item.unitLabel,
            taxTreatment: item.taxTreatment || "TAXABLE",
            gstRate: item.gstRate !== undefined ? Number(item.gstRate) : 18,
            priceType: item.priceType || "EXCLUSIVE",
            hsnSacCode: item.hsnSacCode || null,
          },
        ],
      };
    });

    if (affectedTempId) {
      setRecentlyAddedId(affectedTempId);
      setTimeout(() => setRecentlyAddedId(null), 700);
    }
  };

  const updateQuantity = (tempId: string, delta: number) => {
    const targetSpaceId = activeSpace.id;
    updateSpaceById(targetSpaceId, (sp) => ({
      ...sp,
      items: sp.items
        .map((line) => {
          if (line.tempId === tempId) {
            const nextQty = line.quantity + delta;
            return nextQty > 0 ? { ...line, quantity: nextQty } : null;
          }
          return line;
        })
        .filter(Boolean) as CartLine[],
    }));
  };

  const removeFromCart = (tempId: string) => {
    const targetSpaceId = activeSpace.id;
    updateSpaceById(targetSpaceId, (sp) => ({
      ...sp,
      items: sp.items.filter((line) => line.tempId !== tempId),
    }));
  };

  // Clear ONLY the active space (never affects other spaces)
  const clearCart = () => {
    const targetSpaceId = activeSpace.id;
    const existingTimer = syncTimersRef.current.get(targetSpaceId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      syncTimersRef.current.delete(targetSpaceId);
    }
    pendingResyncSpacesRef.current.delete(targetSpaceId);
    spaceMutationEpochRef.current[targetSpaceId] =
      (spaceMutationEpochRef.current[targetSpaceId] || 0) + 1;

    updateSpaceById(
      targetSpaceId,
      (sp) => ({
        ...sp,
        items: [],
        customerPhone: "",
        customerName: "",
        staffId: defaultStaffId,
        discountType: null,
        discountValue: "0",
        paymentMethod: "CASH",
      }),
      false
    );
    setCashReceivedBySpace((prev) => ({ ...prev, [targetSpaceId]: "" }));
    setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: false }));
    setShowClearBillModal(false);
    setSubmitError(null);

    if (targetSpaceId !== "default") {
      const pendingSync = inFlightSyncPromisesRef.current.get(targetSpaceId);
      void (async () => {
        if (pendingSync) await pendingSync;
        await clearBillingSpaceAction(targetSpaceId);
      })().catch((err) => {
        console.error("[CLEAR_SPACE_ERROR]", err);
      });
    }
  };

  const requestClearCart = () => {
    if (cart.length > 0 || customerPhone || customerName || discountType !== null) {
      setShowClearBillModal(true);
    }
  };

  // Auto-lookup phone scoped to the space where typing began
  const handlePhoneChange = async (val: string) => {
    const targetSpaceId = activeSpace.id;
    updateSpaceById(targetSpaceId, (sp) => ({ ...sp, customerPhone: val }));

    const cleaned = val.replace(/[^0-9]/g, "");
    if (cleaned.length >= 10) {
      setIsSearchingCustomer(true);
      try {
        const res = await lookupCustomerPhoneAction(val);
        if (!res) {
          return;
        }
        if (res.found && res.customer) {
          const foundName = res.customer.name;
          updateSpaceById(targetSpaceId, (sp) => ({ ...sp, customerName: foundName }));
          setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: true }));
        } else {
          setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: false }));
        }
      } catch {
        setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: false }));
      } finally {
        setIsSearchingCustomer(false);
      }
    } else {
      setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: false }));
    }
  };

  // Add one-time custom item with GST config to active space
  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || Number(customPrice) < 0) return;

    const rate = customApplyGst
      ? customIsCustomRate
        ? Math.max(0, Number(customCustomRateStr) || 0)
        : customGstRate
      : 0;

    const targetSpaceId = activeSpace.id;
    const newLine: CartLine = {
      tempId: "tmp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      itemId: null,
      name: customName.trim(),
      unitPrice: Number(customPrice) || 0,
      quantity: Math.max(1, Number(customQty) || 1),
      unitLabel: customUnit.trim() || undefined,
      taxTreatment: customApplyGst ? customTaxTreatment : "EXEMPT",
      gstRate: rate,
      priceType: customPriceType,
      hsnSacCode: customHsn.trim() || null,
    };

    updateSpaceById(targetSpaceId, (sp) => ({
      ...sp,
      items: [...sp.items, newLine],
    }));

    setCustomName("");
    setCustomPrice("");
    setCustomQty("1");
    setCustomUnit("");
    setCustomHsn("");
    setCustomApplyGst(false);
    setShowCustomModal(false);
  };

  // Complete Bill Submission for active space
  const handleCompleteBill = () => {
    const targetSpace = activeSpace;
    const targetSpaceId = targetSpace.id;

    if (targetSpace.items.length === 0) {
      setSubmitError("Please add at least one item to complete the bill.");
      return;
    }

    setSubmitError(null);

    // Cancel any pending debounced sync so it doesn't race with checkout reset
    const existingTimer = syncTimersRef.current.get(targetSpaceId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      syncTimersRef.current.delete(targetSpaceId);
    }
    pendingResyncSpacesRef.current.delete(targetSpaceId);
    spaceMutationEpochRef.current[targetSpaceId] =
      (spaceMutationEpochRef.current[targetSpaceId] || 0) + 1;

    const currentStaff =
      staffList?.find((s) => s.id === targetSpace.staffId) || defaultStaff;

    const storageKey = `pos_active_checkout_key_${targetSpaceId}`;
    if (!checkoutIdempotencyBySpaceRef.current[targetSpaceId]) {
      try {
        const stored = sessionStorage.getItem(storageKey);
        if (stored) {
          checkoutIdempotencyBySpaceRef.current[targetSpaceId] = stored;
        } else {
          const newKey = "pos_" + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
          checkoutIdempotencyBySpaceRef.current[targetSpaceId] = newKey;
          sessionStorage.setItem(storageKey, newKey);
        }
      } catch {
        checkoutIdempotencyBySpaceRef.current[targetSpaceId] =
          "pos_" + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
      }
    }

    startTransition(async () => {
      try {
        const pendingSync = inFlightSyncPromisesRef.current.get(targetSpaceId);
        if (pendingSync) {
          await pendingSync;
        }

        const res = await completeBillAction({
          idempotencyKey: checkoutIdempotencyBySpaceRef.current[targetSpaceId] || undefined,
          spaceId: targetSpaceId !== "default" ? targetSpaceId : undefined,
          items: targetSpace.items.map((c) => ({
            itemId: c.itemId,
            name: c.name,
            unitPrice: c.unitPrice,
            quantity: c.quantity,
            unitLabel: c.unitLabel,
            hsnSacCode: c.hsnSacCode,
            taxTreatment: c.taxTreatment,
            gstRate: c.gstRate,
            priceType: c.priceType,
          })),
          customerName: targetSpace.customerName.trim() || undefined,
          customerPhone: targetSpace.customerPhone.trim() || undefined,
          staffId: currentStaff?.id || undefined,
          staffName: currentStaff?.name || undefined,
          placeOfSupplyState: business.state || undefined,
          discountType: targetSpace.discountType,
          discountValue: Number(targetSpace.discountValue) || 0,
          paymentStatus: "PAID",
          paymentMethod: targetSpace.paymentMethod,
        });

        if (!res) {
          return;
        }

        if (!res.success) {
          if (
            res.error?.toLowerCase().includes("expired") ||
            res.error?.toLowerCase().includes("subscription") ||
            res.error?.toLowerCase().includes("suspended")
          ) {
            setShowExpiredPopup(true);
          } else {
            setSubmitError(res.error || "Failed to complete bill. Please check values.");
          }
        } else if (res.billId) {
          checkoutIdempotencyBySpaceRef.current[targetSpaceId] = null;
          try {
            sessionStorage.removeItem(storageKey);
            localStorage.removeItem(DRAFT_STORAGE_KEY);
          } catch {}

          // Reset ONLY the completed space locally, keeping other spaces intact
          hasLocalMutationRef.current = true;
          const resetSpaces = latestSpacesRef.current.map((sp) =>
            sp.id === targetSpaceId
              ? {
                  ...sp,
                  items: [],
                  customerPhone: "",
                  customerName: "",
                  staffId: defaultStaffId,
                  discountType: null,
                  discountValue: "0",
                  paymentMethod: "CASH" as const,
                }
              : sp
          );
          try {
            sessionStorage.setItem(
              SPACES_MIRROR_STORAGE_KEY,
              JSON.stringify({ updatedAt: Date.now(), spaces: resetSpaces })
            );
          } catch {}
          setSpaces(resetSpaces);
          setCashReceivedBySpace((prev) => ({ ...prev, [targetSpaceId]: "" }));
          setExistingCustomerFoundBySpace((prev) => ({ ...prev, [targetSpaceId]: false }));
          router.push(`/app/bills/${res.billId}${res.shareToken ? `?token=${res.shareToken}` : ""}`);
        }
      } catch (err) {
        if (isDeploymentSkewError(err) && triggerSafeAutoReload()) {
          return;
        }
        setSubmitError("App updated or connection interrupted. Please refresh or tap Complete Bill again.");
      }
    });
  };

  const paymentIcons = {
    CASH: <Banknote className="w-[0.8125rem] h-[0.8125rem]" />,
    UPI: <QrCode className="w-[0.8125rem] h-[0.8125rem]" />,
    CARD: <CreditCard className="w-[0.8125rem] h-[0.8125rem]" />,
  };

  const cashReceivedAmount = cashReceived.trim() ? Number(cashReceived) : null;
  const cashDifference =
    cashReceivedAmount !== null && Number.isFinite(cashReceivedAmount)
      ? Math.round((cashReceivedAmount - Number(totals.grandTotal)) * 100) / 100
      : null;
  const cartCount = cart.reduce((acc, it) => acc + it.quantity, 0);

  // Custom Item Live Preview
  const customEffectiveRate = customApplyGst
    ? customIsCustomRate
      ? Math.max(0, Number(customCustomRateStr) || 0)
      : customGstRate
    : 0;

  const customPreview = useMemo(() => {
    return calculateItemGstPreview({
      unitPrice: customPrice,
      gstRate: customEffectiveRate,
      priceType: customPriceType,
      taxTreatment: customApplyGst ? customTaxTreatment : "EXEMPT",
      isRegisteredBusiness: !isCompositionOrUnregistered,
    });
  }, [
    customPrice,
    customEffectiveRate,
    customPriceType,
    customApplyGst,
    customTaxTreatment,
    isCompositionOrUnregistered,
  ]);

  // ─── Billing Spaces Strip (up to 8 concurrent spaces) ──────────────────────
  const renderSpacesBar = (mode: "desktop" | "mobile") => {
    const listRef = mode === "desktop" ? desktopSpacesListRef : mobileSpacesListRef;
    const canAddSpace = spaces.length < MAX_BILLING_SPACES;

    return (
      <div className="flex min-w-0 items-center gap-1.5">
        <div
          ref={listRef}
          role="tablist"
          aria-label="Billing spaces"
          className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto scroll-smooth py-0.5"
        >
          {spaces.map((sp) => {
            const isActive = sp.id === activeSpace.id;
            const spaceQtyCount = sp.items.reduce((acc, it) => acc + it.quantity, 0);
            const hasItems = spaceQtyCount > 0;
            const canDelete = !sp.isDefault && spaces.length > 1;

            return (
              <div
                key={sp.id}
                data-space-id={sp.id}
                role="presentation"
                className={`inline-flex h-7 min-w-[2.75rem] shrink-0 items-center justify-center rounded-full border transition-all ${
                  isActive
                    ? "border-blue-700 bg-blue-600 text-white shadow-[0_2px_8px_rgba(37,99,235,0.22)]"
                    : hasItems
                    ? "border-violet-300 bg-violet-50 text-violet-900 hover:border-violet-400 hover:bg-violet-100/80"
                    : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => selectSpace(sp.id)}
                  title={sp.name}
                  className={`inline-flex h-full flex-1 items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap text-[0.6875rem] font-semibold ${
                    isActive ? "pl-2.5 pr-1 text-white" : "px-3"
                  }`}
                >
                  <span className="max-w-[6.5rem] truncate sm:max-w-[7.5rem]">{sp.name}</span>
                  {hasItems && (
                    <span
                      className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] font-bold leading-none tabular-nums shadow-xs ${
                        isActive
                          ? "bg-white text-slate-950"
                          : "bg-violet-700 text-white"
                      }`}
                    >
                      {spaceQtyCount}
                    </span>
                  )}
                </button>

                {isActive && (
                  <div className="flex items-center pr-1 gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openRenameModal(sp);
                      }}
                      title={`Rename ${sp.name}`}
                      aria-label={`Rename space ${sp.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-blue-100 transition-colors hover:bg-white/20 hover:text-white cursor-pointer"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          requestDeleteSpace(sp);
                        }}
                        title={`Delete ${sp.name}`}
                        aria-label={`Delete space ${sp.name}`}
                        className="flex h-5 w-5 items-center justify-center rounded-full text-blue-100 transition-colors hover:bg-red-500 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {canAddSpace ? (
          <button
            type="button"
            disabled={isSpaceMutating}
            onClick={handleCreateSpace}
            title={`Add billing space (${spaces.length}/${MAX_BILLING_SPACES})`}
            aria-label="Add new billing space"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400 bg-white text-slate-700 transition-colors hover:border-blue-600 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {isSpaceMutating ? <AppLoader size="xs" decorative /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span
            className="inline-flex h-7 shrink-0 items-center rounded-full border border-slate-200 bg-slate-100 px-2 text-[0.625rem] font-semibold text-slate-500 tabular-nums"
            title="Maximum 8 billing spaces reached"
          >
            8/8
          </span>
        )}
      </div>
    );
  };

  // ─── Item Catalog Panel ─────────────────────────────────────────────────────
  const renderItemsPanel = () => (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-white md:bg-[#fbfaf7]">
      {/* Search + Custom */}
      <div className="billing-items-toolbar px-[1rem] py-[0.625rem] md:px-[1.25rem] md:py-[0.625rem] border-b border-[#e8e5dc] space-y-[0.5rem] bg-white shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
          <div className="shrink-0">
            <h1 className="billing-page-title text-[1.125rem] font-semibold tracking-[-0.025em] text-slate-950">Create a new bill</h1>
          </div>
          <div className="order-3 hidden w-full min-w-0 md:block lg:order-2 lg:w-auto lg:flex-1">
            {renderSpacesBar("desktop")}
          </div>
          <div className="order-2 shrink-0 rounded-full border border-blue-700 bg-blue-600 px-[0.625rem] py-[0.25rem] text-[0.6875rem] font-semibold text-white shadow-sm lg:order-3">
            {filteredItems.length} items
          </div>
        </div>
        <div className="flex items-center gap-[0.5rem]">
          <div className="relative min-w-0 flex-1">
            <Search className="w-[0.875rem] h-[0.875rem] absolute left-[0.75rem] top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by item name, category, or HSN"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="billing-item-search-input w-full h-[2.5rem] pl-[2.25rem] pr-[2.25rem] bg-white border-2 border-slate-400 rounded-[0.625rem] text-sm placeholder:text-slate-500 focus:outline-none focus:ring-[0.1875rem] focus:ring-blue-500/15 focus:border-[#2563eb] focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-[0.625rem] top-1/2 -translate-y-1/2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-[0.375rem]"
              >
                <X className="w-[0.875rem] h-[0.875rem]" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="billing-custom-item-button h-9 shrink-0 flex items-center justify-center gap-1.5 px-3 bg-[#0a0e1a] hover:bg-[#1d2539] text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-sm active:scale-[0.98]"
          >
            <Plus className="w-[1rem] h-[1rem]" />
            <span>Custom item</span>
          </button>
        </div>

        <CategoryFilter
          categories={categories}
          selectedCategory={selectedCategory}
          onSelect={setSelectedCategory}
          allCount={initialItems.length}
          categoryCounts={categoryCounts}
        />
      </div>

      {/* Item Grid (scrollable) */}
      <div className="app-scroll flex-1 p-[1rem] md:p-[1.25rem] bg-[#fbfaf7]">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12 px-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mb-2.5">
              <ShoppingBag className="w-6 h-6 text-slate-300" />
            </div>
            {initialItems.length === 0 ? (
              <>
                <p className="text-slate-800 font-bold text-sm">No items added yet</p>
                <p className="text-slate-500 text-xs mt-1 max-w-xs leading-relaxed">
                  Add your products or services once in Items to bill with one tap, or use + Custom item above.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    href="/app/items"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add First Item
                  </Link>
                  <button
                    type="button"
                    onClick={dispatchOpenWalkthrough}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    Take App Tour
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-slate-700 font-bold text-sm">No items found</p>
                <p className="text-slate-400 text-xs mt-1">Try another search or add a custom item.</p>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] content-start gap-[0.875rem] md:gap-[1rem] pb-[0.5rem]">
            {filteredItems.map((item) => {
              const inCart = cart.find((l) => l.itemId === item.id);
              const isTaxable = item.taxTreatment === "TAXABLE" && (item.gstRate || 0) > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addToCart(item)}
                  className={`text-left w-full min-w-[12rem] min-h-[8.5rem] p-[0.875rem] rounded-[1rem] border-2 transition-all duration-200 active:scale-[0.98] flex flex-col justify-between gap-2 relative cursor-pointer group ${
                    inCart
                      ? "bg-[#edf3ff] border-[#2563eb] shadow-[0_8px_24px_rgba(37,99,235,0.10)]"
                      : "bg-white border-[#d5d9e2] shadow-[0_2px_10px_rgba(10,14,26,0.035)] hover:border-[#9db8ff] hover:shadow-[0_10px_28px_rgba(37,99,235,0.08)] hover:-translate-y-0.5"
                  }`}
                >
                  {inCart && (
                    <span
                      className="absolute right-[0.625rem] top-[0.625rem] z-20 inline-flex h-[1.5rem] min-w-[1.5rem] items-center justify-center gap-[0.25rem] rounded-full border border-blue-700 bg-blue-600 px-[0.375rem] text-[0.625rem] font-bold tabular-nums text-white shadow-[0_0.25rem_0.625rem_rgba(37,99,235,0.24)]"
                      aria-label={`${inCart.quantity} selected`}
                    >
                      <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-white" />
                      {inCart.quantity}
                    </span>
                  )}
                  <div className={`min-w-0 space-y-1 ${inCart ? "pr-9" : ""}`}>
                    {item.category && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="max-w-full truncate rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[0.625rem] font-bold uppercase leading-[1rem] tracking-[0.08em] text-violet-800 md:text-[0.6875rem]">
                          {item.category}
                        </span>
                      </div>
                    )}
                    <p className="font-extrabold text-slate-950 text-[0.875rem] md:text-[0.9375rem] leading-[1.25] line-clamp-2 pt-[0.25rem] break-words">
                      {item.name}
                    </p>
                  </div>
                  <div className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                    <div className="flex min-w-0 items-center justify-end gap-1.5">
                      <p className="shrink-0 rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-700 text-[0.9375rem] leading-none tabular-nums">
                        ₹{item.unitPrice.toFixed(2)}
                      </p>
                      {item.unitLabel ? (
                        <span className="max-w-[4rem] truncate text-[0.6875rem] leading-none font-medium text-slate-500">/{item.unitLabel}</span>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile Sticky Bar */}
      {cartCount > 0 && (
        <div className="billing-mobile-review-bar md:hidden z-30 shrink-0 border-t border-slate-300 px-2.5 py-2 shadow-[0_-3px_12px_rgba(15,23,42,0.06)]">
          <button
            type="button"
            onClick={() => setMobileTab("bill")}
            className="billing-mobile-review-button flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:border-blue-200 active:bg-slate-50 cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex min-h-6 shrink-0 items-center justify-center gap-1 rounded-full bg-blue-50 px-2 text-[0.625rem] font-semibold leading-none tabular-nums text-blue-700 ring-1 ring-inset ring-blue-100">
                {cartCount} {cartCount === 1 ? "item" : "items"}
              </span>
              <span className="flex shrink-0 items-baseline gap-1 font-semibold tabular-nums text-slate-900">
                <span className="text-[0.625rem] text-slate-500">₹</span>
                <span>{totals.grandTotal}</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 font-semibold text-blue-700">
              <span>Review bill</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </button>
        </div>
      )}
    </div>
  );

  // ─── Bill / Cart Panel (Zero-Scroll Architecture) ───────────────────────────
  const renderBillPanel = () => (
    <div className="billing-bill-panel relative flex flex-col h-full min-h-0 overflow-hidden bg-[#f7f6f1] select-none">
      {/* 2. Customer Info (shrink-0) */}
      <div className="shrink-0 bg-white px-[0.75rem] sm:px-[1rem] md:px-[1.25rem] py-[0.625rem] border-b border-[#e7e4db] space-y-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#edf3ff] text-[#2563eb]">
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="truncate text-[0.75rem] sm:text-[0.8125rem] font-semibold text-slate-800">Customer details</span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {staffList && staffList.length > 0 && (
              <span className="billing-staff-select relative inline-flex shrink-0">
                <AppSelect
                  value={selectedStaffId}
                  onChange={(nextStaffId) => {
                    updateSpaceById(activeSpace.id, (sp) => ({ ...sp, staffId: nextStaffId }));
                  }}
                  options={staffList.map((s) => ({
                    value: s.id,
                    label: `${s.name}${staffList.length > 1 && s.isDefault ? " (Default)" : ""}`,
                  }))}
                  ariaLabel="Assign staff"
                  minMenuWidth={180}
                  className="h-7 w-[clamp(5.75rem,27vw,10rem)] rounded-lg border border-slate-300 bg-white px-2 text-[0.625rem] font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-600 focus:outline-none focus:ring-[0.1875rem] focus:ring-blue-500/15 cursor-pointer sm:w-40 md:w-44"
                />
              </span>
            )}
            {(cart.length > 0 || customerPhone || customerName || discountType !== null) && (
              <button
                type="button"
                onClick={requestClearCart}
                className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[0.625rem] font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer whitespace-nowrap"
                title={`Clear bill for space ${activeSpace.name}`}
                aria-label={`Clear bill for space ${activeSpace.name}`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="relative min-w-0">
            <Phone className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              type="tel"
              placeholder="Mobile number"
              value={customerPhone}
              autoComplete="off"
              onChange={(e) => handlePhoneChange(e.target.value)}
              className={`billing-customer-input h-9 w-full min-w-0 pl-8 ${isSearchingCustomer || existingCustomerFound ? "pr-9" : "pr-2.5"} bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-[0.1875rem] focus:ring-blue-500/15 focus:border-[#2563eb] transition-colors`}
            />
            {isSearchingCustomer && (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-600" aria-hidden="true">
                <AppLoader size="sm" decorative className="flex" />
              </span>
            )}
            {!isSearchingCustomer && existingCustomerFound && (
              <span className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center text-green-600" role="status" aria-label="Existing customer found" title="Saved customer">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
          <div className="relative min-w-0">
            <User className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Customer name"
              value={customerName}
              autoComplete="off"
              onChange={(e) => {
                const nextName = e.target.value;
                updateSpaceById(activeSpace.id, (sp) => ({ ...sp, customerName: nextName }));
              }}
              className="billing-customer-input h-9 w-full min-w-0 pl-8 pr-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-[0.1875rem] focus:ring-blue-500/15 focus:border-[#2563eb] transition-colors"
            />
          </div>
          {isSearchingCustomer && (
            <div
              role="status"
              aria-live="polite"
              className="col-span-2 flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700"
            >
              <AppLoader size="sm" decorative />
              Looking up customer...
            </div>
          )}
        </div>
      </div>

      {cart.length > 0 && (
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#e7e4db] bg-white px-[0.75rem] py-1 md:px-[1rem]">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[0.6875rem] font-semibold text-slate-700">Items in bill</span>
            <span
              className="inline-flex max-w-[7rem] items-center truncate rounded border border-blue-200 bg-blue-50 px-1.5 py-px text-[0.625rem] font-semibold text-blue-700"
              title={`Active space: ${activeSpace.name}`}
            >
              {activeSpace.name}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[0.625rem] font-semibold tabular-nums text-white shadow-sm">
            {cartCount} {cartCount === 1 ? "item" : "items"}
          </span>
        </div>
      )}

      {/* 3. Items in Bill (Scrollable Area) */}
      <div className="billing-bill-items app-scroll flex-1 min-h-[6rem] px-[0.75rem] py-[0.625rem] md:px-[1rem] md:py-[0.75rem] space-y-[0.625rem] bg-[#efeee8]">
        {cart.length === 0 ? (
          <div className="mx-auto flex h-full max-h-[16rem] w-full flex-col items-center justify-center rounded-[1rem] border border-dashed border-[#ddd9ce] bg-white/55 px-[1rem] text-center">
            <div className="mb-[0.75rem] w-[3rem] h-[3rem] rounded-[0.875rem] bg-[#edf3ff] flex items-center justify-center text-[#2563eb] shadow-[0_0.5rem_1.25rem_rgba(37,99,235,0.08)]">
              <ReceiptText className="w-[1.375rem] h-[1.375rem]" />
            </div>
            <p className="text-[0.875rem] font-black text-slate-800">Your bill is ready for items</p>
            <p className="mt-[0.25rem] max-w-[14rem] text-[0.75rem] font-semibold leading-[1.4] text-slate-400">Choose products from the catalog to start a new order.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {totals.items.map((processed, idx) => {
              const line = cart[idx];
              if (!line) return null;
              const isRecent = recentlyAddedId === line.tempId;
              const isTaxable = line.taxTreatment === "TAXABLE" && Number(line.gstRate) > 0;

              return (
                <div
                  key={line.tempId}
                  className={`grid min-h-[3.25rem] grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1.5 rounded-[0.75rem] border px-2 py-1.5 transition-colors duration-200 ${
                    isRecent
                      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500/15"
                      : "border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-slate-300"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-[0.75rem] font-semibold leading-4 text-slate-900">{line.name}</p>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
                      <span className="shrink-0 text-[0.625rem] font-medium tabular-nums text-slate-600">
                        ₹{line.unitPrice.toFixed(2)}
                      </span>
                      {isTaxable ? (
                        <span className="inline-flex shrink-0 items-center rounded border border-blue-100 bg-blue-50 px-1 py-px text-[0.5625rem] font-semibold text-blue-700">
                          {line.gstRate}% {line.priceType === "INCLUSIVE" ? "Incl" : "Excl"}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded bg-slate-100 px-1 py-px text-[0.5625rem] font-medium text-slate-500">
                          0%
                        </span>
                      )}
                      {line.hsnSacCode && (
                        <span className="truncate text-[0.5625rem] text-slate-400">#{line.hsnSacCode}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex h-7 shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQuantity(line.tempId, -1)}
                      className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 active:scale-95 cursor-pointer"
                      title="Decrease quantity"
                      aria-label={`Decrease ${line.name} quantity`}
                    >
                      <Minus className="h-3 w-3" strokeWidth={2.5} />
                    </button>
                    <span className="min-w-[1rem] text-center text-xs font-semibold tabular-nums text-slate-900">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(line.tempId, 1)}
                      className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm transition-colors hover:bg-blue-700 active:scale-95 cursor-pointer"
                      title="Increase quantity"
                      aria-label={`Increase ${line.name} quantity`}
                    >
                      <Plus className="h-3 w-3" strokeWidth={2.5} />
                    </button>
                  </div>

                  <div className="w-[3.5rem] shrink-0 text-right">
                    <div className="text-xs font-semibold tabular-nums text-slate-900">₹{processed.lineTotal}</div>
                    {isTaxable && (
                      <div className="text-[0.5625rem] tabular-nums text-slate-400">
                        Tax: ₹{processed.totalTax}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => removeFromCart(line.tempId)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    title="Remove item"
                    aria-label={`Remove ${line.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Checkout options */}
      <div className="shrink-0 space-y-1 border-t border-slate-200 bg-[#f8fafc] px-3 py-1.5">
        <div className="rounded-md border border-slate-200 bg-white px-2 py-1">
          <div className="flex min-h-7 items-center justify-between gap-2">
            <span className="flex shrink-0 items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-700">
              <Tag className="h-3.5 w-3.5 text-blue-600" /> Discount
            </span>
            <div className="flex min-w-0 items-center gap-1">
              <div className="flex shrink-0 items-center rounded-md bg-slate-100 p-0.5">
                <button
                  type="button"
                  aria-pressed={discountType === null}
                  onClick={() => {
                    updateSpaceById(activeSpace.id, (sp) => ({
                      ...sp,
                      discountType: null,
                      discountValue: "0",
                    }));
                  }}
                  className={`h-6 rounded px-1.5 text-[0.5625rem] font-semibold transition-colors cursor-pointer ${
                    discountType === null ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  None
                </button>
                <button
                  type="button"
                  aria-pressed={discountType === "FIXED"}
                  onClick={() => {
                    updateSpaceById(activeSpace.id, (sp) => ({
                      ...sp,
                      discountType: "FIXED",
                      discountValue: sp.discountValue === "0" ? "10" : sp.discountValue,
                    }));
                  }}
                  className={`h-6 rounded px-1.5 text-[0.5625rem] font-semibold transition-colors cursor-pointer ${
                    discountType === "FIXED" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  ₹ Flat
                </button>
                <button
                  type="button"
                  aria-pressed={discountType === "PERCENTAGE"}
                  onClick={() => {
                    updateSpaceById(activeSpace.id, (sp) => ({
                      ...sp,
                      discountType: "PERCENTAGE",
                      discountValue: sp.discountValue === "0" ? "5" : sp.discountValue,
                    }));
                  }}
                  className={`h-6 rounded px-1.5 text-[0.5625rem] font-semibold transition-colors cursor-pointer ${
                    discountType === "PERCENTAGE" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  % Off
                </button>
              </div>
              {discountType && (
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discountValue}
                  aria-label={discountType === "FIXED" ? "Discount amount in rupees" : "Discount percentage"}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    updateSpaceById(activeSpace.id, (sp) => ({ ...sp, discountValue: nextVal }));
                  }}
                  className="h-7 w-12 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-right text-[0.6875rem] font-semibold tabular-nums text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              )}
            </div>
          </div>

          <div className="mt-0.5 flex min-h-6 items-center justify-between border-t border-slate-100 pt-0.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <Percent className="h-3 w-3 shrink-0 text-slate-400" />
              <span className="text-[0.625rem] font-medium text-slate-600">GST</span>
              {totals.gstSummary.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showTaxBreakdownModal}
                  onClick={() => setShowTaxBreakdownModal(!showTaxBreakdownModal)}
                  className="text-[0.5625rem] font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {showTaxBreakdownModal ? "Hide details" : "View details"}
                </button>
              )}
            </div>
            <span className="text-[0.6875rem] font-semibold tabular-nums text-slate-800">₹{totals.totalTax}</span>
          </div>

          {showTaxBreakdownModal && totals.gstSummary.length > 0 && (
            <div className="mt-1 max-h-20 space-y-1 overflow-y-auto rounded-md bg-slate-50 px-2 py-1.5 text-[0.5625rem]">
              <div className="grid grid-cols-4 border-b border-slate-200 pb-1 font-semibold text-slate-500">
                <span>Rate</span>
                <span className="text-right">Taxable</span>
                <span className="text-right">{totals.isInterState ? "IGST" : "CGST+SGST"}</span>
                <span className="text-right">Tax</span>
              </div>
              {totals.gstSummary.map((grp) => (
                <div key={grp.gstRate} className="grid grid-cols-4 font-medium tabular-nums text-slate-700">
                  <span>{grp.gstRate}%</span>
                  <span className="text-right">₹{grp.taxableAmount}</span>
                  <span className="text-right">
                    {totals.isInterState
                      ? `₹${grp.igstAmount}`
                      : `₹${(Number(grp.cgstAmount) + Number(grp.sgstAmount)).toFixed(2)}`}
                  </span>
                  <span className="text-right font-semibold text-blue-700">₹{grp.totalTax}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1">
          <span className="w-14 shrink-0 text-[0.625rem] font-semibold text-slate-600">Payment</span>
          <div className="grid flex-1 grid-cols-3 gap-1">
            {(["CASH", "UPI", "CARD"] as const).map((method) => (
              <button
                key={method}
                type="button"
                aria-pressed={paymentMethod === method}
                onClick={() => {
                  const targetSpaceId = activeSpace.id;
                  updateSpaceById(targetSpaceId, (sp) => ({ ...sp, paymentMethod: method }));
                  if (method !== "CASH") {
                    setCashReceivedBySpace((prev) => ({ ...prev, [targetSpaceId]: "" }));
                  }
                }}
                className={`flex h-7 min-w-0 items-center justify-center gap-1 rounded-md border px-0.5 text-[0.5625rem] font-semibold transition-colors cursor-pointer ${
                  paymentMethod === method
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                {paymentIcons[method]}
                <span className="truncate">{method}</span>
              </button>
            ))}
          </div>
        </div>
        {paymentMethod === "CASH" && cart.length > 0 && (
          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-blue-100 bg-blue-50/60 px-2 py-1.5">
            <label className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[0.625rem] font-semibold text-slate-600">Cash received</span>
              <span className="flex h-7 min-w-0 flex-1 items-center rounded-md border border-slate-200 bg-white px-2">
                <span className="mr-1 text-[0.6875rem] text-slate-400">₹</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={cashReceived}
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    const targetSpaceId = activeSpace.id;
                    setCashReceivedBySpace((prev) => ({ ...prev, [targetSpaceId]: nextVal }));
                  }}
                  aria-label="Cash received from customer"
                  placeholder="0.00"
                  className="h-full w-full min-w-0 border-0 bg-transparent p-0 text-right text-xs font-semibold tabular-nums text-slate-900 outline-none focus:ring-0"
                />
              </span>
            </label>
            <div className="min-w-[5.5rem] text-right">
              {cashDifference === null ? (
                <span className="text-[0.5625rem] font-medium text-slate-500">Enter amount</span>
              ) : (
                <>
                  <span className="block text-[0.5625rem] font-medium text-slate-500">
                    {cashDifference >= 0 ? "Change to return" : "Balance due"}
                  </span>
                  <span className={`block text-xs font-bold tabular-nums ${
                    cashDifference >= 0 ? "text-emerald-700" : "text-amber-700"
                  }`}>
                    ₹{Math.abs(cashDifference).toFixed(2)}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pinned checkout footer */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-3 py-1.5">
        {submitError && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[0.6875rem] text-red-700">
            <span>{submitError}</span>
            <button type="button" onClick={() => setSubmitError(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-3">
          <div className="min-w-0 shrink-0">
            <span className="mb-0.5 block text-[0.5625rem] font-semibold uppercase leading-none tracking-[0.1em] text-slate-500">
              Total payable
            </span>
            <span className="flex items-baseline gap-1 text-[1.25rem] font-bold leading-tight tracking-tight tabular-nums text-slate-950">
              <span className="text-[1rem] font-semibold text-slate-600">₹</span>
              <span>{totals.grandTotal}</span>
            </span>
          </div>

          <button
            type="button"
            disabled={isPending || cart.length === 0}
            onClick={handleCompleteBill}
            className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-[0.6875rem] font-semibold transition-colors cursor-pointer ${
              isPending || cart.length === 0
                ? "cursor-not-allowed bg-slate-200 text-slate-500"
                : "bg-blue-600 text-white shadow-sm hover:bg-blue-700 active:bg-blue-800"
            }`}
          >
            {isPending ? (
              <>
                <AppLoader size="xs" tone="current" decorative />
                <span>Completing...</span>
              </>
            ) : (
              <>
                <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                <span>Complete Bill</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative h-full min-h-0">
      {/* ─── Tablet & Desktop Layout (md+): Side-by-side ───────────────────── */}
      <div className="app-container hidden md:grid md:grid-cols-12 gap-3 overflow-hidden bg-[#f2f0e8]">
        {/* Left: Items (md: 6 cols, lg: 7 cols) */}
        <div className="md:col-span-6 lg:col-span-7 border border-[#e6e3da] rounded-[20px] flex flex-col overflow-hidden bg-white h-full min-h-0 shadow-[0_8px_30px_rgba(10,14,26,0.04)]">
          {renderItemsPanel()}
        </div>

        {/* Right: Bill (md: 6 cols, lg: 5 cols) */}
        <div className="md:col-span-6 lg:col-span-5 bg-[#fbfaf7] border border-[#e6e3da] rounded-[20px] flex flex-col overflow-hidden h-full min-h-0 shadow-[0_8px_30px_rgba(10,14,26,0.04)]">
          {renderBillPanel()}
        </div>
      </div>

      {/* ─── Mobile Layout (<md): Spaces strip + Tab switcher ─────────── */}
      <div className="md:hidden flex flex-col h-full min-h-0 overflow-hidden">
        <div className="bg-[#fbfaf7] border-b border-slate-200 px-2.5 py-1.5 shrink-0">
          {renderSpacesBar("mobile")}
        </div>
        <div className="flex bg-white border-b border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab("items")}
            className={`flex-1 py-2 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              mobileTab === "items"
                ? "border-blue-600 text-blue-600 bg-blue-50/50"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Items
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("bill")}
            className={`flex-1 py-2 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              mobileTab === "bill"
                ? "border-blue-600 text-blue-600 bg-blue-50/50"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            Bill
            {cartCount > 0 && (
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1 text-[0.625rem] font-semibold leading-none tabular-nums text-white">
                {cartCount}
              </span>
            )}
          </button>
        </div>

        <div className={`flex-1 overflow-hidden min-h-0 ${mobileTab === "bill" ? "bg-slate-50/70" : "bg-white"}`}>
          {mobileTab === "items" ? renderItemsPanel() : renderBillPanel()}
        </div>
      </div>

      {isPending && (
        <div
          className="no-print absolute inset-0 z-40 flex items-center justify-center bg-white/40 p-4 backdrop-blur-[3px]"
          role="status"
          aria-live="assertive"
          aria-label="Loading"
        >
          <div className="rounded-2xl border border-slate-200 bg-white px-8 pb-5 pt-6 shadow-xl">
            <PageLoader label="Loading" />
          </div>
        </div>
      )}

      {showClearBillModal && (
        <AppModal
          title={`Clear bill in "${activeSpace.name}"?`}
          subtitle="Only this billing space will be cleared. Other spaces stay intact."
          onClose={() => setShowClearBillModal(false)}
          size="sm"
        >
          <div className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/70 p-3">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-sm leading-5 text-slate-700">
              The current items, discounts, and customer details in <span className="font-semibold">{activeSpace.name}</span> will be cleared. This cannot be undone.
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowClearBillModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              Keep bill
            </button>
            <button
              type="button"
              onClick={clearCart}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 cursor-pointer"
            >
              Clear bill
            </button>
          </div>
        </AppModal>
      )}

      {/* ─── Rename Billing Space Modal ─────────────────────────────────────── */}
      {editingSpace && (
        <AppModal
          title="Rename billing space"
          subtitle="Label this space like Table 1, Seat 5, or Parcel."
          onClose={() => {
            if (!isSpaceMutating) setEditingSpace(null);
          }}
          size="sm"
        >
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <div>
              <label htmlFor="billing-space-name-input" className="mb-1.5 block text-xs font-bold text-slate-700">
                Space Name
              </label>
              <input
                ref={renameInputRef}
                id="billing-space-name-input"
                type="text"
                maxLength={MAX_BILLING_SPACE_NAME_LENGTH}
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                  if (renameError) setRenameError(null);
                }}
                placeholder="e.g., Table 1, Seat 5, Parcel"
                className="w-full px-3.5 py-2.5 text-sm font-semibold"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Max {MAX_BILLING_SPACE_NAME_LENGTH} characters</span>
                <span className="tabular-nums">{renameValue.trim().length}/{MAX_BILLING_SPACE_NAME_LENGTH}</span>
              </div>
              {renameError && (
                <p className="mt-1.5 text-xs font-semibold text-red-600">{renameError}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {!editingSpace.isDefault && spaces.length > 1 ? (
                <button
                  type="button"
                  disabled={isSpaceMutating}
                  onClick={() => requestDeleteSpace(editingSpace)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete space
                </button>
              ) : (
                <span className="text-[11px] font-medium text-slate-400">Primary space</span>
              )}

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSpaceMutating}
                  onClick={() => setEditingSpace(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSpaceMutating || !renameValue.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {isSpaceMutating ? <AppLoader size="xs" tone="current" decorative /> : null}
                  <span>Save name</span>
                </button>
              </div>
            </div>
          </form>
        </AppModal>
      )}

      {/* ─── Delete Non-Empty Space Confirmation Modal ──────────────────────── */}
      {deletingSpace && (
        <AppModal
          title={`Delete space "${deletingSpace.name}"?`}
          subtitle="This space currently has an ongoing bill."
          onClose={() => {
            if (!isSpaceMutating) setDeletingSpace(null);
          }}
          size="sm"
        >
          <div className="flex items-start gap-3 rounded-xl border border-red-100 bg-red-50/70 p-3">
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <p className="text-sm leading-5 text-slate-700">
              Deleting <span className="font-semibold">{deletingSpace.name}</span> will discard its{" "}
              {deletingSpace.items.length > 0
                ? `${deletingSpace.items.length} line item${deletingSpace.items.length === 1 ? "" : "s"} and `
                : ""}
              unsaved bill details. Other spaces will not be affected.
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              disabled={isSpaceMutating}
              onClick={() => setDeletingSpace(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              Keep space
            </button>
            <button
              type="button"
              disabled={isSpaceMutating}
              onClick={() => executeDeleteSpace(deletingSpace)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50 cursor-pointer"
            >
              {isSpaceMutating ? <AppLoader size="xs" tone="current" decorative /> : null}
              <span>Delete space</span>
            </button>
          </div>
        </AppModal>
      )}

      {/* ─── Custom Item Modal with Complete GST Options ────────────────────────── */}
      {showCustomModal && (
        <div className="mobile-kb-modal-backdrop fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs">
          <div className="mobile-kb-modal-card bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[92vh] overflow-y-auto p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Add Custom Item to Bill</h3>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustomItem} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item / Service Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter a description or note"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Entered Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit Label <span className="font-normal text-slate-400 text-[10px]">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    placeholder="Enter unit label (optional)"
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    HSN/SAC Code (opt)
                  </label>
                  <input
                    type="text"
                    value={customHsn}
                    onChange={(e) => setCustomHsn(e.target.value)}
                    placeholder="Enter code (optional)"
                    className="w-full px-3.5 py-2 text-xs font-mono uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* GST Toggle */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Apply GST on this item</span>
                  <button
                    type="button"
                    onClick={() => setCustomApplyGst(!customApplyGst)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      customApplyGst ? "bg-blue-600" : "bg-slate-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                        customApplyGst ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {customApplyGst && (
                  <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                    {/* Rate Pills */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        GST Rate: {customEffectiveRate}%
                      </label>
                      <div className="grid grid-cols-6 gap-1">
                        {STANDARD_GST_RATES.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              setCustomIsCustomRate(false);
                              setCustomGstRate(r);
                            }}
                            className={`py-1 rounded-lg text-xs font-bold border ${
                              !customIsCustomRate && customGstRate === r
                                ? "bg-blue-600 text-white border-blue-600"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {r}%
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setCustomIsCustomRate(true)}
                          className={`py-1 rounded-lg text-xs font-bold border ${
                            customIsCustomRate
                              ? "bg-blue-600 text-white border-blue-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {customIsCustomRate && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            placeholder="Enter value"
                            value={customCustomRateStr}
                            onChange={(e) => setCustomCustomRateStr(e.target.value)}
                            className="w-24 px-2.5 py-1 text-xs font-bold bg-white border border-slate-200 rounded-lg"
                          />
                          <span className="text-xs text-slate-500">% GST Rate</span>
                        </div>
                      )}
                    </div>

                    {/* Price Type choice */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Price Type
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCustomPriceType("INCLUSIVE")}
                          className={`p-2 rounded-lg border text-left text-xs ${
                            customPriceType === "INCLUSIVE"
                              ? "border-blue-600 bg-blue-50 font-bold text-blue-900"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          Price includes GST
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomPriceType("EXCLUSIVE")}
                          className={`p-2 rounded-lg border text-left text-xs ${
                            customPriceType === "EXCLUSIVE"
                              ? "border-blue-600 bg-blue-50 font-bold text-blue-900"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          Add GST to price
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Preview Card */}
              <div className="bg-[#fffdf7] text-slate-800 p-3 rounded-xl space-y-1 text-xs border border-slate-200">
                <div className="flex justify-between text-slate-400 text-[10px] font-bold uppercase">
                  <span>Base Taxable</span>
                  <span>GST ({customPreview.effectiveRate}%)</span>
                  <span className="text-blue-700">Total</span>
                </div>
                <div className="flex justify-between font-black text-sm">
                  <span>₹{customPreview.taxableValue.toFixed(2)}</span>
                  <span className="text-amber-700">₹{customPreview.gstAmount.toFixed(2)}</span>
                  <span className="text-blue-700">₹{customPreview.finalPrice.toFixed(2)}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="flex-1 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  Add to Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showExpiredPopup && (
        <SubscriptionExpiredScreen
          businessName={business.businessName}
          ownerName={business.ownerName || undefined}
          accountId={business.id}
        />
      )}
    </div>
  );
}
