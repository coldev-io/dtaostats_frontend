// Number and text formatting shared by every view.
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const fixed = (v: number, d: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function compact(v: number | null, digits = 1): string {
  if (!isNum(v)) return "—";
  const a = Math.abs(v);
  const units: [number, string][] = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [n, u] of units) if (a >= n) return fixed(v / n, digits) + u;
  return fixed(v, a < 10 ? 2 : 1);
}

/** Prices are shown in milli-tao per alpha, as on dtaostats.io. */
export function mtau(v: number | null): string {
  if (!isNum(v)) return "—";
  const m = v * 1000;
  return fixed(m, Math.abs(m) < 1 ? 4 : 3);
}

export const tao = (v: number | null) => (isNum(v) ? "τ" + compact(v) : "—");
export const taoExact = (v: number | null) => (isNum(v) ? "τ" + fixed(v, Math.abs(v) < 100 ? 3 : 1) : "—");
export const alpha = (v: number | null) => (isNum(v) ? compact(v) + " α" : "—");
export const pct = (v: number | null, d = 1) => (isNum(v) ? fixed(v, d) + "%" : "—");
export const signed = (v: number | null, d = 2) =>
  isNum(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + fixed(Math.abs(v), d) + "%" : "—";
export const share = (v: number | null) => (isNum(v) ? fixed(v * 100, 1) + "%" : "—");
export const ratio = (v: number | null) => (isNum(v) ? fixed(v, 2) : "—");
export const int = (v: number | null) => (isNum(v) ? Math.round(v).toLocaleString("en-US") : "—");

/** Text colour class for a gain (green) or loss (red). */
export const tone = (v: number | null) => (!isNum(v) || v === 0 ? "" : v > 0 ? "text-up" : "text-down");
/** For a price drop, a positive number is bad. */
export const dropTone = (v: number | null) => (!isNum(v) || v === 0 ? "" : v > 0 ? "text-down" : "text-up");

export function when(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function ago(d: Date | null): string {
  if (!d) return "";
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 0) return "";
  if (s < 90) return "just now";
  if (s < 5400) return Math.round(s / 60) + " min ago";
  if (s < 129600) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " days ago";
}
