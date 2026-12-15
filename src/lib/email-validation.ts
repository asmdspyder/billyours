/**
 * Strict, practical email validator for account registration and billing notifications.
 * Rejects missing domain/TLD, spaces, consecutive dots, and malformed local/domain parts.
 */
export function normalizeAndValidateEmail(raw: string): {
  valid: boolean;
  email: string;
  error?: string;
} {
  const email = raw.trim().toLowerCase();

  if (!email) {
    return { valid: false, email, error: "Please enter your email address." };
  }

  if (email.length > 254 || /\s/.test(email)) {
    return { valid: false, email, error: "Email address cannot contain spaces." };
  }

  const parts = email.split("@");
  if (parts.length !== 2) {
    return { valid: false, email, error: "Please enter a valid email address (e.g., name@business.com)." };
  }

  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return { valid: false, email, error: "Please enter a valid email username before '@'." };
  }

  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) {
    return { valid: false, email, error: "Email address contains unsupported characters." };
  }

  if (!domain || domain.length > 253 || domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) {
    return { valid: false, email, error: "Please enter a valid email domain (e.g., gmail.com)." };
  }

  const domainLabels = domain.split(".");
  if (domainLabels.length < 2) {
    return { valid: false, email, error: "Email domain must include a valid extension (e.g., .com, .in)." };
  }

  for (const label of domainLabels) {
    if (!label || label.length > 63 || !/^[a-z0-9-]+$/i.test(label) || label.startsWith("-") || label.endsWith("-")) {
      return { valid: false, email, error: "Please enter a valid email domain." };
    }
  }

  const tld = domainLabels[domainLabels.length - 1];
  if (!/^[a-z]{2,24}$/i.test(tld)) {
    return { valid: false, email, error: "Email must end with a valid domain extension (e.g., .com, .in)." };
  }

  return { valid: true, email };
}
