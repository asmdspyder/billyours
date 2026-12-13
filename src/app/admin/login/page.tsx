import type { Metadata } from "next";
import { getCurrentSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/auth/admin-login-form";

export const metadata: Metadata = {
  title: "Administrator Sign In — BillYours",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage() {
  const session = await getCurrentSession();
  if (session && session.user.role === "ADMIN") {
    redirect("/admin");
  }

  return (
    <div className="admin-shell min-h-screen bg-[#faf7f0] flex items-center justify-center p-4">
      <AdminLoginForm />
    </div>
  );
}
