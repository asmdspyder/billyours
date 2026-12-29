"use client";

import { useEffect, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Receipt,
  Send,
  Store,
} from "lucide-react";
import {
  changeLoginEmailAction,
  changePasswordAction,
  createSupportTicketAction,
  updateBillPreferencesAction,
  updateBusinessDetailsAction,
  type CreatedSupportTicket,
} from "@/actions/settings-actions";
import { INDIAN_STATES } from "@/lib/billing-calculations";
import { AppSelect } from "@/components/ui/app-select";
import { AppLoader } from "@/components/ui/app-loader";
import {
  SubscriptionManagementCard,
  type SubscriptionPaymentItem,
} from "@/components/subscription/subscription-management-card";
import type { BillingFrequency } from "@/lib/razorpay-core";

export type AccountTabId = "profile" | "billing" | "plan" | "password" | "support";

interface AccountWorkspaceProps {
  account: {
    id: string;
    businessName: string;
    ownerName: string;
    businessType: string;
    businessEmail: string | null;
    businessPhone: string | null;
    address: string | null;
    state: string | null;
    currency: string;
    invoicePrefix: string;
    receiptPreference: string;
    defaultTaxRate: string | null;
    defaultTaxLabel: string | null;
    gstin?: string | null;
    gstRegistrationType?: string | null;
    pan?: string | null;
    fssai?: string | null;
    website?: string | null;
    facebook?: string | null;
    instagram?: string | null;
    googleReviewLink?: string | null;
  };
  user: {
    name: string;
    email: string;
  };
  canManageAccount: boolean;
  isImpersonating: boolean;
  subscriptionInitialState: {
    status: "TRIAL" | "ACTIVE" | "EXPIRED";
    daysRemaining: number;
    subscriptionPlan: BillingFrequency | null;
    billingFrequency: BillingFrequency | null;
    razorpaySubscriptionId: string | null;
    razorpayOrderId?: string | null;
    razorpayPlanId: string | null;
    razorpaySubscriptionStatus: string | null;
    lastPaymentId: string | null;
    lastPaymentAt: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
    cancellationReason: string | null;
    trialEndsAt: string;
    subscriptionStartsAt: string | null;
    subscriptionEndsAt: string | null;
    payments: SubscriptionPaymentItem[];
  } | null;
  initialTickets: CreatedSupportTicket[];
}

const SUPPORT_PHONES = [
  { display: "7904561269", tel: "+917904561269", wa: "917904561269" },
  { display: "7845418030", tel: "+917845418030", wa: "917845418030" },
];

const SUPPORT_EMAIL = "team@billyours.in";

function resolveTabFromUrl(canManageAccount: boolean): AccountTabId {
  if (typeof window === "undefined") {
    return canManageAccount ? "profile" : "password";
  }
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get("tab")?.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  if (canManageAccount && (params.has("checkout") || hash === "#subscription" || tabParam === "plan")) {
    return "plan";
  }
  if (hash === "#support" || tabParam === "support") return "support";
  if (hash === "#password" || tabParam === "password") return "password";
  if (canManageAccount && (hash === "#billing" || tabParam === "billing")) return "billing";
  if (canManageAccount && (hash === "#profile" || tabParam === "profile")) return "profile";
  return canManageAccount ? "profile" : "password";
}

export function AccountWorkspace({
  account,
  user,
  canManageAccount,
  isImpersonating,
  subscriptionInitialState,
  initialTickets,
}: AccountWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<AccountTabId>(() =>
    canManageAccount ? "profile" : "password"
  );

  // Sync tab with URL query/hash on mount & hashchange (supports /app/settings#subscription, ?checkout=...)
  useEffect(() => {
    const syncFromUrl = () => {
      setActiveTab(resolveTabFromUrl(canManageAccount));
    };
    syncFromUrl();
    window.addEventListener("hashchange", syncFromUrl);
    return () => window.removeEventListener("hashchange", syncFromUrl);
  }, [canManageAccount]);

  // ─── Business Profile Form State ───────────────────────────────────────────
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [bizFeedback, setBizFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isBizPending, startBizTransition] = useTransition();

  // ─── Bill & Print Preferences State ────────────────────────────────────────
  const [receiptPref, setReceiptPref] = useState<"thermal" | "a4">(
    account.receiptPreference === "a4" ? "a4" : "thermal"
  );
  const [prefixPreview, setPrefixPreview] = useState(account.invoicePrefix || "BY");
  const [prefFeedback, setPrefFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPrefPending, startPrefTransition] = useTransition();

  // ─── Change Password & Login Email State ───────────────────────────────────
  const [loginEmailDisplay, setLoginEmailDisplay] = useState(user.email);
  const [newLoginEmail, setNewLoginEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [alsoUpdateShopEmail, setAlsoUpdateShopEmail] = useState(true);
  const [emailFeedback, setEmailFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isEmailPending, startEmailTransition] = useTransition();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPwdPending, startPwdTransition] = useTransition();

  // ─── Help & Support Ticket State ───────────────────────────────────────────
  const [ticketType, setTicketType] = useState<"ISSUE" | "SUGGESTION">("ISSUE");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");
  const [ticketFeedback, setTicketFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [tickets, setTickets] = useState<CreatedSupportTicket[]>(initialTickets);
  const [isTicketPending, startTicketTransition] = useTransition();

  const handleUpdateBusiness = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBizFeedback(null);
    const formData = new FormData(e.currentTarget);

    startBizTransition(async () => {
      const res = await updateBusinessDetailsAction(formData);
      if (res.success) {
        setBizFeedback({ ok: true, text: "Business details saved." });
        setTimeout(() => setBizFeedback(null), 3500);
      } else {
        setBizFeedback({ ok: false, text: res.error || "Could not save business details." });
      }
    });
  };

  const handleUpdatePreferences = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPrefFeedback(null);
    const formData = new FormData(e.currentTarget);

    startPrefTransition(async () => {
      const res = await updateBillPreferencesAction(formData);
      if (res.success) {
        setPrefFeedback({ ok: true, text: "Billing & print settings saved." });
        setTimeout(() => setPrefFeedback(null), 3500);
      } else {
        setPrefFeedback({ ok: false, text: res.error || "Could not save preferences." });
      }
    });
  };

  const handleChangeLoginEmail = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEmailFeedback(null);

    if (!newLoginEmail.trim() || !emailPassword) {
      setEmailFeedback({ ok: false, text: "Please enter your new email and current password." });
      return;
    }

    const formData = new FormData();
    formData.set("newEmail", newLoginEmail.trim());
    formData.set("currentPassword", emailPassword);
    formData.set("alsoUpdateShopEmail", alsoUpdateShopEmail ? "1" : "0");

    startEmailTransition(async () => {
      const res = await changeLoginEmailAction(formData);
      if (res.success && res.newEmail) {
        setLoginEmailDisplay(res.newEmail);
        setNewLoginEmail("");
        setEmailPassword("");
        setEmailFeedback({
          ok: true,
          text: `Login email updated to ${res.newEmail}. Use this email next time you sign in.`,
        });
      } else {
        setEmailFeedback({ ok: false, text: res.error || "Could not update login email." });
      }
    });
  };

  const handleChangePassword = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwdFeedback({ ok: false, text: "Please fill in all three password fields." });
      return;
    }
    if (newPassword.length < 6) {
      setPwdFeedback({ ok: false, text: "New password must be at least 6 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ ok: false, text: "New passwords do not match." });
      return;
    }

    const formData = new FormData();
    formData.set("currentPassword", currentPassword);
    formData.set("newPassword", newPassword);
    formData.set("confirmPassword", confirmPassword);

    startPwdTransition(async () => {
      const res = await changePasswordAction(formData);
      if (res.success) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPwdFeedback({ ok: true, text: "Password updated successfully." });
      } else {
        setPwdFeedback({ ok: false, text: res.error || "Could not update password." });
      }
    });
  };

  const handleCreateTicket = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTicketFeedback(null);

    if (ticketSubject.trim().length < 3) {
      setTicketFeedback({ ok: false, text: "Please enter a short subject (at least 3 characters)." });
      return;
    }
    if (ticketMessage.trim().length < 5) {
      setTicketFeedback({ ok: false, text: "Please describe your issue or suggestion." });
      return;
    }

    const formData = new FormData();
    formData.set("type", ticketType);
    formData.set("subject", ticketSubject.trim());
    formData.set("message", ticketMessage.trim());

    startTicketTransition(async () => {
      const res = await createSupportTicketAction(formData);
      if (res.success && res.ticket) {
        setTickets((prev) => [res.ticket!, ...prev]);
        setTicketSubject("");
        setTicketMessage("");
        setTicketFeedback({
          ok: true,
          text: `Ticket ${res.ticket.ticketCode} submitted! Our team will review it shortly.`,
        });
      } else {
        setTicketFeedback({ ok: false, text: res.error || "Failed to submit ticket." });
      }
    });
  };

  const tabs: { id: AccountTabId; label: string; icon: typeof Store; ownerOnly?: boolean }[] = [
    { id: "profile", label: "Business Profile", icon: Store, ownerOnly: true },
    { id: "billing", label: "Bill & Print", icon: Receipt, ownerOnly: true },
    { id: "plan", label: "Plan & Billing", icon: CreditCard, ownerOnly: true },
    { id: "password", label: "Login & Security", icon: Lock },
    { id: "support", label: "Help & Support", icon: HelpCircle },
  ];

  const visibleTabs = tabs.filter((t) => !t.ownerOnly || canManageAccount);

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-6">
      {/* Clean Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-950 md:text-2xl">
            Account
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 md:text-sm">
            {account.businessName} · Signed in as <span className="font-semibold text-slate-800">{loginEmailDisplay}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab("support")}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100 cursor-pointer sm:self-auto"
        >
          <HelpCircle className="h-4 w-4" />
          <span>Having trouble? Contact or Raise Issue</span>
        </button>
      </div>

      {/* Clean Tab Navigation */}
      <div
        role="tablist"
        aria-label="Account sections"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer sm:text-[13px] ${
                active
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Business Profile Tab */}
      {activeTab === "profile" && canManageAccount && (
        <form onSubmit={handleUpdateBusiness} className="settings-form space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <div className="mb-4 flex flex-col gap-2.5 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-950">Shop Details</h2>
                <p className="text-xs text-slate-500">
                  Shown at the top of your printed and WhatsApp bills.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-[#faf7f0] px-3 py-1.5 text-xs">
                <span className="text-slate-500">Login Email:</span>
                <strong className="text-slate-900">{loginEmailDisplay}</strong>
                <button
                  type="button"
                  onClick={() => setActiveTab("password")}
                  className="font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Change
                </button>
              </div>
            </div>

            {bizFeedback && (
              <div
                className={`mb-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                  bizFeedback.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {bizFeedback.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{bizFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Business Name *
                </label>
                <input
                  type="text"
                  name="businessName"
                  required
                  defaultValue={account.businessName}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Owner Name *
                </label>
                <input
                  type="text"
                  name="ownerName"
                  required
                  defaultValue={account.ownerName}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Shop Phone
                </label>
                <input
                  type="tel"
                  name="phone"
                  defaultValue={account.businessPhone || ""}
                  placeholder="e.g. 9876543210"
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Email Printed on Bills
                  </label>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    Receipt Only
                  </span>
                </div>
                <input
                  type="email"
                  name="email"
                  defaultValue={account.businessEmail || ""}
                  placeholder="shop@example.com"
                  className="w-full px-3 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Only printed on customer bills — does <strong>not</strong> change your sign-in email. Use{" "}
                  <button
                    type="button"
                    onClick={() => setActiveTab("password")}
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Login &amp; Security
                  </button>{" "}
                  to change your sign-in email.
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Shop / Office Address
                </label>
                <input
                  type="text"
                  name="address"
                  defaultValue={account.address || ""}
                  placeholder="Street, area, city, pincode"
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  State *
                </label>
                <AppSelect
                  name="state"
                  defaultValue={account.state || "Karnataka"}
                  ariaLabel="State"
                  options={INDIAN_STATES.map((st) => ({ value: st, label: st }))}
                  className="w-full px-3 py-2 text-sm cursor-pointer"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Business Type
                </label>
                <AppSelect
                  name="businessType"
                  defaultValue={account.businessType}
                  ariaLabel="Business Type"
                  options={[
                    { value: "retail", label: "Retail Shop" },
                    { value: "restaurant", label: "Restaurant / Cafe / Food" },
                    { value: "salon", label: "Salon / Beauty Business" },
                    { value: "service", label: "Services / Repairs" },
                    { value: "other", label: "Other Business" },
                  ]}
                  className="w-full px-3 py-2 text-sm cursor-pointer"
                />
              </div>
            </div>

            {/* Tax & Registration */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-bold text-slate-900">GST &amp; Tax Registration</h3>
              <p className="mb-3 text-xs text-slate-500">
                Leave GSTIN blank if you are not GST registered.
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    GST Type
                  </label>
                  <AppSelect
                    name="gstRegistrationType"
                    defaultValue={account.gstRegistrationType || "REGULAR"}
                    ariaLabel="GST Type"
                    options={[
                      { value: "REGULAR", label: "Regular Taxpayer (Collects GST)" },
                      { value: "COMPOSITION", label: "Composition Scheme (No GST collected)" },
                      { value: "UNREGISTERED", label: "Unregistered (No GST)" },
                    ]}
                    className="w-full px-3 py-2 text-sm cursor-pointer"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    name="gstin"
                    maxLength={15}
                    defaultValue={account.gstin || ""}
                    placeholder="15-character GSTIN (optional)"
                    className="w-full px-3 py-2 font-mono text-sm uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Collapsible Optional Extras (keeps form clean while preserving all fields) */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowExtraDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${showExtraDetails ? "rotate-180" : ""}`}
                />
                <span>
                  {showExtraDetails ? "Hide" : "Show"} optional license, website &amp; Google review links
                </span>
              </button>

              <div className={showExtraDetails ? "mt-4 grid grid-cols-1 gap-4 md:grid-cols-2" : "hidden"}>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    PAN (optional)
                  </label>
                  <input
                    type="text"
                    name="pan"
                    maxLength={10}
                    defaultValue={account.pan || ""}
                    placeholder="10-character PAN"
                    className="w-full px-3 py-2 font-mono text-sm uppercase"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    FSSAI License (optional)
                  </label>
                  <input
                    type="text"
                    name="fssai"
                    maxLength={20}
                    defaultValue={account.fssai || ""}
                    placeholder="Food safety license number"
                    className="w-full px-3 py-2 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Website (optional)
                  </label>
                  <input
                    type="text"
                    name="website"
                    defaultValue={account.website || ""}
                    placeholder="www.yourshop.com"
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Instagram (optional)
                  </label>
                  <input
                    type="text"
                    name="instagram"
                    defaultValue={account.instagram || ""}
                    placeholder="@yourshop or instagram.com/yourshop"
                    className="w-full px-3 py-2 text-sm"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Paste @username or full link — clickable on WhatsApp bills, shown as @handle on print.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Facebook (optional)
                  </label>
                  <input
                    type="text"
                    name="facebook"
                    defaultValue={account.facebook || ""}
                    placeholder="@yourshop or facebook.com/yourshop"
                    className="w-full px-3 py-2 text-sm"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Paste @username or full page URL — clickable on WhatsApp bills, shown cleanly on print.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Google Review Link (optional)
                  </label>
                  <input
                    type="text"
                    name="googleReviewLink"
                    defaultValue={account.googleReviewLink || ""}
                    placeholder="https://g.page/r/... or Google Maps link"
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={isBizPending}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {isBizPending && <AppLoader size="xs" tone="current" decorative />}
                <span>{isBizPending ? "Saving..." : "Save Shop Details"}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 2. Bill & Print Preferences Tab */}
      {activeTab === "billing" && canManageAccount && (
        <form onSubmit={handleUpdatePreferences} className="settings-form">
          <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <div className="mb-4 border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-950">Bill &amp; Print Format</h2>
              <p className="text-xs text-slate-500">
                Choose how your bill numbers look and which print size opens by default.
              </p>
            </div>

            {prefFeedback && (
              <div
                className={`mb-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                  prefFeedback.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {prefFeedback.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{prefFeedback.text}</span>
              </div>
            )}

            <div className="space-y-5">
              {/* Visual Receipt Format Selector */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Default Receipt Format
                </label>
                <input type="hidden" name="receiptPreference" value={receiptPref} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setReceiptPref("thermal")}
                    className={`rounded-xl border-2 p-3.5 text-left transition-colors cursor-pointer ${
                      receiptPref === "thermal"
                        ? "border-blue-600 bg-blue-50/60"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900">Thermal Receipt</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      58mm or 80mm counter receipt slip
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReceiptPref("a4")}
                    className={`rounded-xl border-2 p-3.5 text-left transition-colors cursor-pointer ${
                      receiptPref === "a4"
                        ? "border-blue-600 bg-blue-50/60"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900">Standard A4 Invoice</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Full-page invoice for A4 printers or PDF
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Bill Number Prefix
                  </label>
                  <input
                    type="text"
                    name="invoicePrefix"
                    maxLength={6}
                    value={prefixPreview}
                    onChange={(e) => setPrefixPreview(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 font-mono text-sm uppercase"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Sample: {(prefixPreview || "BY").toUpperCase()}-2026-000001
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Default Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    name="defaultTaxRate"
                    min="0"
                    max="100"
                    step="0.01"
                    defaultValue={account.defaultTaxRate || "0"}
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tax Label
                  </label>
                  <input
                    type="text"
                    name="defaultTaxLabel"
                    defaultValue={account.defaultTaxLabel || "GST"}
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={isPrefPending}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {isPrefPending && <AppLoader size="xs" tone="current" decorative />}
                  <span>{isPrefPending ? "Saving..." : "Save Print Settings"}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* 3. Plan & Billing Tab */}
      {activeTab === "plan" && canManageAccount && subscriptionInitialState && (
        <SubscriptionManagementCard
          ownerEmail={user.email}
          canManageBilling={canManageAccount}
          initialState={subscriptionInitialState}
        />
      )}

      {/* 4. Login & Security Tab */}
      {activeTab === "password" && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Change Login Email */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <div className="mb-4 border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-950">Sign-In Login Email</h2>
              <p className="text-xs text-slate-500">
                Used to sign in to BillYours (separate from the email printed on bills). Current:{" "}
                <strong className="text-slate-800">{loginEmailDisplay}</strong>
              </p>
            </div>

            {isImpersonating && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Login email cannot be changed while signed in via Admin SSO.</span>
              </div>
            )}

            {emailFeedback && (
              <div
                className={`mb-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                  emailFeedback.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {emailFeedback.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{emailFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleChangeLoginEmail} className="settings-form space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  New Login Email *
                </label>
                <input
                  type="email"
                  required
                  value={newLoginEmail}
                  onChange={(e) => setNewLoginEmail(e.target.value)}
                  placeholder="Enter new sign-in email"
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Current Password *
                </label>
                <input
                  type="password"
                  required
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder="Confirm with your current password"
                  autoComplete="current-password"
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              {canManageAccount && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoUpdateShopEmail}
                    onChange={(e) => setAlsoUpdateShopEmail(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Also update Email Printed on Bills to match</span>
                </label>
              )}

              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="submit"
                  disabled={isEmailPending || isImpersonating}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {isEmailPending && <AppLoader size="xs" tone="current" decorative />}
                  <span>{isEmailPending ? "Updating..." : "Update Login Email"}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Change Password */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-950">Change Password</h2>
            <p className="text-xs text-slate-500">
              Enter your existing password first, then enter your new password twice.
            </p>
          </div>

          {isImpersonating && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Password changes are disabled while signed in via Admin SSO.</span>
            </div>
          )}

          {pwdFeedback && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                pwdFeedback.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {pwdFeedback.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{pwdFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="settings-form space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Current Password *
              </label>
              <div className="relative">
                <input
                  type={showCurrentPwd ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your existing password"
                  autoComplete="current-password"
                  className="w-full px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((p) => !p)}
                  aria-label={showCurrentPwd ? "Hide current password" : "Show current password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                New Password *
              </label>
              <div className="relative">
                <input
                  type={showNewPwd ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((p) => !p)}
                  aria-label={showNewPwd ? "Hide new password" : "Show new password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Confirm New Password *
              </label>
              <div className="relative">
                <input
                  type={showConfirmPwd ? "text" : "password"}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPwd((p) => !p)}
                  aria-label={showConfirmPwd ? "Hide confirm password" : "Show confirm password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showConfirmPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <button
                type="submit"
                disabled={isPwdPending || isImpersonating}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {isPwdPending && <AppLoader size="xs" tone="current" decorative />}
                <span>{isPwdPending ? "Updating..." : "Update Password"}</span>
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {/* 5. Help & Support Tab */}
      {activeTab === "support" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Direct Contact Card */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-950">Contact Support Directly</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Need quick help? Call, WhatsApp, or email our team directly and we&apos;ll help you out.
              </p>

              <div className="mt-4 space-y-2.5">
                {SUPPORT_PHONES.map((phone) => (
                  <div
                    key={phone.display}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#faf7f0] px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                        <Phone className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500">Call / WhatsApp</p>
                        <a
                          href={`tel:${phone.tel}`}
                          className="text-sm font-bold text-slate-950 hover:text-blue-700"
                        >
                          {phone.display}
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={`tel:${phone.tel}`}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${phone.wa}?text=${encodeURIComponent(
                          `Hi BillYours team, I need help with my account (${account.businessName}).`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        WhatsApp
                      </a>
                    </div>
                  </div>
                ))}

                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    `Support Request - ${account.businessName}`
                  )}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#faf7f0] px-3.5 py-2.5 transition-colors hover:border-blue-300"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                      <Mail className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">Email Support</p>
                      <p className="text-sm font-bold text-slate-950">{SUPPORT_EMAIL}</p>
                    </div>
                  </div>
                  <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-blue-700">
                    Email
                  </span>
                </a>
              </div>
            </div>
          </div>

          {/* Raise an Issue / Suggestion Ticket */}
          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
                <MessageSquare className="h-5 w-5 text-blue-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-950">
                    Raise an Issue or Suggestion
                  </h2>
                  <p className="text-xs text-slate-500">
                    Send us a problem report or feature idea directly — our admin team sees it immediately.
                  </p>
                </div>
              </div>

              {ticketFeedback && (
                <div
                  className={`mb-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                    ticketFeedback.ok
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {ticketFeedback.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{ticketFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleCreateTicket} className="settings-form space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    What would you like to send?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTicketType("ISSUE")}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        ticketType === "ISSUE"
                          ? "border-red-300 bg-red-50 text-red-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Report an Issue
                    </button>
                    <button
                      type="button"
                      onClick={() => setTicketType("SUGGESTION")}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        ticketType === "SUGGESTION"
                          ? "border-blue-300 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Share a Suggestion
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Subject *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder={
                      ticketType === "ISSUE"
                        ? "e.g. Receipt print alignment issue on 58mm"
                        : "e.g. Add option to export monthly bills"
                    }
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Details *
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={3000}
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    placeholder="Write your issue or suggestion clearly so our team can help..."
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isTicketPending}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                  >
                    {isTicketPending ? (
                      <AppLoader size="xs" tone="current" decorative />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>{isTicketPending ? "Submitting..." : "Submit Ticket"}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Previously Submitted Tickets */}
            {tickets.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 text-sm font-bold text-slate-950">
                  Your Submitted Tickets ({tickets.length})
                </h3>
                <div className="space-y-2.5">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-slate-200 bg-[#faf7f0] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-slate-700">
                            {t.ticketCode}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              t.type === "SUGGESTION"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {t.type === "SUGGESTION" ? "Suggestion" : "Issue"}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              t.status === "RESOLVED"
                                ? "bg-emerald-100 text-emerald-800"
                                : t.status === "IN_PROGRESS"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-800"
                            }`}
                          >
                            {t.status === "IN_PROGRESS" ? "In Progress" : t.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {new Date(t.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-slate-900">{t.subject}</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-600">
                        {t.message}
                      </p>
                      {t.adminNotes && (
                        <div className="mt-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs text-slate-800">
                          <span className="font-bold text-blue-700">Team reply: </span>
                          {t.adminNotes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
