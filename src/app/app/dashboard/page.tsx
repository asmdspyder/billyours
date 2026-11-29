import { requireBusinessAccount, checkSubscriptionStatus } from "@/lib/auth";
import { ModernDashboardClient } from "@/components/dashboard/modern-dashboard-client";
import { SubscriptionExpiredScreen } from "@/components/subscription/subscription-expired-screen";

export const metadata = {
  title: "Sales Dashboard — BillYours",
};

export default async function DashboardPage() {
  const session = await requireBusinessAccount();
  const subStatus = checkSubscriptionStatus(session.account);

  if (subStatus.isExpired && !session.isImpersonating) {
    return (
      <SubscriptionExpiredScreen
        businessName={session.account.businessName}
        ownerName={session.user.name}
        accountId={session.account.id}
      />
    );
  }

  return (
    <ModernDashboardClient
      businessName={session.account.businessName}
      ownerName={session.account.ownerName}
    />
  );
}
