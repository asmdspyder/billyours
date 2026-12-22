import { cache, Suspense } from "react";
import { requirePlatformAdmin } from "@/lib/auth";
import { sql } from "@/db";
import Link from "next/link";
import { LogOut, Store, ShieldCheck, Users, PlusCircle } from "lucide-react";
import { logoutAction } from "@/actions/auth-actions";

export const metadata = {
  title: "Platform Administration — BillYours",
};

const getOpenTicketCount = cache(async (): Promise<number> => {
  const rows = await sql`
    SELECT COUNT(*)::int AS count FROM support_tickets WHERE status <> 'RESOLVED';
  `;
  return Number(rows[0]?.count) || 0;
});

async function OpenTicketsBadge() {
  const openTicketCount = await getOpenTicketCount();
  if (openTicketCount <= 0) return null;
  return (
    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
      {openTicketCount}
    </span>
  );
}

export default async function AuthenticatedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePlatformAdmin();

  return (
    <div className="admin-shell min-h-screen bg-[#faf7f0] flex flex-col text-slate-900">
      {/* Admin Top Navigation */}
      <header className="bg-white/95 text-slate-900 border-b border-slate-200 px-4 md:px-6 py-3 flex items-center justify-between shadow-sm sticky top-0 z-40 backdrop-blur-md">
        <div className="flex items-center gap-6">
          <Link href="/admin" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[10px] bg-blue-600 flex items-center justify-center font-bold text-white shadow-xs">
                BY
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-tight">BillYours</span>
              <span className="ml-2 text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                Admin Panel
              </span>
            </div>
          </Link>

          <nav className="hidden sm:flex items-center gap-1 text-xs font-semibold text-slate-600">
            <Link
              href="/admin"
              className="px-3 py-1.5 rounded-lg hover:text-blue-700 hover:bg-blue-50 transition-colors"
            >
              Overview
            </Link>
            <Link
              href="/admin/accounts"
              className="px-3 py-1.5 rounded-lg hover:text-blue-700 hover:bg-blue-50 transition-colors"
            >
              Business Accounts (SSO)
            </Link>
            <Link
              href="/admin/tickets"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:text-blue-700 hover:bg-blue-50 transition-colors"
            >
              <span>Issues &amp; Suggestions</span>
              <Suspense fallback={null}>
                <OpenTicketsBadge />
              </Suspense>
            </Link>
            <Link
              href="/admin/accounts/new"
              className="px-3 py-1.5 rounded-lg hover:text-blue-700 hover:bg-blue-50 transition-colors"
            >
              + Create Business
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:block text-right">
            <p className="text-xs font-semibold text-slate-900">{session.user.name}</p>
            <p className="text-[10px] text-slate-500 font-mono">{session.user.email}</p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </form>
        </div>
      </header>

      {/* Mobile Sub-Navigation (<sm) */}
      <nav className="sm:hidden bg-white text-slate-700 border-b border-slate-200 px-3 py-2 flex items-center justify-around text-xs font-semibold">
        <Link href="/admin" className="px-2.5 py-1 rounded-md hover:bg-slate-100 text-slate-700 transition-colors">
          Overview
        </Link>
        <Link href="/admin/accounts" className="px-2.5 py-1 rounded-md hover:bg-slate-100 text-slate-700 transition-colors">
          Accounts
        </Link>
        <Link href="/admin/tickets" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md hover:bg-slate-100 text-slate-700 transition-colors">
          <span>Tickets</span>
          <Suspense fallback={null}>
            <OpenTicketsBadge />
          </Suspense>
        </Link>
        <Link href="/admin/accounts/new" className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors">
          + New
        </Link>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 p-4 md:p-6 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
