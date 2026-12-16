import type { Metadata } from "next";
import { requireBusinessAccount, checkSubscriptionStatus } from "@/lib/auth";
import { sql } from "@/db";
import { AppNavbar } from "@/components/nav/app-navbar";
import { AdminBanner } from "@/components/admin/admin-banner";
import { TrialBanner } from "@/components/nav/trial-banner";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";
import { AppTypography } from "@/components/app-typography";
import { NavigationOverlay } from "@/components/nav/navigation-overlay";
import { AppWalkthrough } from "@/components/onboarding/app-walkthrough";
import { Suspense } from "react";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireBusinessAccount();
  const subStatus = checkSubscriptionStatus(session.account);

  // When free trial or paid subscription has expired, block access and show contact numbers
  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <AppTypography>
        <SubscriptionExpiredScreen
          businessName={session.account.businessName}
          ownerName={session.user.name}
          accountId={session.account.id}
          canManageBilling={session.membershipRole === "OWNER" || session.user.role === "ADMIN"}
          razorpaySubscriptionStatus={session.account.razorpaySubscriptionStatus}
          statusMessage={subStatus.message}
        />
      </AppTypography>
    );
  }

  const expiryDateObj =
    subStatus.status === "ACTIVE" && session.account.subscriptionEndsAt
      ? session.account.subscriptionEndsAt
      : session.account.trialEndsAt;
  const expiryDateLabel = expiryDateObj.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const planLabel =
    session.account.subscriptionPlan === "YEARLY"
      ? "Yearly"
      : session.account.subscriptionPlan === "MONTHLY"
      ? "Monthly"
      : null;

  const usageRows = await sql`
    SELECT
      EXISTS(
        SELECT 1 FROM items
        WHERE account_id = ${session.account.id} AND archived_at IS NULL
      ) AS has_items,
      EXISTS(
        SELECT 1 FROM bills
        WHERE account_id = ${session.account.id}
      ) AS has_bills;
  `;
  const hasAddedItems = Boolean(usageRows[0]?.has_items);
  const hasCreatedBills = Boolean(usageRows[0]?.has_bills);

  return (
    <AppTypography>
      <div className="app-shell h-[100dvh] flex flex-col overflow-hidden">
        {session.isImpersonating && session.adminUser && (
          <AdminBanner
            businessName={session.account.businessName}
            adminEmail={session.adminUser.email}
          />
        )}

        <TrialBanner
          status={subStatus.status}
          daysRemaining={subStatus.daysRemaining}
          isExpired={subStatus.isExpired}
          expiryDateLabel={expiryDateLabel}
          planLabel={planLabel}
          isImpersonating={session.isImpersonating}
        />

        <AppNavbar
          businessName={session.account.businessName}
          ownerName={session.user.name}
        />

        <AppWalkthrough
          accountId={session.account.id}
          sessionId={session.session.id}
          businessName={session.account.businessName}
          ownerName={session.user.name}
          subscriptionStatus={subStatus.status}
          planLabel={planLabel}
          daysRemaining={subStatus.daysRemaining}
          hasAddedItems={hasAddedItems}
          hasCreatedBills={hasCreatedBills}
          membershipRole={session.membershipRole}
          isImpersonating={session.isImpersonating}
        />

        {/* Main content area — full width on tablet/laptop/desktop, pb-14 on mobile above fixed nav */}
        <main className="app-content relative flex-1 pb-14 md:pb-0 min-h-0 flex flex-col overflow-hidden">
          {children}
          {/* The only page-transition indicator: blurs this area until the next page renders. */}
          <Suspense fallback={null}>
            <NavigationOverlay />
          </Suspense>
        </main>
      </div>
    </AppTypography>
  );
}
