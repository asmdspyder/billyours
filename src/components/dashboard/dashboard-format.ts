/** Formatting and trend helpers shared by the dashboard widgets. */

const inrFormat = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integerFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export const formatCurrency = (value: number) => `₹${inrFormat.format(value)}`;

export const formatInteger = (value: number) => integerFormat.format(value);

function trimDecimal(value: number): string {
  return value.toFixed(1).replace(/\.0$/, "");
}

/**
 * Short currency for chart axes: ₹950, ₹1.2k, ₹3.4L, ₹1.2Cr.
 * Hand-rolled (not Intl compact notation) so server and browser output always match.
 */
export function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e7) return `₹${trimDecimal(value / 1e7)}Cr`;
  if (abs >= 1e5) return `₹${trimDecimal(value / 1e5)}L`;
  if (abs >= 1e3) return `₹${trimDecimal(value / 1e3)}k`;
  return `₹${Math.round(value)}`;
}

export type TrendDirection = "up" | "down" | "flat";

export interface Trend {
  text: string;
  direction: TrendDirection;
}

/** Percentage change from `previous` to `current`, with sensible wording for empty periods. */
export function getTrend(current: number, previous: number): Trend {
  if (previous === 0) {
    return current === 0 ? { text: "No change", direction: "flat" } : { text: "New", direction: "up" };
  }
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.05) return { text: "0.0%", direction: "flat" };
  return { text: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`, direction: pct > 0 ? "up" : "down" };
}

/** Initials for an avatar, e.g. "Asha Rao" → "AR"; falls back to "WG" (walk-in guest). */
export function getInitials(name: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "WG";
  return words
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
}
