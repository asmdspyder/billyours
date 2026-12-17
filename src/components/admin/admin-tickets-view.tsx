"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  startImpersonationAction,
  updateSupportTicketAction,
} from "@/actions/admin-actions";
import { AppLoader } from "@/components/ui/app-loader";

export interface AdminTicketRecord {
  id: string;
  ticketCode: string;
  accountId: string;
  businessName: string;
  businessPhone: string | null;
  userName: string | null;
  userEmail: string | null;
  type: "ISSUE" | "SUGGESTION";
  subject: string;
  message: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  adminNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

interface AdminTicketsViewProps {
  initialTickets: AdminTicketRecord[];
}

function TicketCard({
  ticket,
  onUpdated,
}: {
  ticket: AdminTicketRecord;
  onUpdated: (updated: AdminTicketRecord) => void;
}) {
  const [status, setStatus] = useState<"OPEN" | "IN_PROGRESS" | "RESOLVED">(ticket.status);
  const [notes, setNotes] = useState(ticket.adminNotes || "");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const res = await updateSupportTicketAction(ticket.id, status, notes);
      if (res.success) {
        onUpdated({
          ...ticket,
          status,
          adminNotes: notes.trim() || null,
          resolvedAt: status === "RESOLVED" ? new Date().toISOString() : null,
        });
        setFeedback({ ok: true, text: "Ticket updated." });
        setTimeout(() => setFeedback(null), 2500);
      } else {
        setFeedback({ ok: false, text: res.error || "Failed to update ticket." });
      }
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
              {ticket.ticketCode}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                ticket.type === "SUGGESTION"
                  ? "bg-blue-50 text-blue-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {ticket.type === "SUGGESTION" ? "Suggestion" : "Issue"}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                ticket.status === "RESOLVED"
                  ? "bg-emerald-50 text-emerald-700"
                  : ticket.status === "IN_PROGRESS"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-slate-200 text-slate-800"
              }`}
            >
              {ticket.status === "IN_PROGRESS" ? "In Progress" : ticket.status}
            </span>
            <span className="text-xs text-slate-500">
              {new Date(ticket.createdAt).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          </div>

          <h3 className="text-base font-bold text-slate-950">{ticket.subject}</h3>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <Link
              href={`/admin/accounts/${ticket.accountId}`}
              className="font-bold text-blue-600 hover:underline"
            >
              {ticket.businessName}
            </Link>
            {ticket.userName && <span>By: {ticket.userName}</span>}
            {ticket.userEmail && <span className="font-mono">{ticket.userEmail}</span>}
            {ticket.businessPhone && <span>Phone: {ticket.businessPhone}</span>}
          </div>
        </div>

        <form action={startImpersonationAction.bind(null, ticket.accountId)} className="shrink-0">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-600 cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Login (SSO)</span>
          </button>
        </form>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200/80 bg-[#faf7f0] p-3.5">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
          {ticket.message}
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-3.5 space-y-2.5 border-t border-slate-100 pt-3.5">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
              Status
            </label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "OPEN" | "IN_PROGRESS" | "RESOLVED")
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
              Team Reply / Note (visible to user)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write a reply or resolution note for the business..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {feedback && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  feedback.ok ? "text-emerald-700" : "text-red-600"
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" />
                )}
                {feedback.text}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            {isPending && <AppLoader size="xs" tone="current" decorative />}
            <span>{isPending ? "Saving..." : "Save Update"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function AdminTicketsView({ initialTickets }: AdminTicketsViewProps) {
  const [tickets, setTickets] = useState<AdminTicketRecord[]>(initialTickets);
  const [typeFilter, setTypeFilter] = useState<"ALL" | "ISSUE" | "SUGGESTION">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OPEN" | "IN_PROGRESS" | "RESOLVED">("ALL");
  const [search, setSearch] = useState("");

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === "OPEN") open++;
      else if (t.status === "IN_PROGRESS") inProgress++;
      else resolved++;
    }
    return { open, inProgress, resolved, total: tickets.length };
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (typeFilter !== "ALL" && t.type !== typeFilter) return false;
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketCode.toLowerCase().includes(q) ||
        t.businessName.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.message.toLowerCase().includes(q) ||
        (t.userEmail && t.userEmail.toLowerCase().includes(q)) ||
        (t.userName && t.userName.toLowerCase().includes(q))
      );
    });
  }, [tickets, typeFilter, statusFilter, search]);

  const handleUpdated = (updated: AdminTicketRecord) => {
    setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-black tracking-tight text-slate-900 md:text-2xl">
          Issues &amp; Suggestions
        </h1>
        <p className="text-xs text-slate-500 md:text-sm">
          View and reply to support tickets and suggestions raised by businesses.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase text-slate-500">Total Tickets</span>
          <p className="mt-1 text-2xl font-black text-slate-900">{counts.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase text-rose-700">Open</span>
          <p className="mt-1 text-2xl font-black text-rose-600">{counts.open}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase text-amber-700">In Progress</span>
          <p className="mt-1 text-2xl font-black text-amber-600">{counts.inProgress}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase text-emerald-700">Resolved</span>
          <p className="mt-1 text-2xl font-black text-emerald-600">{counts.resolved}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ticket code, business, email, or message..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            aria-label="Filter by ticket type"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Types</option>
            <option value="ISSUE">Issues Only</option>
            <option value="SUGGESTION">Suggestions Only</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      {/* Tickets List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <MessageSquare className="mx-auto mb-2.5 h-9 w-9 text-slate-300" />
          <p className="text-sm font-bold text-slate-800">No tickets found</p>
          <p className="mt-1 text-xs text-slate-500">
            Issues and suggestions submitted by businesses from their Account page will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} onUpdated={handleUpdated} />
          ))}
        </div>
      )}
    </div>
  );
}
