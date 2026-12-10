"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Receipt,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  X,
  Edit2,
  Trash2,
  ExternalLink,
  Star,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  StaffMemberRecord,
  StaffBillRecord,
  createStaffMemberAction,
  updateStaffMemberAction,
  deleteStaffMemberAction,
  getStaffBillsAction,
} from "@/actions/staff-actions";
import { STAFF_BILLS_PAGE_SIZE } from "@/lib/staff-constants";
import { AppLoader } from "@/components/ui/app-loader";
import { AppModal } from "@/components/ui/app-modal";
import { AppConfirmDialog } from "@/components/ui/app-confirm-dialog";
import { AppFeedbackDialog } from "@/components/ui/app-feedback-dialog";

interface StaffManagementProps {
  initialStaff: StaffMemberRecord[];
}

interface ActiveStaffBills {
  staffId: string;
  staffName: string;
  bills: StaffBillRecord[];
  page: number;
  totalPages: number;
  totalCount: number;
}

export function StaffManagement({ initialStaff }: StaffManagementProps) {
  const [staffList, setStaffList] = useState<StaffMemberRecord[]>(initialStaff);
  const [isPending, startTransition] = useTransition();

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMemberRecord | null>(null);

  // Form states
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Associated bills modal
  const [activeStaffBills, setActiveStaffBills] = useState<ActiveStaffBills | null>(null);
  const [loadingBills, setLoadingBills] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [staffToRemove, setStaffToRemove] = useState<StaffMemberRecord | null>(null);
  const billsRequestId = useRef(0);

  // Open Add Modal
  const openAddModal = () => {
    setFormName("");
    setFormEmail("");
    setFormPhone("");
    setFormIsDefault(staffList.length === 0);
    setFormError(null);
    setEditingStaff(null);
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (staff: StaffMemberRecord) => {
    setEditingStaff(staff);
    setFormName(staff.name);
    setFormEmail(staff.email || "");
    setFormPhone(staff.phone || "");
    setFormIsDefault(staff.isDefault);
    setFormError(null);
    setIsAddModalOpen(true);
  };

  // Handle Save (Create or Update)
  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || formName.trim().length < 2) {
      setFormError("Staff name must be at least 2 characters.");
      return;
    }
    setFormError(null);

    startTransition(async () => {
      if (editingStaff) {
        const res = await updateStaffMemberAction(editingStaff.id, {
          name: formName.trim(),
          email: formEmail.trim() || undefined,
          phone: formPhone.trim() || undefined,
          isDefault: formIsDefault,
        });
        if (res.success) {
          setIsAddModalOpen(false);
          window.location.reload();
        } else {
          setFormError(res.error || "Failed to update staff member.");
        }
      } else {
        const res = await createStaffMemberAction({
          name: formName.trim(),
          email: formEmail.trim() || undefined,
          phone: formPhone.trim() || undefined,
          isDefault: formIsDefault,
        });
        if (res.success) {
          setIsAddModalOpen(false);
          window.location.reload();
        } else {
          setFormError(res.error || "Failed to add staff member.");
        }
      }
    });
  };

  // Handle Delete
  const handleDelete = (staff: StaffMemberRecord) => {
    if (staffList.length <= 1) {
      setFeedbackMessage("At least one staff member is required for billing operations.");
      return;
    }
    setStaffToRemove(staff);
  };

  const confirmRemoveStaff = () => {
    if (!staffToRemove) return;
    const target = staffToRemove;

    startTransition(async () => {
      const res = await deleteStaffMemberAction(target.id);
      setStaffToRemove(null);
      if (res.success) {
        setStaffList((prev) => prev.filter((s) => s.id !== target.id));
      } else {
        setFeedbackMessage(res.error || "Failed to remove staff member.");
      }
    });
  };

  // Handle View Associated Bills
  const loadStaffBillsPage = async (
    staffId: string,
    staffName: string,
    page: number,
    openModal = false
  ) => {
    const requestId = ++billsRequestId.current;
    setLoadingBills(true);
    if (openModal) {
      setActiveStaffBills({ staffId, staffName, bills: [], page: 1, totalPages: 0, totalCount: 0 });
    }

    try {
      const res = await getStaffBillsAction(staffId, page);
      if (requestId !== billsRequestId.current) return;
      if (res.success && res.bills) {
        setActiveStaffBills({
          staffId,
          staffName: res.staffName || staffName,
          bills: res.bills,
          page: res.page || 1,
          totalPages: res.totalPages || 0,
          totalCount: res.totalCount || 0,
        });
      } else {
        setFeedbackMessage(res.error || "Could not retrieve staff bills.");
        setActiveStaffBills(null);
      }
    } catch (error) {
      if (requestId !== billsRequestId.current) return;
      setFeedbackMessage(error instanceof Error ? error.message : "Could not retrieve staff bills.");
      setActiveStaffBills(null);
    } finally {
      if (requestId === billsRequestId.current) setLoadingBills(false);
    }
  };

  const handleViewBills = (staff: StaffMemberRecord) => {
    void loadStaffBillsPage(staff.id, staff.name, 1, true);
  };

  const closeStaffBills = () => {
    billsRequestId.current += 1;
    setLoadingBills(false);
    setActiveStaffBills(null);
  };

  const totalStaffCount = staffList.length;
  const activeStaffCount = staffList.filter((s) => s.isActive).length;
  const totalBilledRevenue = staffList
    .reduce((acc, s) => acc + Number(s.totalSales || 0), 0)
    .toFixed(2);
  const totalBillsCreated = staffList.reduce((acc, s) => acc + s.totalBills, 0);

  return (
    <div className="app-container app-scroll space-y-4">
      <AppFeedbackDialog message={feedbackMessage} onClose={() => setFeedbackMessage(null)} />
      <AppConfirmDialog
        open={Boolean(staffToRemove)}
        title="Remove staff member?"
        message={
          staffToRemove
            ? `Are you sure you want to remove "${staffToRemove.name}"? If they have billed past invoices, their records will be safely archived.`
            : ""
        }
        confirmLabel={isPending ? "Removing..." : "Remove"}
        tone="danger"
        isPending={isPending}
        onConfirm={confirmRemoveStaff}
        onCancel={() => setStaffToRemove(null)}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Staff &amp; Team</h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Manage your team and see the bills attributed to each member.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 self-start rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:self-auto"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add staff member
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="text-xs font-medium text-slate-500">Team members</span>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{totalStaffCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="text-xs font-medium text-slate-500">Active members</span>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700">{activeStaffCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="text-xs font-medium text-slate-500">Bills created</span>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{totalBillsCreated}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="text-xs font-medium text-slate-500">Total billed</span>
          <p className="mt-1 truncate text-xl font-bold tabular-nums text-slate-900">₹{totalBilledRevenue}</p>
        </div>
      </div>

      <section aria-labelledby="staff-members-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="staff-members-heading" className="text-base font-semibold text-slate-900">Staff members</h2>
          <span className="text-xs text-slate-500">{totalStaffCount} total</span>
        </div>
        {staffList.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {staffList.map((staff) => {
              const initials = staff.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")
                .toUpperCase();

              return (
                <article
                  key={staff.id}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.035)] transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)]"
                >
                  <div className="h-1 bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-400" />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shadow-sm shadow-blue-900/15">
                        {initials || "ST"}
                      </div>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <h3 className="truncate text-sm font-bold text-slate-900">{staff.name}</h3>
                          {staff.isDefault && (
                            <span
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700"
                              title="Default staff member"
                            >
                              <Star className="h-3 w-3 fill-current" />
                              Default
                            </span>
                          )}
                        </div>
                        <span className={`mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium ${
                          staff.isActive ? "text-emerald-700" : "text-slate-500"
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${
                            staff.isActive ? "bg-emerald-500" : "bg-slate-400"
                          }`} />
                          {staff.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(staff)}
                          aria-label={`Edit ${staff.name}`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(staff)}
                          aria-label={`Remove ${staff.name}`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 min-h-10 space-y-1.5 text-xs text-slate-600">
                      {staff.phone ? (
                        <div className="flex min-w-0 items-center gap-2">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <a href={`tel:${staff.phone}`} className="truncate hover:text-blue-700">
                            {staff.phone}
                          </a>
                        </div>
                      ) : null}
                      {staff.email ? (
                        <div className="flex min-w-0 items-center gap-2">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <a href={`mailto:${staff.email}`} className="truncate hover:text-blue-700">
                            {staff.email}
                          </a>
                        </div>
                      ) : null}
                      {!staff.phone && !staff.email && (
                        <p className="pt-1 text-xs text-slate-400">No contact details added</p>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-100 bg-slate-50/80">
                      <div className="px-3 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Bills</p>
                        <p className="mt-1 text-base font-bold tabular-nums text-slate-900">{staff.totalBills}</p>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Billed</p>
                        <p className="mt-1 truncate text-base font-bold tabular-nums text-slate-900">₹{staff.totalSales}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleViewBills(staff)}
                      className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      View bills
                      <ExternalLink className="ml-auto h-3 w-3 text-slate-400" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="mt-3 font-semibold text-slate-900">No staff members yet</h3>
            <p className="mt-1 text-sm text-slate-500">Add your first team member to start tracking bill attribution.</p>
            <button
              onClick={openAddModal}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <UserPlus className="h-4 w-4" />
              Add staff member
            </button>
          </div>
        )}
      </section>

      {/* Add / Edit Staff Modal */}
      {isAddModalOpen && (
        <AppModal
          title={editingStaff ? "Edit Staff Details" : "Add New Staff Member"}
          subtitle="Manage billing attribution and team access"
          onClose={() => setIsAddModalOpen(false)}
        >
          {formError && (
              <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs font-medium flex items-center gap-2 border border-red-100">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveStaff} className="app-modal space-y-5 text-sm">
              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Staff / Biller Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Enter staff member name"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">Phone Number</label>
                <input
                  type="tel"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="Enter mobile number"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">Email Address</label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="Enter email address"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                  <input
                    type="checkbox"
                    checked={formIsDefault}
                    onChange={(e) => setFormIsDefault(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                  />
                  <div>
                    <span className="font-bold text-slate-800 text-xs block">
                      Set as Default Biller
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Pre-selects this staff member automatically on the POS billing screen.
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-md shadow-blue-500/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isPending && <AppLoader size="xs" tone="current" decorative />}
                  {isPending ? "Saving..." : editingStaff ? "Update Staff" : "Add Staff"}
                </button>
              </div>
            </form>
        </AppModal>
      )}

      {/* Staff Associated Bills Drawer / Modal */}
      {activeStaffBills && (
        <div className="mobile-kb-modal-backdrop fixed inset-0 z-[90] flex h-[100dvh] w-screen items-end justify-center bg-slate-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="staff-bills-title"
            className="mobile-kb-modal-card flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-5xl sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Receipt className="h-5 w-5 shrink-0 text-blue-600" />
                  <h3 id="staff-bills-title" className="truncate text-base font-bold text-slate-900">
                    Bills Attributed to {activeStaffBills.staffName}
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Most recent bills first · {activeStaffBills.totalCount} total
                </p>
              </div>
              <button
                type="button"
                onClick={closeStaffBills}
                aria-label="Close staff bills"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
              {loadingBills ? (
                <div className="flex min-h-56 items-center justify-center rounded-xl border border-slate-100 bg-slate-50/60">
                  <AppLoader size="lg" label="Loading bills..." />
                </div>
              ) : activeStaffBills.totalCount === 0 ? (
                <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 text-center">
                  <Receipt className="h-8 w-8 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-700">
                    No bills have been created by {activeStaffBills.staffName} yet.
                  </p>
                  <p className="max-w-md text-xs text-slate-500">
                    Select {activeStaffBills.staffName} on the billing screen when completing a transaction.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Card List (<md) */}
                  <div className="space-y-2.5 md:hidden">
                    {activeStaffBills.bills.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono font-bold text-slate-900">{b.billNumber}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{b.completedAt}</p>
                          </div>
                          <span className="shrink-0 text-sm font-extrabold text-slate-900">
                            ₹{b.grandTotal}
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">{b.customerName}</p>
                            {b.customerPhone && (
                              <p className="font-mono text-[11px] text-slate-500">{b.customerPhone}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {b.paymentMethod}
                            </span>
                            <Link
                              href={`/app/bills/${b.id}`}
                              target="_blank"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition-colors hover:bg-blue-100"
                              title="Open Bill"
                              aria-label={`Open bill ${b.billNumber}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tablet & Desktop Table (md+) */}
                  <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
                    <table className="table-edge-inset w-full min-w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-3 lg:px-4">Bill number</th>
                          <th className="px-3 py-3 lg:px-4">Date</th>
                          <th className="px-3 py-3 lg:px-4">Customer</th>
                          <th className="px-3 py-3 lg:px-4">Payment</th>
                          <th className="px-3 py-3 text-right lg:px-4">Amount</th>
                          <th className="px-3 py-3 text-center lg:px-4">View</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeStaffBills.bills.map((b) => (
                          <tr key={b.id} className="transition-colors hover:bg-slate-50/80">
                            <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-slate-900 lg:px-4">
                              {b.billNumber}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-slate-600 lg:px-4">
                              {b.completedAt}
                            </td>
                            <td className="px-3 py-3 font-medium text-slate-800 lg:px-4">
                              <span>{b.customerName}</span>
                              {b.customerPhone && <span className="mt-0.5 block text-[11px] text-slate-500">{b.customerPhone}</span>}
                            </td>
                            <td className="px-3 py-3 lg:px-4">
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                                {b.paymentMethod}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-right font-extrabold text-slate-900 lg:px-4">
                              ₹{b.grandTotal}
                            </td>
                            <td className="px-3 py-3 text-center lg:px-4">
                              <Link
                                href={`/app/bills/${b.id}`}
                                target="_blank"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-800"
                                title="Open Bill"
                                aria-label={`Open bill ${b.billNumber}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-slate-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span className="font-medium text-slate-500">
                {activeStaffBills.totalCount === 0 ? (
                  "0 bills"
                ) : (
                  <>
                    Showing{" "}
                    <strong className="text-slate-700">
                      {(activeStaffBills.page - 1) * STAFF_BILLS_PAGE_SIZE + 1}–
                      {Math.min(activeStaffBills.page * STAFF_BILLS_PAGE_SIZE, activeStaffBills.totalCount)}
                    </strong>{" "}
                    of <strong className="text-slate-700">{activeStaffBills.totalCount}</strong> bills
                  </>
                )}
              </span>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                {activeStaffBills.totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadStaffBillsPage(activeStaffBills.staffId, activeStaffBills.staffName, activeStaffBills.page - 1)}
                      disabled={loadingBills || activeStaffBills.page <= 1}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                    <span className="whitespace-nowrap text-slate-500">
                      Page <strong className="text-slate-700">{activeStaffBills.page}</strong> of{" "}
                      <strong className="text-slate-700">{activeStaffBills.totalPages}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadStaffBillsPage(activeStaffBills.staffId, activeStaffBills.staffName, activeStaffBills.page + 1)}
                      disabled={loadingBills || activeStaffBills.page >= activeStaffBills.totalPages}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={closeStaffBills}
                  className="h-8 rounded-lg bg-slate-100 px-3 font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
