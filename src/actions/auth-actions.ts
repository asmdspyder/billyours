"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sql } from "@/db";
import { createSession, clearSession, getCurrentSession } from "@/lib/session";
import { INDIAN_STATES } from "@/lib/billing-calculations";
import { normalizePhone } from "@/lib/phone-utils";
import { normalizeAndValidateEmail } from "@/lib/email-validation";
import { sendEmail, sendEmailSafe } from "@/lib/mail";
import {
  buildPasswordChangedEmail,
  buildPasswordResetOtpEmail,
  buildWelcomeEmail,
} from "@/lib/email-templates";

export interface AuthActionResult {
  success: boolean;
  error?: string;
  requiresDeviceConfirmation?: boolean;
}

export async function loginAction(
  prevState: any,
  formData: FormData
): Promise<AuthActionResult> {
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;
  const forceTakeover = formData.get("forceTakeover") === "1";

  if (!email || !password) {
    return { success: false, error: "Please enter your email and password." };
  }

  const users = await sql`
    SELECT id, name, email, password_hash, role FROM users WHERE email = ${email} LIMIT 1;
  `;

  if (users.length === 0) {
    return { success: false, error: "Invalid email or password." };
  }

  const user = users[0];
  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    return { success: false, error: "Invalid email or password." };
  }

  // Find active business account
  const memberships = await sql`
    SELECT account_id FROM account_memberships
    WHERE user_id = ${user.id}
    ORDER BY created_at ASC
    LIMIT 1;
  `;

  const activeAccountId = memberships.length > 0 ? memberships[0].account_id : null;

  if (user.role !== "ADMIN" && !activeAccountId) {
    return {
      success: false,
      error:
        "No business account is linked to this email. Note: Email Printed on Bills is separate from your Sign-In Login Email.",
    };
  }

  // If this exact browser already holds the active session for this user (e.g., stale /login tab),
  // reuse it and redirect straight into the app without creating a duplicate session.
  const currentSession = await getCurrentSession();
  if (currentSession && currentSession.user.id === user.id && !currentSession.isImpersonating) {
    if (user.role === "ADMIN" && !activeAccountId) {
      redirect("/admin");
    }
    redirect("/app/billing");
  }

  // Enforce single active device per account/user (Admin SSO sessions set
  // impersonated_by_admin_id and are intentionally exempt from this lock).
  await sql`
    DELETE FROM sessions
    WHERE user_id = ${user.id}
      AND expires_at <= NOW();
  `;

  const existingActiveSessions = await sql`
    SELECT id
    FROM sessions
    WHERE (
      user_id = ${user.id}
      OR (${activeAccountId}::text IS NOT NULL AND active_account_id = ${activeAccountId})
    )
      AND expires_at > NOW()
      AND impersonated_by_admin_id IS NULL
    LIMIT 1;
  `;

  if (existingActiveSessions.length > 0) {
    if (!forceTakeover) {
      return {
        success: false,
        requiresDeviceConfirmation: true,
        error:
          "This account is already signed in on another device. Log out from that device to continue here?",
      };
    }

    // User confirmed takeover with valid credentials: log out the previous device(s)
    // while leaving any Admin SSO impersonation sessions intact.
    await sql`
      DELETE FROM sessions
      WHERE (
        user_id = ${user.id}
        OR (${activeAccountId}::text IS NOT NULL AND active_account_id = ${activeAccountId})
      )
        AND impersonated_by_admin_id IS NULL;
    `;
  }

  await createSession(user.id, activeAccountId);

  // If user is Admin and has no business account, go to /admin
  if (user.role === "ADMIN" && !activeAccountId) {
    redirect("/admin");
  }

  redirect("/app/billing");
}

export async function signupAction(
  prevState: any,
  formData: FormData
): Promise<AuthActionResult> {
  const businessName = (formData.get("businessName") as string)?.trim();
  const ownerName = (formData.get("ownerName") as string)?.trim();
  const rawEmail = (formData.get("email") as string) || "";
  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;
  const businessType = (formData.get("businessType") as string)?.trim() || "retail";
  const rawPhone = (formData.get("phone") as string)?.trim() || "";
  const rawState = (formData.get("state") as string)?.trim() || "Karnataka";
  const rawPlan = (formData.get("selectedPlan") as string)?.trim().toUpperCase();
  const selectedPlan = rawPlan === "MONTHLY" || rawPlan === "YEARLY" ? rawPlan : "TRIAL";

  if (!businessName || !ownerName || !rawEmail.trim() || !rawPhone || !password || !confirmPassword) {
    return { success: false, error: "Please fill in all required fields." };
  }

  const emailCheck = normalizeAndValidateEmail(rawEmail);
  if (!emailCheck.valid) {
    return { success: false, error: emailCheck.error || "Please enter a valid email address." };
  }
  const email = emailCheck.email;

  const normalizedPhone = normalizePhone(rawPhone);
  const phoneDigits = normalizedPhone ? normalizedPhone.replace(/\D/g, "") : "";
  if (!normalizedPhone || !/^[1-9]\d{9,14}$/.test(phoneDigits)) {
    return { success: false, error: "Please enter a valid 10-digit phone number." };
  }

  if (!INDIAN_STATES.includes(rawState as (typeof INDIAN_STATES)[number])) {
    return { success: false, error: "Please select a valid state." };
  }
  const businessState = rawState;

  if (password.length < 6) {
    return { success: false, error: "Password must be at least 6 characters." };
  }

  if (password !== confirmPassword) {
    return { success: false, error: "Passwords do not match. Please re-enter the same password." };
  }

  // Check if email already registered
  const existingUsers = await sql`
    SELECT id FROM users WHERE email = ${email} LIMIT 1;
  `;
  if (existingUsers.length > 0) {
    return { success: false, error: "An account with this email already exists. Please log in." };
  }

  const userId = "usr_" + crypto.randomBytes(8).toString("hex");
  const accountId = "acc_" + crypto.randomBytes(8).toString("hex");
  const membershipId = "mem_" + crypto.randomBytes(8).toString("hex");

  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date();
  const trialDays = Number(process.env.DEFAULT_TRIAL_DAYS) || 7;
  const trialEnds = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);

  // Atomic creation of user, business tenant, membership, sequence, default staff, and default billing space
  const seqId = "seq_" + crypto.randomBytes(8).toString("hex");
  const staffId = "stf_" + crypto.randomBytes(8).toString("hex");
  const defaultSpaceId = "spc_" + crypto.randomBytes(8).toString("hex");

  try {
    await sql.transaction([
      sql`
        INSERT INTO users (id, name, email, password_hash, role, created_at, updated_at)
        VALUES (${userId}, ${ownerName}, ${email}, ${passwordHash}, 'USER', NOW(), NOW());
      `,
      sql`
        INSERT INTO business_accounts (
          id, business_name, owner_name, business_type, business_email, business_phone, state,
          currency, timezone, invoice_prefix, receipt_preference, default_tax_rate,
          default_tax_label, status, subscription_status, trial_starts_at, trial_ends_at,
          created_at, updated_at
        )
        VALUES (
          ${accountId}, ${businessName}, ${ownerName}, ${businessType}, ${email},
          ${normalizedPhone}, ${businessState}, 'INR', 'Asia/Kolkata', 'BY', 'thermal', '0.00',
          'GST', 'ACTIVE', 'TRIAL', NOW(), ${trialEnds.toISOString()}, NOW(), NOW()
        );
      `,
      sql`
        INSERT INTO account_memberships (id, account_id, user_id, role, created_at)
        VALUES (${membershipId}, ${accountId}, ${userId}, 'OWNER', NOW());
      `,
      sql`
        INSERT INTO bill_sequences (id, account_id, year, current_number, updated_at)
        VALUES (${seqId}, ${accountId}, ${now.getFullYear()}, 0, NOW());
      `,
      sql`
        INSERT INTO staff_members (
          id, account_id, name, email, phone, is_active, is_default, created_at, updated_at
        )
        VALUES (
          ${staffId}, ${accountId}, ${ownerName}, ${email}, ${normalizedPhone}, true, true, NOW(), NOW()
        );
      `,
      sql`
        INSERT INTO billing_spaces (
          id, account_id, name, position, is_default, created_at, updated_at
        )
        VALUES (
          ${defaultSpaceId}, ${accountId}, '1', 1, true, NOW(), NOW()
        )
        ON CONFLICT (account_id) WHERE is_default = true DO NOTHING;
      `,
    ]);
  } catch (err: any) {
    console.error("Signup error:", err);
    return { success: false, error: "Failed to create account. Please try again." };
  }

  // Create session and set cookie
  await createSession(userId, accountId);

  // Send branded welcome email (non-blocking if SMTP fails)
  const planLabel =
    selectedPlan === "YEARLY"
      ? "Yearly Plan (₹2,999/yr)"
      : selectedPlan === "MONTHLY"
      ? "Monthly Plan (₹299/mo)"
      : `${trialDays}-Day Free Trial`;
  const welcomeEmail = buildWelcomeEmail({
    ownerName,
    businessName,
    loginEmail: email,
    planLabel,
  });
  await sendEmailSafe({
    to: email,
    subject: welcomeEmail.subject,
    html: welcomeEmail.html,
    text: welcomeEmail.text,
  });

  if (selectedPlan === "MONTHLY" || selectedPlan === "YEARLY") {
    redirect(`/app/settings?checkout=${selectedPlan}#subscription`);
  }

  redirect("/app/billing?welcome=true");
}

export async function adminLoginAction(
  prevState: any,
  formData: FormData
): Promise<AuthActionResult> {
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { success: false, error: "Please enter your admin credentials." };
  }

  const users = await sql`
    SELECT id, name, email, password_hash, role FROM users WHERE email = ${email} LIMIT 1;
  `;

  if (users.length === 0) {
    return { success: false, error: "Invalid credentials." };
  }

  const user = users[0];
  if (user.role !== "ADMIN") {
    return { success: false, error: "Unauthorized. Platform administrator privileges required." };
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    return { success: false, error: "Invalid credentials." };
  }

  await createSession(user.id, null);
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/login");
}

function hashPasswordResetOtp(userId: string, otp: string): string {
  return crypto
    .createHash("sha256")
    .update(`${userId}:${otp.trim()}`)
    .digest("hex");
}

export async function requestPasswordResetAction(
  prevState: any,
  formData: FormData
): Promise<{ success: boolean; error?: string; email?: string }> {
  const rawEmail = (formData.get("email") as string) || "";
  const emailCheck = normalizeAndValidateEmail(rawEmail);
  if (!emailCheck.valid) {
    return { success: false, error: emailCheck.error || "Please enter a valid email address." };
  }
  const email = emailCheck.email;

  const userRows = await sql`
    SELECT id, name, email
    FROM users
    WHERE LOWER(email) = ${email}
    LIMIT 1;
  `;

  if (userRows.length === 0) {
    // Do not leak whether an email is registered
    return { success: true, email };
  }

  const user = userRows[0];

  // Rate-limit reset requests per user: max 3 per 15 minutes
  const recentRows = await sql`
    SELECT COUNT(*)::int AS count
    FROM password_resets
    WHERE user_id = ${user.id}
      AND created_at > NOW() - INTERVAL '15 minutes';
  `;
  if ((Number(recentRows[0]?.count) || 0) >= 3) {
    return {
      success: false,
      error: "Too many reset attempts. Please wait 15 minutes or check your inbox/spam folder.",
    };
  }

  const otp = crypto.randomInt(100000, 999999).toString();
  const tokenHash = hashPasswordResetOtp(String(user.id), otp);
  const resetId = "rst_" + crypto.randomBytes(8).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  // Invalidate any prior unused reset codes for this user
  await sql`
    UPDATE password_resets
    SET used_at = NOW()
    WHERE user_id = ${user.id}
      AND used_at IS NULL;
  `;

  await sql`
    INSERT INTO password_resets (id, user_id, token_hash, attempts, expires_at, created_at)
    VALUES (${resetId}, ${user.id}, ${tokenHash}, 0, ${expiresAt.toISOString()}, NOW());
  `;

  const resetEmail = buildPasswordResetOtpEmail({
    name: String(user.name),
    email: String(user.email),
    otp,
  });

  const mailResult = await sendEmail({
    to: String(user.email),
    subject: resetEmail.subject,
    html: resetEmail.html,
    text: resetEmail.text,
  });

  if (!mailResult.sent) {
    return {
      success: false,
      error:
        "Unable to send reset email right now. Please try again in a moment or contact team@billyours.in.",
    };
  }

  return { success: true, email };
}

export async function resetPasswordWithOtpAction(
  prevState: any,
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  const rawEmail = (formData.get("email") as string) || "";
  const otp = ((formData.get("code") as string) || "").replace(/\s+/g, "");
  const newPassword = (formData.get("newPassword") as string) || "";
  const confirmPassword = (formData.get("confirmPassword") as string) || "";

  const emailCheck = normalizeAndValidateEmail(rawEmail);
  if (!emailCheck.valid) {
    return { success: false, error: emailCheck.error || "Please enter your valid login email." };
  }
  const email = emailCheck.email;

  if (!/^\d{6}$/.test(otp)) {
    return { success: false, error: "Please enter the 6-digit verification code sent to your email." };
  }

  if (newPassword.length < 6) {
    return { success: false, error: "New password must be at least 6 characters." };
  }

  if (newPassword !== confirmPassword) {
    return { success: false, error: "Passwords do not match." };
  }

  const userRows = await sql`
    SELECT id, name, email
    FROM users
    WHERE LOWER(email) = ${email}
    LIMIT 1;
  `;

  if (userRows.length === 0) {
    return { success: false, error: "Invalid or expired reset code." };
  }

  const user = userRows[0];
  const resetRows = await sql`
    SELECT id, token_hash, attempts
    FROM password_resets
    WHERE user_id = ${user.id}
      AND used_at IS NULL
      AND expires_at > NOW()
      AND attempts < 5
    ORDER BY created_at DESC
    LIMIT 1;
  `;

  if (resetRows.length === 0) {
    return {
      success: false,
      error: "Reset code has expired or was already used. Please request a new code.",
    };
  }

  const resetRow = resetRows[0];
  const candidateHash = hashPasswordResetOtp(String(user.id), otp);
  const expectedBuf = Buffer.from(String(resetRow.token_hash), "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const isMatch =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!isMatch) {
    const nextAttempts = Number(resetRow.attempts || 0) + 1;
    await sql`
      UPDATE password_resets
      SET
        attempts = ${nextAttempts},
        used_at = CASE WHEN ${nextAttempts} >= 5 THEN NOW() ELSE NULL END
      WHERE id = ${resetRow.id};
    `;
    return {
      success: false,
      error:
        nextAttempts >= 5
          ? "Too many incorrect attempts. Please request a new reset code."
          : "Incorrect 6-digit code. Please check your email and try again.",
    };
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await sql`
    UPDATE users
    SET password_hash = ${passwordHash}, updated_at = NOW()
    WHERE id = ${user.id};
  `;

  await sql`
    UPDATE password_resets
    SET used_at = NOW()
    WHERE id = ${resetRow.id};
  `;

  // Revoke existing sessions after password reset for security
  await sql`
    DELETE FROM sessions
    WHERE user_id = ${user.id};
  `;

  const alertEmail = buildPasswordChangedEmail({
    name: String(user.name),
    email: String(user.email),
  });
  await sendEmailSafe({
    to: String(user.email),
    subject: alertEmail.subject,
    html: alertEmail.html,
    text: alertEmail.text,
  });

  return { success: true };
}
