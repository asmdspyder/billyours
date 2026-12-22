"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { sql } from "@/db";
import { rethrowIfNextControlFlow, requirePlatformAdmin, recordAdminAuditLog } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { cancelRazorpaySubscription, fetchRazorpaySubscription } from "@/lib/razorpay";
import { isValidBillingFrequency } from "@/lib/razorpay-core";
import { resolveBillingFrequencyForPlanId, syncSubscriptionFromRazorpay } from "@/lib/subscription-service";
import { sendEmailSafe } from "@/lib/mail";
import { buildSupportTicketReplyEmail, buildWelcomeEmail } from "@/lib/email-templates";

export async function adminCreateAccountAction(
  formData: FormData
): Promise<{ success: boolean; error?: string; accountId?: string }> {
  try {
    const adminSession = await requirePlatformAdmin();

    const businessName = (formData.get("businessName") as string)?.trim();
    const ownerName = (formData.get("ownerName") as string)?.trim();
    const email = (formData.get("email") as string)?.trim().toLowerCase();
    const password = (formData.get("password") as string) || "Welcome2026!";
    const businessType = (formData.get("businessType") as string)?.trim() || "retail";
    const phone = (formData.get("phone") as string)?.trim() || null;
    const trialDays = Number(formData.get("trialDays")) || 7;

    if (!businessName || !ownerName || !email) {
      return { success: false, error: "Business name, owner name, and email are required." };
    }

    // Check if user already exists
    let userId: string;
    const existingUsers = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1;`;
    if (existingUsers.length > 0) {
      userId = existingUsers[0].id;
    } else {
      userId = "usr_" + crypto.randomBytes(8).toString("hex");
      const passwordHash = await bcrypt.hash(password, 10);
      await sql`
        INSERT INTO users (id, name, email, password_hash, role, created_at, updated_at)
        VALUES (${userId}, ${ownerName}, ${email}, ${passwordHash}, 'USER', NOW(), NOW());
      `;
    }

    const accountId = "acc_" + crypto.randomBytes(8).toString("hex");
    const membershipId = "mem_" + crypto.randomBytes(8).toString("hex");
    const trialEnds = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);

    await sql`
      INSERT INTO business_accounts (
        id, business_name, owner_name, business_type, business_email, business_phone,
        currency, timezone, invoice_prefix, receipt_preference, status, subscription_status,
        trial_starts_at, trial_ends_at, created_at, updated_at
      )
      VALUES (
        ${accountId}, ${businessName}, ${ownerName}, ${businessType}, ${email}, ${phone},
        'INR', 'Asia/Kolkata', 'BY', 'thermal', 'ACTIVE', 'TRIAL',
        NOW(), ${trialEnds.toISOString()}, NOW(), NOW()
      );
    `;

    await sql`
      INSERT INTO account_memberships (id, account_id, user_id, role, created_at)
      VALUES (${membershipId}, ${accountId}, ${userId}, 'OWNER', NOW());
    `;

    // Initialize sequence
    const seqId = "seq_" + crypto.randomBytes(8).toString("hex");
    await sql`
      INSERT INTO bill_sequences (id, account_id, year, current_number, updated_at)
      VALUES (${seqId}, ${accountId}, ${new Date().getFullYear()}, 0, NOW());
    `;

    // Initialize default primary billing space "1"
    const defaultSpaceId = "spc_" + crypto.randomBytes(8).toString("hex");
    await sql`
      INSERT INTO billing_spaces (id, account_id, name, position, is_default, created_at, updated_at)
      VALUES (${defaultSpaceId}, ${accountId}, '1', 1, true, NOW(), NOW())
      ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
    `;

    await recordAdminAuditLog(adminSession.user.id, accountId, "ACCOUNT_CREATED", {
      businessName,
      ownerEmail: email,
      trialDays,
    });

    const welcomeMail = buildWelcomeEmail({
      ownerName,
      businessName,
      loginEmail: email,
      planLabel: `${trialDays}-Day Free Trial`,
    });
    after(async () => {
      await sendEmailSafe({
        to: email,
        subject: welcomeMail.subject,
        html: welcomeMail.html,
        text: welcomeMail.text,
      });
    });

    revalidatePath("/admin");
    revalidatePath("/admin/accounts");
    return { success: true, accountId };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to create account." };
  }
}

export async function updateAccountStatusAction(
  accountId: string,
  newStatus: "ACTIVE" | "SUSPENDED" | "ARCHIVED"
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminSession = await requirePlatformAdmin();

    const previous = await sql`SELECT status, business_name FROM business_accounts WHERE id = ${accountId} LIMIT 1;`;
    if (previous.length === 0) {
      return { success: false, error: "Account not found." };
    }

    const archivedAt = newStatus === "ARCHIVED" ? new Date().toISOString() : null;

    await sql`
      UPDATE business_accounts
      SET
        status = ${newStatus},
        archived_at = ${archivedAt},
        updated_at = NOW()
      WHERE id = ${accountId};
    `;

    await recordAdminAuditLog(adminSession.user.id, accountId, "STATUS_CHANGE", {
      from: previous[0].status,
      to: newStatus,
    });

    revalidatePath(`/admin/accounts/${accountId}`);
    revalidatePath("/admin/accounts");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update account status." };
  }
}

export async function updateAccountSubscriptionAction(
  accountId: string,
  data: {
    subscriptionStatus: "TRIAL" | "ACTIVE" | "EXPIRED";
    subscriptionPlan?: "MONTHLY" | "YEARLY" | null;
    trialEndsAt?: string;
    subscriptionStartsAt?: string | null;
    subscriptionEndsAt?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminSession = await requirePlatformAdmin();

    const previous = await sql`
      SELECT
        subscription_status,
        subscription_plan,
        billing_frequency,
        razorpay_subscription_status,
        trial_ends_at,
        subscription_starts_at,
        subscription_ends_at,
        cancel_at_period_end
      FROM business_accounts WHERE id = ${accountId} LIMIT 1;
    `;
    if (previous.length === 0) {
      return { success: false, error: "Account not found." };
    }

    const prev = previous[0];
    const nextPlan =
      data.subscriptionPlan !== undefined ? data.subscriptionPlan : prev.subscription_plan;
    const nextFrequency =
      data.subscriptionStatus === "TRIAL"
        ? null
        : nextPlan || prev.billing_frequency || null;

    const nextSubStartsAt =
      data.subscriptionStartsAt !== undefined
        ? data.subscriptionStartsAt
          ? new Date(data.subscriptionStartsAt).toISOString()
          : null
        : data.subscriptionStatus === "ACTIVE"
        ? prev.subscription_starts_at || new Date().toISOString()
        : prev.subscription_starts_at;

    const nextSubEndsAt =
      data.subscriptionEndsAt !== undefined
        ? data.subscriptionEndsAt
          ? new Date(data.subscriptionEndsAt).toISOString()
          : null
        : prev.subscription_ends_at;

    // Clear halted/paused/cancelled flags when admin manually activates or extends trial
    const nextGatewayStatus =
      data.subscriptionStatus === "ACTIVE"
        ? prev.razorpay_subscription_status === "halted" ||
          prev.razorpay_subscription_status === "paused"
          ? "active"
          : prev.razorpay_subscription_status
        : data.subscriptionStatus === "EXPIRED"
        ? prev.razorpay_subscription_status
        : null;

    const nextCancelAtPeriodEnd =
      data.subscriptionStatus === "ACTIVE" ? false : Boolean(prev.cancel_at_period_end);

    await sql`
      UPDATE business_accounts
      SET
        subscription_status = ${data.subscriptionStatus},
        subscription_plan = ${data.subscriptionStatus === "TRIAL" ? null : nextPlan || null},
        billing_frequency = ${nextFrequency},
        razorpay_subscription_status = ${nextGatewayStatus},
        cancel_at_period_end = ${nextCancelAtPeriodEnd},
        trial_ends_at = ${data.trialEndsAt ? new Date(data.trialEndsAt).toISOString() : prev.trial_ends_at},
        subscription_starts_at = ${nextSubStartsAt},
        subscription_ends_at = ${nextSubEndsAt},
        updated_at = NOW()
      WHERE id = ${accountId};
    `;

    await recordAdminAuditLog(adminSession.user.id, accountId, "SUBSCRIPTION_UPDATE", {
      before: prev,
      after: data,
    });

    revalidatePath(`/admin/accounts/${accountId}`);
    revalidatePath("/admin/accounts");
    revalidatePath("/admin");
    revalidatePath("/app", "layout");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update subscription." };
  }
}

export async function adminCancelRazorpaySubscriptionAction(
  accountId: string,
  cancelAtCycleEnd: boolean = true
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminSession = await requirePlatformAdmin();

    const rows = await sql`
      SELECT razorpay_subscription_id, billing_frequency, subscription_plan
      FROM business_accounts
      WHERE id = ${accountId}
      LIMIT 1;
    `;
    if (rows.length === 0) {
      return { success: false, error: "Account not found." };
    }

    const rzpSubId = rows[0].razorpay_subscription_id as string | null;
    if (!rzpSubId) {
      return { success: false, error: "No Razorpay subscription is linked to this account." };
    }

    let rzpSub;
    try {
      rzpSub = await cancelRazorpaySubscription(rzpSubId, cancelAtCycleEnd);
    } catch {
      rzpSub = await fetchRazorpaySubscription(rzpSubId);
    }

    const freq =
      (isValidBillingFrequency(rows[0].billing_frequency)
        ? rows[0].billing_frequency
        : isValidBillingFrequency(rows[0].subscription_plan)
        ? rows[0].subscription_plan
        : await resolveBillingFrequencyForPlanId(
            rzpSub.plan_id,
            rzpSub.notes?.billing_frequency
          )) || "MONTHLY";

    await syncSubscriptionFromRazorpay({
      accountId,
      rzpSub,
      frequency: freq,
      source: cancelAtCycleEnd ? "cancel_period_end" : "cancel_immediate",
      cancellationReason: `Cancelled by admin (${adminSession.user.email})`,
    });

    await recordAdminAuditLog(adminSession.user.id, accountId, "RAZORPAY_SUBSCRIPTION_CANCEL", {
      razorpaySubscriptionId: rzpSubId,
      cancelAtCycleEnd,
    });

    revalidatePath(`/admin/accounts/${accountId}`);
    revalidatePath("/admin/accounts");
    revalidatePath("/admin");
    revalidatePath("/app", "layout");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to cancel Razorpay subscription." };
  }
}

/**
 * Start secure audited impersonation session for admin support.
 */
export async function startImpersonationAction(targetAccountId: string): Promise<void> {
  const adminSession = await requirePlatformAdmin();
  const logId = "aud_" + crypto.randomBytes(8).toString("hex");

  // Validate target account, update session, and write audit log in one round-trip
  const rows = await sql`
    WITH target_acc AS (
      SELECT id, business_name
      FROM business_accounts
      WHERE id = ${targetAccountId}
      LIMIT 1
    ),
    updated_session AS (
      UPDATE sessions s
      SET
        active_account_id = t.id,
        impersonated_by_admin_id = ${adminSession.user.id}
      FROM target_acc t
      WHERE s.id = ${adminSession.session.id}
      RETURNING t.id, t.business_name
    ),
    inserted_audit AS (
      INSERT INTO admin_audit_logs (
        id, admin_user_id, target_account_id, action, details, impersonation_session_id, created_at
      )
      SELECT
        ${logId},
        ${adminSession.user.id},
        u.id,
        'IMPERSONATION_STARTED',
        jsonb_build_object('targetBusinessName', u.business_name)::text,
        ${adminSession.session.id},
        NOW()
      FROM updated_session u
      RETURNING id
    )
    SELECT id FROM updated_session;
  `;

  if (rows.length === 0) {
    throw new Error("Target account not found");
  }

  // The session now points at a different account: drop every cached page.
  revalidatePath("/", "layout");
  redirect("/app/billing");
}

/**
 * Stop impersonation and return to admin panel.
 */
export async function stopImpersonationAction(): Promise<void> {
  const session = await requirePlatformAdmin();
  const targetAccountId = session.session.activeAccountId;
  const logId = "aud_" + crypto.randomBytes(8).toString("hex");

  await sql`
    WITH cleared_session AS (
      UPDATE sessions
      SET
        active_account_id = NULL,
        impersonated_by_admin_id = NULL
      WHERE id = ${session.session.id}
      RETURNING id
    )
    INSERT INTO admin_audit_logs (
      id, admin_user_id, target_account_id, action, details, impersonation_session_id, created_at
    )
    SELECT
      ${logId},
      ${session.user.id},
      ${targetAccountId},
      'IMPERSONATION_ENDED',
      '{}',
      ${session.session.id},
      NOW()
    FROM cleared_session
    WHERE ${Boolean(targetAccountId)};
  `;

  // The session no longer points at the impersonated account: drop every cached page.
  revalidatePath("/", "layout");
  redirect(targetAccountId ? `/admin/accounts/${targetAccountId}` : "/admin/accounts");
}

export async function updateSupportTicketAction(
  ticketId: string,
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED",
  adminNotes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminSession = await requirePlatformAdmin();
    if (!ticketId) {
      return { success: false, error: "Ticket ID is required." };
    }

    const validStatuses = new Set(["OPEN", "IN_PROGRESS", "RESOLVED"]);
    if (!validStatuses.has(status)) {
      return { success: false, error: "Invalid ticket status." };
    }

    const cleanNotes = adminNotes?.trim() ? adminNotes.trim().slice(0, 2000) : null;

    const updated = await sql`
      UPDATE support_tickets
      SET
        status = ${status},
        admin_notes = ${cleanNotes},
        resolved_at = CASE WHEN ${status} = 'RESOLVED' THEN NOW() ELSE NULL END,
        updated_at = NOW()
      WHERE id = ${ticketId}
      RETURNING id, account_id, user_id, ticket_code, subject;
    `;

    if (updated.length === 0) {
      return { success: false, error: "Ticket not found." };
    }

    await recordAdminAuditLog(adminSession.user.id, updated[0].account_id, "SUPPORT_TICKET_UPDATED", {
      ticketId,
      ticketCode: updated[0].ticket_code,
      status,
    });

    // Notify the business user about the ticket status/reply
    const recipientRows = await sql`
      SELECT
        ba.business_name,
        COALESCE(u.name, ba.owner_name) AS recipient_name,
        COALESCE(u.email, ba.business_email) AS recipient_email
      FROM business_accounts ba
      LEFT JOIN users u ON u.id = ${updated[0].user_id}
      WHERE ba.id = ${updated[0].account_id}
      LIMIT 1;
    `;
    const recipientEmail = recipientRows[0]?.recipient_email as string | null;
    if (recipientEmail) {
      const replyMail = buildSupportTicketReplyEmail({
        name: String(recipientRows[0].recipient_name || "Business Owner"),
        businessName: String(recipientRows[0].business_name || "Your Business"),
        ticketCode: String(updated[0].ticket_code),
        subject: String(updated[0].subject),
        status,
        adminNotes: cleanNotes,
      });
      after(async () => {
        await sendEmailSafe({
          to: recipientEmail,
          subject: replyMail.subject,
          html: replyMail.html,
          text: replyMail.text,
        });
      });
    }

    revalidatePath("/admin");
    revalidatePath("/admin/tickets");
    revalidatePath("/app/settings");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update ticket." };
  }
}
