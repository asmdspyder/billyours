import { NextRequest, NextResponse } from "next/server";
import { checkSubscriptionStatus, requireApiBusinessAccount } from "@/lib/auth";
import {
  syncBillingSpaceDraftForAccount,
  type SyncBillingSpaceDraftInput,
} from "@/lib/billing-space-sync";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiBusinessAccount();
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const subStatus = checkSubscriptionStatus(session.account);
    if (subStatus.isExpired && !session.isImpersonating) {
      return NextResponse.json(
        { error: subStatus.message || "Subscription expired.", code: "SUBSCRIPTION_EXPIRED" },
        { status: 403 }
      );
    }

    const body = (await request.json()) as SyncBillingSpaceDraftInput;
    const result = await syncBillingSpaceDraftForAccount(session.account.id, body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to save space draft." },
        { status: result.error === "Billing space not found." ? 404 : 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[SYNC_BILLING_SPACE_API_ERROR]", err?.message || err);
    return NextResponse.json(
      { error: "Failed to save space draft." },
      { status: 500 }
    );
  }
}
