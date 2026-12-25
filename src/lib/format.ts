/** Pure display helpers (no data). */

export function inr(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function monthLabel(iso: string) {
  // Web bills use `YYYY-MM`, readings use `YYYY-MM-01`. Accept both.
  const normalized = /^\d{4}-\d{2}$/.test(iso) ? `${iso}-01` : iso;
  return new Date(normalized).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function monthShort(iso: string) {
  const normalized = /^\d{4}-\d{2}$/.test(iso) ? `${iso}-01` : iso;
  return new Date(normalized).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export function formatDate(iso: string) {
  const normalized = /^\d{4}-\d{2}$/.test(iso) ? `${iso}-01` : iso;
  return new Date(normalized).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** First-of-month ISO date key used by readings (`YYYY-MM-01`). */
export function currentMonthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** Web `bills.month` format (`YYYY-MM`). Matches web `billMonth = key.slice(0, 7)`. */
export function billMonthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** `YYYY-MM-01` → `YYYY-MM` (web bill month). Pass-through if already `YYYY-MM`. */
export function toBillMonth(monthKey: string) {
  return monthKey.length >= 7 ? monthKey.slice(0, 7) : monthKey;
}

/** Previous month's reading key (`YYYY-MM-01`). Mirrors web `prevMonthKey`. */
export function prevMonthKey(currentKey: string) {
  const [y, m] = currentKey.split("-").map(Number);
  const d = new Date(y, m - 1 - 1, 1);
  return currentMonthKey(d);
}

/** Round to 2 decimals like web `parseFloat(Number(v).toFixed(2))`. */
export function round2(value: number) {
  return parseFloat(Number(value).toFixed(2));
}

export function formatPhoneDisplay(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phone;
}

export function planFeatureList(features: unknown): string[] {
  if (Array.isArray(features)) return features.map(String);
  return [];
}
