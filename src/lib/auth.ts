import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentSession, SESSION_COOKIE_NAME, SessionData } from "./session";
import { sql } from "@/db";
import crypto from "crypto";

export class AuthorizationError extends Error {
  constructor(message: string, public code: string = "FORBIDDEN") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/**
 * Re-throws internal Next.js control-flow errors (redirect / notFound) so Server Action
 * try/catch blocks never swallow authentication or navigation redirects.
 */
export function rethrowIfNextControlFlow(err: unknown): void {
  if (!err || typeof err !== "object") return;
  const candidate = err as { digest?: unknown; message?: unknown };
  if (
    typeof candidate.digest === "string" &&
    (candidate.digest.startsWith("NEXT_REDIRECT") || candidate.digest.startsWith("NEXT_NOT_FOUND"))
  ) {
    throw err;
  }
  if (candidate.message === "NEXT_REDIRECT" || candidate.message === "NEXT_NOT_FOUND") {
    throw err;
  }
}

/**
 * Ensures user is logged in. Redirects to /login if not, preserving a signed-out
 * indicator when the browser still held a stale or revoked session cookie.
 */
export async function requireAuthenticatedUser(): Promise<SessionData> {
  const session = await getCurrentSession();
  if (!session) {
    let hadSessionCookie = false;
    try {
      const cookieStore = await cookies();
      hadSessionCookie = Boolean(cookieStore.get(SESSION_COOKIE_NAME)?.value);
    } catch {
      hadSessionCookie = false;
    }
    redirect(hadSessionCookie ? "/login?reason=signed_out" : "/login");
  }
  return session;
}

/**
 * Ensures user has an active business account context.
 */
export async function requireBusinessAccount(): Promise<
  SessionData & { account: NonNullable<SessionData["account"]> }
> {
  const session = await requireAuthenticatedUser();
  if (!session.account) {
    redirect("/signup");
  }

  if (session.account.status === "ARCHIVED") {
    throw new AuthorizationError(
      "This business account has been archived and is no longer accessible.",
      "ACCOUNT_ARCHIVED"
    );
  }

  return session as SessionData & { account: NonNullable<SessionData["account"]> };
}

/**
 * Ensures user is an owner of the business account.
 */
export async function requireAccountOwner(): Promise<
  SessionData & { account: NonNullable<SessionData["account"]> }
> {
  const session = await requireBusinessAccount();
  if (session.membershipRole !== "OWNER" && session.user.role !== "ADMIN") {
    throw new AuthorizationError("Only the business owner can perform this action.", "OWNER_REQUIRED");
  }
  return session;
}

/**
 * Centralized subscription check.
 * Checks if account has an active trial or paid subscription.
 * When expired or suspended, blocks app access and presents admin contact details for instant renewal.
 */
export function checkSubscriptionStatus(account: NonNullable<SessionData["account"]>): {
  isActive: boolean;
  isExpired: boolean;
  status: "TRIAL" | "ACTIVE" | "EXPIRED";
  daysRemaining: number;
  message?: string;
} {
  const now = new Date();

  // If business account has been suspended or paused by platform admin
  if (account.status === "SUSPENDED") {
    return {
      isActive: false,
      isExpired: true,
      status: "EXPIRED",
      daysRemaining: 0,
      message: "Your business account access has been paused. Please contact our support team to reactivate.",
    };
  }

  // If paid subscription
  if (account.subscriptionStatus === "ACTIVE") {
    const gatewayStatus = account.razorpaySubscriptionStatus?.toLowerCase() || null;
    if (gatewayStatus === "halted") {
      return {
        isActive: false,
        isExpired: true,
        status: "EXPIRED",
        daysRemaining: 0,
        message: "Your subscription payment failed and the subscription is halted. Please renew to restore billing.",
      };
    }

    if (gatewayStatus === "paused") {
      return {
        isActive: false,
        isExpired: true,
        status: "EXPIRED",
        daysRemaining: 0,
        message: "Your subscription is currently paused. Resume or renew your plan to continue billing.",
      };
    }

    if (account.subscriptionEndsAt && account.subscriptionEndsAt < now) {
      return {
        isActive: false,
        isExpired: true,
        status: "EXPIRED",
        daysRemaining: 0,
        message: "Your subscription has expired. Existing bills are preserved in read-only mode.",
      };
    }
    const daysRemaining = account.subscriptionEndsAt
      ? Math.max(
          0,
          Math.ceil((account.subscriptionEndsAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        )
      : 365;
    return {
      isActive: true,
      isExpired: false,
      status: "ACTIVE",
      daysRemaining,
    };
  }

  // If in trial
  if (account.subscriptionStatus === "TRIAL") {
    if (account.trialEndsAt < now) {
      return {
        isActive: false,
        isExpired: true,
        status: "EXPIRED",
        daysRemaining: 0,
        message: "Your 7-day free trial has expired. Historical bills and records are available in read-only mode.",
      };
    }
    const daysRemaining = Math.max(
      0,
      Math.ceil((account.trialEndsAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    );
    return {
      isActive: true,
      isExpired: false,
      status: "TRIAL",
      daysRemaining,
    };
  }

  return {
    isActive: false,
    isExpired: true,
    status: "EXPIRED",
    daysRemaining: 0,
    message: "Subscription is not active.",
  };
}

/**
 * Requires that the current business account has an active trial or subscription for writes.
 */
export async function requireActiveSubscription(): Promise<
  SessionData & { account: NonNullable<SessionData["account"]> }
> {
  const session = await requireBusinessAccount();
  const sub = checkSubscriptionStatus(session.account);

  if (!sub.isActive) {
    throw new AuthorizationError(
      sub.message || "Your trial or subscription has expired. New bills cannot be created until access is restored.",
      "SUBSCRIPTION_EXPIRED"
    );
  }

  return session;
}

/**
 * API-route safe authentication check that returns JSON 401/403 instead of HTML redirects.
 */
export async function requireApiBusinessAccount(): Promise<
  | {
      session: SessionData & { account: NonNullable<SessionData["account"]> };
      errorResponse?: undefined;
    }
  | {
      session?: undefined;
      errorResponse: NextResponse;
    }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }

  if (!session.account) {
    return {
      errorResponse: NextResponse.json(
        { error: "Business account not found.", code: "ACCOUNT_REQUIRED" },
        { status: 403 }
      ),
    };
  }

  if (session.account.status === "ARCHIVED") {
    return {
      errorResponse: NextResponse.json(
        {
          error: "This business account has been archived and is no longer accessible.",
          code: "ACCOUNT_ARCHIVED",
        },
        { status: 403 }
      ),
    };
  }

  return {
    session: session as SessionData & { account: NonNullable<SessionData["account"]> },
  };
}

/**
 * API-route safe owner check for subscription management & payment actions.
 */
export async function requireApiAccountOwner(): Promise<
  | {
      session: SessionData & { account: NonNullable<SessionData["account"]> };
      errorResponse?: undefined;
    }
  | {
      session?: undefined;
      errorResponse: NextResponse;
    }
> {
  const auth = await requireApiBusinessAccount();
  if (auth.errorResponse) return auth;

  if (
    auth.session.membershipRole !== "OWNER" &&
    auth.session.user.role !== "ADMIN"
  ) {
    return {
      errorResponse: NextResponse.json(
        {
          error: "Only the business owner can manage billing and subscriptions.",
          code: "OWNER_REQUIRED",
        },
        { status: 403 }
      ),
    };
  }

  return auth;
}

/**
 * Requires platform administrator role.
 */
export async function requirePlatformAdmin(): Promise<SessionData> {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "ADMIN") {
    redirect("/admin/login");
  }
  return session;
}

/**
 * Enforces that a given accountId belongs to the authenticated user's session or the user is an admin.
 */
export async function requireTenantAccess(accountId: string): Promise<SessionData> {
  const session = await requireAuthenticatedUser();
  if (session.user.role === "ADMIN") {
    return session;
  }
  if (!session.account || session.account.id !== accountId) {
    throw new AuthorizationError("Access denied to requested tenant data.", "CROSS_TENANT_FORBIDDEN");
  }
  return session;
}

/**
 * Audits admin actions to ensure full compliance and traceability.
 */
export async function recordAdminAuditLog(
  adminUserId: string,
  targetAccountId: string | null,
  action: string,
  details?: Record<string, any> | string,
  impersonationSessionId?: string | null
): Promise<void> {
  const logId = "aud_" + crypto.randomBytes(8).toString("hex");
  const detailsStr = typeof details === "object" ? JSON.stringify(details) : details || null;

  await sql`
    INSERT INTO admin_audit_logs (id, admin_user_id, target_account_id, action, details, impersonation_session_id, created_at)
    VALUES (${logId}, ${adminUserId}, ${targetAccountId}, ${action}, ${detailsStr}, ${impersonationSessionId || null}, NOW())
  `;
}
