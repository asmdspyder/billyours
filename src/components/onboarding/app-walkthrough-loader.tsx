import { sql } from "@/db";
import { AppWalkthrough } from "./app-walkthrough";

interface AppWalkthroughLoaderProps {
  accountId: string;
  sessionId: string;
  businessName: string;
  ownerName: string;
  subscriptionStatus: "TRIAL" | "ACTIVE" | "EXPIRED";
  planLabel: string | null;
  daysRemaining: number;
  membershipRole: "OWNER" | "STAFF" | null;
  isImpersonating: boolean;
}

/**
 * Loads lightweight onboarding flags in an isolated Suspense boundary so
 * AppLayout never blocks page rendering on an extra sequential DB round-trip.
 */
export async function AppWalkthroughLoader({
  accountId,
  sessionId,
  businessName,
  ownerName,
  subscriptionStatus,
  planLabel,
  daysRemaining,
  membershipRole,
  isImpersonating,
}: AppWalkthroughLoaderProps) {
  const usageRows = await sql`
    SELECT
      EXISTS(
        SELECT 1 FROM items
        WHERE account_id = ${accountId} AND archived_at IS NULL
      ) AS has_items,
      EXISTS(
        SELECT 1 FROM bills
        WHERE account_id = ${accountId}
      ) AS has_bills;
  `;

  return (
    <AppWalkthrough
      accountId={accountId}
      sessionId={sessionId}
      businessName={businessName}
      ownerName={ownerName}
      subscriptionStatus={subscriptionStatus}
      planLabel={planLabel}
      daysRemaining={daysRemaining}
      hasAddedItems={Boolean(usageRows[0]?.has_items)}
      hasCreatedBills={Boolean(usageRows[0]?.has_bills)}
      membershipRole={membershipRole}
      isImpersonating={isImpersonating}
    />
  );
}
