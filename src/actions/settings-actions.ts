"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { sql } from "@/db";
import {
  rethrowIfNextControlFlow,
  requireAccountOwner,
  requireBusinessAccount,
} from "@/lib/auth";
import { normalizeAndValidateEmail } from "@/lib/email-validation";
import { sendEmailSafe, SUPPORT_TEAM_EMAIL } from "@/lib/mail";
import {
  buildPasswordChangedEmail,
  buildSupportTicketAdminEmail,
  buildSupportTicketUserEmail,
} from "@/lib/email-templates";
import { revalidatePath } from "next/cache";

export async function updateBusinessDetailsAction(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireAccountOwner();
    const accountId = session.account.id;

    const businessName = (formData.get("businessName") as string)?.trim();
    const ownerName = (formData.get("ownerName") as string)?.trim();
    const businessPhone = (formData.get("phone") as string)?.trim() || null;
    const businessEmail = (formData.get("email") as string)?.trim().toLowerCase() || null;
    const address = (formData.get("address") as string)?.trim() || null;
    const state = (formData.get("state") as string)?.trim() || null;
    const businessType = (formData.get("businessType") as string)?.trim() || "retail";
    const gstin = (formData.get("gstin") as string)?.trim().toUpperCase() || null;
    const rawRegType = (formData.get("gstRegistrationType") as string)?.trim();
    const gstRegistrationType =
      rawRegType === "COMPOSITION" || rawRegType === "UNREGISTERED" ? rawRegType : "REGULAR";
    const pan =
      (formData.get("pan") as string)?.trim().toUpperCase() ||
      (gstin && gstin.length >= 12 ? gstin.slice(2, 12) : null);
    const fssai = (formData.get("fssai") as string)?.trim() || null;
    const website = (formData.get("website") as string)?.trim() || null;
    const facebook = (formData.get("facebook") as string)?.trim() || null;
    const instagram = (formData.get("instagram") as string)?.trim() || null;
    const googleReviewLink = (formData.get("googleReviewLink") as string)?.trim() || null;

    if (!businessName || !ownerName) {
      return { success: false, error: "Business name and owner name are required." };
    }

    await sql`
      UPDATE business_accounts
      SET
        business_name = ${businessName},
        owner_name = ${ownerName},
        business_phone = ${businessPhone},
        business_email = ${businessEmail},
        address = ${address},
        state = ${state},
        business_type = ${businessType},
        gstin = ${gstin},
        gst_registration_type = ${gstRegistrationType},
        pan = ${pan},
        fssai = ${fssai},
        website = ${website},
        facebook = ${facebook},
        instagram = ${instagram},
        google_review_link = ${googleReviewLink},
        updated_at = NOW()
      WHERE id = ${accountId};
    `;

    revalidatePath("/app/settings");
    revalidatePath("/app/billing");
    revalidatePath("/app/bills");
    revalidatePath("/app/bills/[id]", "page");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update business details." };
  }
}

export async function updateBillPreferencesAction(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireAccountOwner();
    const accountId = session.account.id;

    const invoicePrefix = ((formData.get("invoicePrefix") as string)?.trim() || "BY").toUpperCase();
    const receiptPreference = (formData.get("receiptPreference") as string) || "thermal";
    const defaultTaxRateStr = formData.get("defaultTaxRate") as string;
    const defaultTaxLabel = (formData.get("defaultTaxLabel") as string)?.trim() || "GST";

    const defaultTaxRateNum = Math.max(0, Math.min(100, Number(defaultTaxRateStr) || 0));

    await sql`
      UPDATE business_accounts
      SET
        invoice_prefix = ${invoicePrefix},
        receipt_preference = ${receiptPreference},
        default_tax_rate = ${defaultTaxRateNum.toFixed(2)},
        default_tax_label = ${defaultTaxLabel},
        updated_at = NOW()
      WHERE id = ${accountId};
    `;

    revalidatePath("/app/settings");
    revalidatePath("/app/billing");
    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update billing preferences." };
  }
}

export async function changePasswordAction(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireBusinessAccount();
    if (session.isImpersonating) {
      return {
        success: false,
        error: "Password cannot be changed while viewing via admin impersonation.",
      };
    }

    const currentPassword = (formData.get("currentPassword") as string) || "";
    const newPassword = (formData.get("newPassword") as string) || "";
    const confirmPassword = (formData.get("confirmPassword") as string) || "";

    if (!currentPassword || !newPassword || !confirmPassword) {
      return { success: false, error: "Please fill in all password fields." };
    }

    if (newPassword.length < 6) {
      return { success: false, error: "New password must be at least 6 characters long." };
    }

    if (newPassword !== confirmPassword) {
      return {
        success: false,
        error: "New password and confirm password do not match.",
      };
    }

    const rows = await sql`
      SELECT password_hash FROM users WHERE id = ${session.user.id} LIMIT 1;
    `;
    if (rows.length === 0) {
      return { success: false, error: "Account user not found." };
    }

    const matchesExisting = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!matchesExisting) {
      return { success: false, error: "Current password is incorrect." };
    }

    if (currentPassword === newPassword) {
      return {
        success: false,
        error: "New password must be different from your current password.",
      };
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await sql`
      UPDATE users
      SET password_hash = ${nextHash}, updated_at = NOW()
      WHERE id = ${session.user.id};
    `;

    const alertMail = buildPasswordChangedEmail({
      name: session.user.name,
      email: session.user.email,
    });
    await sendEmailSafe({
      to: session.user.email,
      subject: alertMail.subject,
      html: alertMail.html,
      text: alertMail.text,
    });

    return { success: true };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update password." };
  }
}

export async function changeLoginEmailAction(
  formData: FormData
): Promise<{ success: boolean; error?: string; newEmail?: string }> {
  try {
    const session = await requireBusinessAccount();
    if (session.isImpersonating) {
      return {
        success: false,
        error: "Login email cannot be changed while viewing via admin impersonation.",
      };
    }

    const rawNewEmail = (formData.get("newEmail") as string) || "";
    const currentPassword = (formData.get("currentPassword") as string) || "";
    const alsoUpdateShopEmail = formData.get("alsoUpdateShopEmail") === "1";

    if (!rawNewEmail.trim() || !currentPassword) {
      return { success: false, error: "Please enter your new email and current password." };
    }

    const emailCheck = normalizeAndValidateEmail(rawNewEmail);
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error || "Please enter a valid email address." };
    }
    const newEmail = emailCheck.email;

    if (newEmail === session.user.email.toLowerCase()) {
      return { success: false, error: "New email is already your current login email." };
    }

    const userRows = await sql`
      SELECT password_hash FROM users WHERE id = ${session.user.id} LIMIT 1;
    `;
    if (userRows.length === 0) {
      return { success: false, error: "Account user not found." };
    }

    const passwordMatches = await bcrypt.compare(currentPassword, userRows[0].password_hash);
    if (!passwordMatches) {
      return { success: false, error: "Current password is incorrect." };
    }

    const conflictRows = await sql`
      SELECT u.id, EXISTS(SELECT 1 FROM account_memberships m WHERE m.user_id = u.id) AS has_membership
      FROM users u
      WHERE LOWER(u.email) = ${newEmail}
        AND u.id <> ${session.user.id}
      LIMIT 1;
    `;

    if (conflictRows.length > 0) {
      if (conflictRows[0].has_membership) {
        return {
          success: false,
          error: "That email is already linked to another BillYours account.",
        };
      }
      // Clean up orphaned user record that has no business memberships before reassigning
      await sql`
        DELETE FROM users
        WHERE id = ${conflictRows[0].id}
          AND role = 'USER'
          AND NOT EXISTS (SELECT 1 FROM account_memberships m WHERE m.user_id = users.id);
      `;
    }

    await sql`
      UPDATE users
      SET email = ${newEmail}, updated_at = NOW()
      WHERE id = ${session.user.id};
    `;

    if (alsoUpdateShopEmail && (session.membershipRole === "OWNER" || session.user.role === "ADMIN")) {
      await sql`
        UPDATE business_accounts
        SET business_email = ${newEmail}, updated_at = NOW()
        WHERE id = ${session.account.id};
      `;
    }

    revalidatePath("/app", "layout");
    revalidatePath("/app/settings");
    revalidatePath("/admin/accounts");
    return { success: true, newEmail };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return { success: false, error: err.message || "Failed to update login email." };
  }
}

export interface CreatedSupportTicket {
  id: string;
  ticketCode: string;
  type: "ISSUE" | "SUGGESTION";
  subject: string;
  message: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  adminNotes: string | null;
  createdAt: string;
}

export async function createSupportTicketAction(
  formData: FormData
): Promise<{ success: boolean; error?: string; ticket?: CreatedSupportTicket }> {
  try {
    const session = await requireBusinessAccount();

    const rawType = ((formData.get("type") as string) || "ISSUE").trim().toUpperCase();
    const type: "ISSUE" | "SUGGESTION" = rawType === "SUGGESTION" ? "SUGGESTION" : "ISSUE";
    const subject = ((formData.get("subject") as string) || "").trim();
    const message = ((formData.get("message") as string) || "").trim();

    if (subject.length < 3 || subject.length > 200) {
      return {
        success: false,
        error: "Please enter a brief subject (3 to 200 characters).",
      };
    }

    if (message.length < 5 || message.length > 3000) {
      return {
        success: false,
        error: "Please describe your issue or suggestion (5 to 3000 characters).",
      };
    }

    const ticketId = "tkt_" + crypto.randomBytes(8).toString("hex");
    const ticketCode = "TKT-" + crypto.randomBytes(3).toString("hex").toUpperCase();

    const inserted = await sql`
      INSERT INTO support_tickets (
        id, ticket_code, account_id, user_id, type, subject, message, status, created_at, updated_at
      )
      VALUES (
        ${ticketId},
        ${ticketCode},
        ${session.account.id},
        ${session.user.id},
        ${type},
        ${subject},
        ${message},
        'OPEN',
        NOW(),
        NOW()
      )
      RETURNING id, ticket_code, type, subject, message, status, admin_notes, created_at;
    `;

    const row = inserted[0];

    const userMail = buildSupportTicketUserEmail({
      name: session.user.name,
      businessName: session.account.businessName,
      ticketCode: String(row.ticket_code),
      type,
      subject,
      message,
    });
    const adminMail = buildSupportTicketAdminEmail({
      ticketCode: String(row.ticket_code),
      type,
      businessName: session.account.businessName,
      userName: session.user.name,
      userEmail: session.user.email,
      businessPhone: session.account.businessPhone,
      subject,
      message,
    });

    await Promise.all([
      sendEmailSafe({
        to: session.user.email,
        subject: userMail.subject,
        html: userMail.html,
        text: userMail.text,
      }),
      sendEmailSafe({
        to: SUPPORT_TEAM_EMAIL,
        subject: adminMail.subject,
        html: adminMail.html,
        text: adminMail.text,
        replyTo: session.user.email,
      }),
    ]);

    revalidatePath("/app/settings");
    revalidatePath("/admin");
    revalidatePath("/admin/tickets");

    return {
      success: true,
      ticket: {
        id: String(row.id),
        ticketCode: String(row.ticket_code),
        type: row.type === "SUGGESTION" ? "SUGGESTION" : "ISSUE",
        subject: String(row.subject),
        message: String(row.message),
        status: "OPEN",
        adminNotes: row.admin_notes ? String(row.admin_notes) : null,
        createdAt: new Date(row.created_at).toISOString(),
      },
    };
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return {
      success: false,
      error: err.message || "Failed to submit ticket. Please try again.",
    };
  }
}
