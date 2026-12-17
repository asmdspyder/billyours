import { CANONICAL_SITE_URL, getCanonicalBaseUrl } from "./base-url";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInr(amount: number | string): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "₹0.00";
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface LayoutOptions {
  preheader: string;
  eyebrow: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerReason: string;
  brandHeaderName?: string;
}

function wrapEmailLayout(opts: LayoutOptions): string {
  const siteUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const headerBrand = opts.brandHeaderName
    ? escapeHtml(opts.brandHeaderName)
    : `Bill<span style="color:#60a5fa;">Yours</span>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#faf7f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <!-- Hidden preview text -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${escapeHtml(opts.preheader)}
  </div>

  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;">
    <tr>
      <td align="center" style="padding:28px 14px 36px 14px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(15,23,42,0.06);">
          <!-- Top accent strip -->
          <tr>
            <td style="height:4px;background-color:#2563eb;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Signature Navy Brand Header -->
          <tr>
            <td style="background-color:#0b1222;padding:24px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td align="left" valign="middle">
                    <span style="display:inline-block;font-size:20px;font-weight:800;letter-spacing:-0.4px;color:#ffffff;line-height:1.2;">
                      ${headerBrand}
                    </span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#172542;border:1px solid #2b3f6b;color:#bfdbfe;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
                      ${escapeHtml(opts.eyebrow)}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td colspan="2" style="padding-top:14px;">
                    <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:#ffffff;letter-spacing:-0.3px;">
                      ${escapeHtml(opts.title)}
                    </h1>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px 28px 24px 28px;font-size:15px;line-height:1.6;color:#334155;">
              ${opts.bodyHtml}
              ${
                opts.ctaLabel && opts.ctaUrl
                  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
                      <tr>
                        <td align="center" style="border-radius:12px;background-color:#2563eb;">
                          <a href="${escapeHtml(opts.ctaUrl)}" target="_blank" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                            ${escapeHtml(opts.ctaLabel)}
                          </a>
                        </td>
                      </tr>
                    </table>`
                  : ""
              }
            </td>
          </tr>

          <!-- Brand Footer -->
          <tr>
            <td style="background-color:#faf7f0;border-top:1px solid #e2e8f0;padding:20px 28px;font-size:12px;line-height:1.6;color:#64748b;">
              <p style="margin:0 0 6px 0;color:#475569;font-weight:600;">
                BillYours &middot; Simple Billing for Small Businesses
              </p>
              <p style="margin:0 0 6px 0;">
                Need help? Email <a href="mailto:team@billyours.in" style="color:#2563eb;text-decoration:none;font-weight:600;">team@billyours.in</a>
                or call <strong style="color:#334155;">7904561269</strong> / <strong style="color:#334155;">7845418030</strong>.
              </p>
              <p style="margin:0;color:#94a3b8;font-size:11px;">
                ${escapeHtml(opts.footerReason)} &middot; <a href="${escapeHtml(siteUrl)}" style="color:#64748b;text-decoration:none;">billyours.in</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ─── 1. Welcome Email ────────────────────────────────────────────────────────
export function buildWelcomeEmail(params: {
  ownerName: string;
  businessName: string;
  loginEmail: string;
  planLabel: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const appUrl = `${baseUrl}/app/billing`;
  const subject = `Welcome to BillYours, ${params.businessName}!`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.ownerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Your workspace for <strong style="color:#0f172a;">${escapeHtml(params.businessName)}</strong> is ready on BillYours. You can start creating thermal or A4 bills and sharing receipts on WhatsApp in seconds.
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:20px;">
      <tr>
        <td style="padding:16px 18px;">
          <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Account Summary</p>
          <p style="margin:0 0 4px 0;font-size:14px;color:#0f172a;"><strong>Business:</strong> ${escapeHtml(params.businessName)}</p>
          <p style="margin:0 0 4px 0;font-size:14px;color:#0f172a;"><strong>Sign-In Login Email:</strong> ${escapeHtml(params.loginEmail)}</p>
          <p style="margin:0;font-size:14px;color:#0f172a;"><strong>Plan:</strong> ${escapeHtml(params.planLabel)}</p>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 10px 0;font-weight:700;color:#0f172a;">Start in 3 quick steps:</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td style="padding:6px 0;font-size:14px;color:#334155;">
          <strong style="color:#2563eb;">1. Add Items</strong> &mdash; Save your products or services once in the <em>Items</em> menu.
        </td>
      </tr>
      <tr>
        <td style="padding:6px 0;font-size:14px;color:#334155;">
          <strong style="color:#2563eb;">2. Create a Bill</strong> &mdash; Tap items on <em>New Bill</em>, choose Cash / UPI / Card, and complete.
        </td>
      </tr>
      <tr>
        <td style="padding:6px 0;font-size:14px;color:#334155;">
          <strong style="color:#2563eb;">3. Print or WhatsApp</strong> &mdash; Print 58/80mm thermal slips, A4 invoices, or share on WhatsApp.
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: `Welcome ${params.ownerName}! Your ${params.businessName} billing workspace is ready.`,
    eyebrow: "Welcome",
    title: "Your billing workspace is ready",
    bodyHtml,
    ctaLabel: "Open BillYours Workspace",
    ctaUrl: appUrl,
    footerReason: `You received this email because an account was created for ${params.businessName} on BillYours.`,
  });

  const text = [
    `Hi ${params.ownerName},`,
    "",
    `Welcome to BillYours! Your workspace for ${params.businessName} is ready.`,
    "",
    `Account Summary:`,
    `- Business: ${params.businessName}`,
    `- Sign-In Login Email: ${params.loginEmail}`,
    `- Plan: ${params.planLabel}`,
    "",
    `Start in 3 quick steps:`,
    `1. Add your products or services in Items.`,
    `2. Tap items in New Bill, choose Cash / UPI / Card, and hit Complete Bill.`,
    `3. Print 58/80mm thermal or A4 invoices, or share on WhatsApp.`,
    "",
    `Open workspace: ${appUrl}`,
    "",
    `Need help? Reply to team@billyours.in or call 7904561269 / 7845418030.`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 2. Password Reset OTP Email ─────────────────────────────────────────────
export function buildPasswordResetOtpEmail(params: {
  name: string;
  email: string;
  otp: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const resetUrl = `${baseUrl}/reset-password?email=${encodeURIComponent(
    params.email
  )}&code=${encodeURIComponent(params.otp)}`;
  const subject = `${params.otp} is your BillYours password reset code`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.name)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      We received a request to reset the password for your BillYours login email (<strong style="color:#0f172a;">${escapeHtml(params.email)}</strong>). Use the 6-digit verification code below:
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;margin-bottom:18px;">
      <tr>
        <td align="center" style="padding:22px 16px;">
          <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.2px;color:#1d4ed8;">
            Your 6-Digit Reset Code
          </p>
          <p style="margin:0;font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:8px;color:#0f172a;">
            ${escapeHtml(params.otp)}
          </p>
          <p style="margin:8px 0 0 0;font-size:12px;color:#475569;">
            Valid for <strong>15 minutes</strong> &middot; Do not share this code with anyone
          </p>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 4px 0;font-size:13px;color:#64748b;">
      You can also click the button below to open the reset page with this code pre-filled. If you did not request a password reset, you can safely ignore this email.
    </p>
  `;

  const html = wrapEmailLayout({
    preheader: `Your BillYours password reset code is ${params.otp} (valid for 15 minutes).`,
    eyebrow: "Security Code",
    title: "Reset your password",
    bodyHtml,
    ctaLabel: "Reset Password Now",
    ctaUrl: resetUrl,
    footerReason: "You received this security code because a password reset was requested for your BillYours account.",
  });

  const text = [
    `Hi ${params.name},`,
    "",
    `Your BillYours password reset code is: ${params.otp}`,
    `This code expires in 15 minutes. Do not share it with anyone.`,
    "",
    `Reset your password here: ${resetUrl}`,
    "",
    `If you did not request this, you can safely ignore this email.`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 3. Password Changed Security Alert ──────────────────────────────────────
export function buildPasswordChangedEmail(params: {
  name: string;
  email: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const loginUrl = `${baseUrl}/login`;
  const changedAtLabel = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
  const subject = "Your BillYours password was updated";

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.name)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      This is a confirmation that the password for your BillYours login (<strong style="color:#0f172a;">${escapeHtml(params.email)}</strong>) was changed on <strong>${escapeHtml(changedAtLabel)} IST</strong>.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;color:#334155;">
          If you made this change, no further action is needed. If you did <strong>not</strong> change your password, please contact us immediately at <a href="mailto:team@billyours.in" style="color:#2563eb;font-weight:700;text-decoration:none;">team@billyours.in</a> or call <strong>7904561269</strong>.
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: "Security notice: your BillYours account password was recently updated.",
    eyebrow: "Security Alert",
    title: "Password updated successfully",
    bodyHtml,
    ctaLabel: "Sign In to BillYours",
    ctaUrl: loginUrl,
    footerReason: "Security notification sent for your BillYours account.",
  });

  const text = [
    `Hi ${params.name},`,
    "",
    `Your BillYours password for ${params.email} was updated on ${changedAtLabel} IST.`,
    `If this wasn't you, please contact team@billyours.in or call 7904561269 immediately.`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 4. Customer Invoice / Digital Receipt Email ─────────────────────────────
export function buildBillReceiptEmail(params: {
  businessName: string;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessGstin?: string | null;
  billNumber: string;
  completedAt: string;
  customerName: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: string;
  discountAmount: string;
  taxEnabled: boolean;
  taxLabel: string;
  taxAmount: string;
  grandTotal: string;
  shareUrl: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
}): { subject: string; html: string; text: string } {
  const subject = `Receipt ${params.billNumber} from ${params.businessName} (${formatInr(params.grandTotal)})`;

  const itemRowsHtml = params.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:600;">
          ${escapeHtml(item.name)}
        </td>
        <td align="center" style="padding:10px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;white-space:nowrap;">
          ${escapeHtml(item.quantity)} &times; ${escapeHtml(formatInr(item.unitPrice))}
        </td>
        <td align="right" style="padding:10px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:700;white-space:nowrap;">
          ${escapeHtml(formatInr(item.lineTotal))}
        </td>
      </tr>`
    )
    .join("");

  const discountNum = Number(params.discountAmount) || 0;
  const taxNum = Number(params.taxAmount) || 0;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong style="color:#0f172a;">${escapeHtml(params.customerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Thank you for your purchase at <strong style="color:#0f172a;">${escapeHtml(params.businessName)}</strong>. Here is a summary of your bill:
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:18px;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
            <tr>
              <td style="font-size:12px;color:#64748b;">Bill Number</td>
              <td align="right" style="font-size:13px;font-weight:700;color:#0f172a;font-family:'Courier New',Courier,monospace;">${escapeHtml(params.billNumber)}</td>
            </tr>
            <tr>
              <td style="padding-top:4px;font-size:12px;color:#64748b;">Date</td>
              <td align="right" style="padding-top:4px;font-size:13px;color:#334155;">${escapeHtml(params.completedAt)}</td>
            </tr>
            <tr>
              <td style="padding-top:4px;font-size:12px;color:#64748b;">Payment</td>
              <td align="right" style="padding-top:4px;font-size:13px;font-weight:600;color:#15803d;">${escapeHtml(params.paymentStatus)} via ${escapeHtml(params.paymentMethod)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;margin-bottom:14px;">
      <thead>
        <tr style="background-color:#f8fafc;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
          <th align="left" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Item</th>
          <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Qty &times; Rate</th>
          <th align="right" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
      </tbody>
    </table>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:#475569;">Subtotal</td>
              <td align="right" style="font-size:13px;color:#0f172a;">${escapeHtml(formatInr(params.subtotal))}</td>
            </tr>
            ${
              discountNum > 0
                ? `<tr>
                    <td style="padding-top:4px;font-size:13px;color:#15803d;">Discount</td>
                    <td align="right" style="padding-top:4px;font-size:13px;color:#15803d;">-${escapeHtml(formatInr(discountNum))}</td>
                  </tr>`
                : ""
            }
            ${
              params.taxEnabled && taxNum > 0
                ? `<tr>
                    <td style="padding-top:4px;font-size:13px;color:#475569;">${escapeHtml(params.taxLabel)}</td>
                    <td align="right" style="padding-top:4px;font-size:13px;color:#0f172a;">${escapeHtml(formatInr(taxNum))}</td>
                  </tr>`
                : ""
            }
            <tr>
              <td style="padding-top:10px;border-top:1px solid #bfdbfe;font-size:15px;font-weight:800;color:#0f172a;">Grand Total</td>
              <td align="right" style="padding-top:10px;border-top:1px solid #bfdbfe;font-size:18px;font-weight:800;color:#1d4ed8;">${escapeHtml(formatInr(params.grandTotal))}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    ${
      params.businessAddress || params.businessPhone || params.businessGstin
        ? `<p style="margin:16px 0 0 0;font-size:12px;color:#64748b;">
            <strong style="color:#334155;">${escapeHtml(params.businessName)}</strong>
            ${params.businessAddress ? ` &middot; ${escapeHtml(params.businessAddress)}` : ""}
            ${params.businessPhone ? ` &middot; Phone: ${escapeHtml(params.businessPhone)}` : ""}
            ${params.businessGstin ? ` &middot; GSTIN: ${escapeHtml(params.businessGstin)}` : ""}
          </p>`
        : ""
    }
  `;

  const html = wrapEmailLayout({
    preheader: `Bill ${params.billNumber} from ${params.businessName} — Total ${formatInr(params.grandTotal)}`,
    eyebrow: "Digital Receipt",
    title: `Bill ${params.billNumber}`,
    brandHeaderName: params.businessName,
    bodyHtml,
    ctaLabel: "View Full Digital Receipt",
    ctaUrl: params.shareUrl,
    footerReason: `Digital receipt sent by ${params.businessName} using BillYours.`,
  });

  const text = [
    `Receipt ${params.billNumber} from ${params.businessName}`,
    `Date: ${params.completedAt}`,
    `Customer: ${params.customerName}`,
    `Payment: ${params.paymentStatus} via ${params.paymentMethod}`,
    "",
    "Items:",
    ...params.items.map(
      (i) => `- ${i.name} (${i.quantity} x ${formatInr(i.unitPrice)}) = ${formatInr(i.lineTotal)}`
    ),
    "",
    `Subtotal: ${formatInr(params.subtotal)}`,
    ...(discountNum > 0 ? [`Discount: -${formatInr(discountNum)}`] : []),
    ...(params.taxEnabled && taxNum > 0 ? [`${params.taxLabel}: ${formatInr(taxNum)}`] : []),
    `Grand Total: ${formatInr(params.grandTotal)}`,
    "",
    `View full receipt online: ${params.shareUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 5. Subscription Payment Confirmation Email ──────────────────────────────
export function buildSubscriptionReceiptEmail(params: {
  ownerName: string;
  businessName: string;
  planName: string;
  amountInr: string;
  paymentMethod?: string | null;
  validUntilLabel: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const accountUrl = `${baseUrl}/app/settings#subscription`;
  const subject = `Payment received — ${params.planName} active for ${params.businessName}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.ownerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Thank you! Your payment for <strong style="color:#0f172a;">${escapeHtml(params.businessName)}</strong> is confirmed and your plan is active.
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
      <tr>
        <td style="padding:16px 18px;">
          <p style="margin:0 0 6px 0;font-size:14px;color:#065f46;"><strong>Plan:</strong> ${escapeHtml(params.planName)}</p>
          <p style="margin:0 0 6px 0;font-size:14px;color:#065f46;"><strong>Amount Paid:</strong> ${escapeHtml(params.amountInr)}</p>
          ${
            params.paymentMethod
              ? `<p style="margin:0 0 6px 0;font-size:14px;color:#065f46;"><strong>Method:</strong> ${escapeHtml(params.paymentMethod.toUpperCase())}</p>`
              : ""
          }
          <p style="margin:0;font-size:14px;color:#065f46;"><strong>Valid Until:</strong> ${escapeHtml(params.validUntilLabel)}</p>
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: `Payment of ${params.amountInr} confirmed for ${params.businessName} (${params.planName}).`,
    eyebrow: "Payment Receipt",
    title: "Your BillYours plan is active",
    bodyHtml,
    ctaLabel: "View Plan & Billing",
    ctaUrl: accountUrl,
    footerReason: `Payment confirmation for ${params.businessName} on BillYours.`,
  });

  const text = [
    `Hi ${params.ownerName},`,
    "",
    `Your BillYours payment for ${params.businessName} is confirmed.`,
    `- Plan: ${params.planName}`,
    `- Amount Paid: ${params.amountInr}`,
    ...(params.paymentMethod ? [`- Method: ${params.paymentMethod.toUpperCase()}`] : []),
    `- Valid Until: ${params.validUntilLabel}`,
    "",
    `Manage your plan: ${accountUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 6. Support Ticket Emails (User Confirmation + Admin Alert + Admin Reply)
export function buildSupportTicketUserEmail(params: {
  name: string;
  businessName: string;
  ticketCode: string;
  type: "ISSUE" | "SUGGESTION";
  subject: string;
  message: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const supportUrl = `${baseUrl}/app/settings?tab=support`;
  const kindLabel = params.type === "SUGGESTION" ? "Suggestion" : "Issue";
  const subject = `[${params.ticketCode}] We received your ${kindLabel.toLowerCase()}: ${params.subject}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.name)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Thank you for reaching out from <strong style="color:#0f172a;">${escapeHtml(params.businessName)}</strong>. Our team has received your ${kindLabel.toLowerCase()} and will review it shortly.
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;">
      <tr>
        <td style="padding:16px 18px;">
          <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:#2563eb;">${escapeHtml(params.ticketCode)} &middot; ${escapeHtml(kindLabel)}</p>
          <p style="margin:0 0 8px 0;font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(params.subject)}</p>
          <p style="margin:0;font-size:13px;color:#475569;white-space:pre-wrap;">${escapeHtml(params.message)}</p>
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: `Ticket ${params.ticketCode} received — ${params.subject}`,
    eyebrow: "Support Ticket",
    title: "We received your message",
    bodyHtml,
    ctaLabel: "View Ticket Status",
    ctaUrl: supportUrl,
    footerReason: `Confirmation for support ticket ${params.ticketCode} on BillYours.`,
  });

  const text = [
    `Hi ${params.name},`,
    "",
    `We received your ${kindLabel.toLowerCase()} (${params.ticketCode}) for ${params.businessName}.`,
    `Subject: ${params.subject}`,
    `Message: ${params.message}`,
    "",
    `View status: ${supportUrl}`,
  ].join("\n");

  return { subject, html, text };
}

export function buildSupportTicketAdminEmail(params: {
  ticketCode: string;
  type: "ISSUE" | "SUGGESTION";
  businessName: string;
  userName: string;
  userEmail: string;
  businessPhone?: string | null;
  subject: string;
  message: string;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const adminTicketsUrl = `${baseUrl}/admin/tickets`;
  const kindLabel = params.type === "SUGGESTION" ? "Suggestion" : "Issue";
  const subject = `[${params.ticketCode}] New ${kindLabel} from ${params.businessName}: ${params.subject}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">A business submitted a new <strong style="color:#0f172a;">${escapeHtml(kindLabel)}</strong> from their Account page:</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;color:#0f172a;">
          <p style="margin:0 0 4px 0;"><strong>Ticket:</strong> ${escapeHtml(params.ticketCode)} (${escapeHtml(kindLabel)})</p>
          <p style="margin:0 0 4px 0;"><strong>Business:</strong> ${escapeHtml(params.businessName)}</p>
          <p style="margin:0 0 4px 0;"><strong>User:</strong> ${escapeHtml(params.userName)} (${escapeHtml(params.userEmail)})</p>
          <p style="margin:0;"><strong>Phone:</strong> ${escapeHtml(params.businessPhone || "Not provided")}</p>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 6px 0;font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(params.subject)}</p>
    <p style="margin:0;font-size:14px;color:#334155;white-space:pre-wrap;">${escapeHtml(params.message)}</p>
  `;

  const html = wrapEmailLayout({
    preheader: `${params.businessName} submitted ${kindLabel} ${params.ticketCode}`,
    eyebrow: `Admin Alert · ${kindLabel}`,
    title: `${params.ticketCode}: ${params.subject}`,
    bodyHtml,
    ctaLabel: "Open in Admin Panel",
    ctaUrl: adminTicketsUrl,
    footerReason: "Internal BillYours Admin ticket notification.",
  });

  const text = [
    `New ${kindLabel} (${params.ticketCode})`,
    `Business: ${params.businessName}`,
    `User: ${params.userName} (${params.userEmail})`,
    `Phone: ${params.businessPhone || "Not provided"}`,
    "",
    `Subject: ${params.subject}`,
    params.message,
    "",
    `Review in Admin: ${adminTicketsUrl}`,
  ].join("\n");

  return { subject, html, text };
}

export function buildSupportTicketReplyEmail(params: {
  name: string;
  businessName: string;
  ticketCode: string;
  subject: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  adminNotes: string | null;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const supportUrl = `${baseUrl}/app/settings?tab=support`;
  const statusLabel =
    params.status === "RESOLVED"
      ? "Resolved"
      : params.status === "IN_PROGRESS"
      ? "In Progress"
      : "Open";
  const subject = `[${params.ticketCode}] Ticket update (${statusLabel}): ${params.subject}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi <strong style="color:#0f172a;">${escapeHtml(params.name)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Your BillYours support ticket <strong style="color:#0f172a;">${escapeHtml(params.ticketCode)}</strong> for <strong>${escapeHtml(params.businessName)}</strong> has been updated to <strong>${escapeHtml(statusLabel)}</strong>.
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;">
      <tr>
        <td style="padding:16px 18px;">
          <p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(params.subject)}</p>
          ${
            params.adminNotes
              ? `<p style="margin:0;font-size:14px;color:#1e293b;"><strong>Team Reply:</strong> ${escapeHtml(params.adminNotes)}</p>`
              : `<p style="margin:0;font-size:13px;color:#475569;">Status updated to <strong>${escapeHtml(statusLabel)}</strong>.</p>`
          }
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: `Ticket ${params.ticketCode} is now ${statusLabel}`,
    eyebrow: `Ticket ${statusLabel}`,
    title: `Update on ${params.ticketCode}`,
    bodyHtml,
    ctaLabel: "View Ticket in Account",
    ctaUrl: supportUrl,
    footerReason: `Ticket status update for ${params.ticketCode} on BillYours.`,
  });

  const text = [
    `Hi ${params.name},`,
    "",
    `Your ticket ${params.ticketCode} (${params.subject}) is now ${statusLabel}.`,
    ...(params.adminNotes ? [`Team Reply: ${params.adminNotes}`] : []),
    "",
    `View in Account: ${supportUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 7. Paid Setup Lead Notification (to Admin Team) ─────────────────────────
export function buildPaidSetupLeadAdminEmail(params: {
  plan: string;
  businessName: string;
  contactName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
}): { subject: string; html: string; text: string } {
  const baseUrl = getCanonicalBaseUrl() || CANONICAL_SITE_URL;
  const subject = `New ${params.plan} Setup Request — ${params.businessName} (${params.phone})`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Someone requested a <strong style="color:#0f172a;">${escapeHtml(params.plan)} Plan</strong> setup callback from the landing page:</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#faf7f0;border:1px solid #e2e8f0;border-radius:12px;">
      <tr>
        <td style="padding:16px 18px;font-size:14px;color:#0f172a;">
          <p style="margin:0 0 5px 0;"><strong>Business:</strong> ${escapeHtml(params.businessName)}</p>
          <p style="margin:0 0 5px 0;"><strong>Contact:</strong> ${escapeHtml(params.contactName)}</p>
          <p style="margin:0 0 5px 0;"><strong>Phone:</strong> ${escapeHtml(params.phone)}</p>
          <p style="margin:0 0 5px 0;"><strong>Email:</strong> ${escapeHtml(params.email || "Not provided")}</p>
          <p style="margin:0;"><strong>City:</strong> ${escapeHtml(params.city || "Not provided")}</p>
        </td>
      </tr>
    </table>
  `;

  const html = wrapEmailLayout({
    preheader: `${params.contactName} (${params.phone}) requested ${params.plan} setup`,
    eyebrow: "New Lead",
    title: `${params.plan} Setup Request`,
    bodyHtml,
    ctaLabel: "Open Admin Panel",
    ctaUrl: `${baseUrl}/admin`,
    footerReason: "Internal lead notification from billyours.in.",
  });

  const text = [
    `New ${params.plan} Setup Request`,
    `Business: ${params.businessName}`,
    `Contact: ${params.contactName}`,
    `Phone: ${params.phone}`,
    `Email: ${params.email || "Not provided"}`,
    `City: ${params.city || "Not provided"}`,
  ].join("\n");

  return { subject, html, text };
}
