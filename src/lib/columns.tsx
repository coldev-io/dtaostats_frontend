// Every table column, its explanation (wording from dtaostats.io) and the views it belongs to.
import type { ReactNode } from "react";
import * as F from "./format";
import type { SortKey, Subnet, ViewId } from "./types";
import { FlagTag } from "@/components/FlagTag";

export interface Column {
  key: SortKey;
  label: string;
  unit?: string;
  tip: string;
  views: ViewId[];
  left?: boolean;
  sticky?: boolean;
  cell: (s: Subnet) => ReactNode;
}

const ALL: ViewId[] = ["o", "l", "y", "a"];
const toned = (v: number | null, text: string, cls: string) => <span className={cls}>{text}</span>;

export const COLUMNS: Column[] = [
  { key: "sn", label: "SN", tip: "Subnet number", views: ALL, left: true, sticky: true,
    cell: (s) => <span className="uid">{s.sn}</span> },
  { key: "flag", label: "Status", tip: "Deregistration risk or takeover note from dtaostats.io; underwater as marked in the data", views: ALL, left: true,
    cell: (s) => <FlagTag s={s} /> },
  { key: "price", label: "tr.price", unit: "mτ/α", tip: "Current price: alpha_sqrt", views: ALL, cell: (s) => F.mtau(s.price) },
  { key: "movingPrice", label: "m.price", unit: "mτ/α", tip: "Moving average price used for dereg order", views: ["o", "a"], cell: (s) => F.mtau(s.movingPrice) },
  { key: "lowPrice", label: "low price", unit: "mτ/α", tip: "Lowest price: τ_locked/(α_in+α_held) - the price when all holders dump their α", views: ["l", "a"], cell: (s) => F.mtau(s.lowPrice) },
  { key: "lowPct", label: "low%", tip: "Lowest price as percentage of current price - the maximum price drop on full dump of α held", views: ["o", "l", "a"], cell: (s) => F.pct(s.lowPct) },
  { key: "eqPrice", label: "eqpr", unit: "mτ/α", tip: "Price at equilibrium", views: ["l", "a"], cell: (s) => F.mtau(s.eqPrice) },
  { key: "taoIn", label: "τ in", tip: "τ in the LP", views: ["o", "l", "a"], cell: (s) => F.tao(s.taoIn) },
  { key: "alphaIn", label: "α in", tip: "α in the LP", views: ["l", "a"], cell: (s) => F.compact(s.alphaIn) },
  { key: "alphaHeld", label: "α held", tip: "α held by holders; equal to α_out-α_burned, includes protocol alpha", views: ["l", "a"], cell: (s) => F.compact(s.alphaHeld) },
  { key: "alphaBurned", label: "α burned", tip: "The amount of α burned (SubnetAlphaOut minus sum(holdings))", views: ["l", "a"], cell: (s) => F.compact(s.alphaBurned) },
  { key: "burnedPct", label: "burn%", tip: "The amount of α burned as percentage of α out", views: ["l", "a"], cell: (s) => F.pct(s.burnedPct) },
  { key: "ratio", label: "αin:αheld", tip: "The ratio between α in and α held", views: ["l", "a"], cell: (s) => F.ratio(s.ratio) },
  { key: "taoLocked", label: "τ locked", tip: "The amount of τ locked in the pool; what remains in the LP if all holders sell their α", views: ["o", "l", "a"], cell: (s) => F.tao(s.taoLocked) },
  { key: "deregExcess", label: "τ dereg excess", tip: "Dereg excess in τ", views: ["l", "a"], cell: (s) => F.tao(s.deregExcess) },
  { key: "liqPrice", label: "liq price", unit: "mτ/α", tip: "Liquidation price; τ in the pool divided by α held, the price holders get if the subnet would be dissolved", views: ["l", "a"], cell: (s) => F.mtau(s.liqPrice) },
  { key: "liqPct", label: "liq ratio", tip: "Liquidation price : current price", views: ["o", "l", "a"], cell: (s) => F.pct(s.liqPct) },
  { key: "rootProp", label: "root prop", tip: "Root proportion for this subnet", views: ["o", "y", "a"], cell: (s) => F.share(s.rootProp) },
  { key: "dpy", label: "DPY", tip: "Daily percentage yield in α; ignores α depreciation due to root sell pressure", views: ["y", "a"], cell: (s) => F.pct(s.dpy, 2) },
  { key: "wpy", label: "WPY", tip: "Weekly percentage yield in α; ignores α depreciation due to root sell pressure", views: ["y", "a"], cell: (s) => F.pct(s.wpy) },
  { key: "fpy", label: "FPY", tip: "4-weekly percentage yield in α; ignores α depreciation due to root sell pressure", views: ["y", "a"], cell: (s) => F.pct(s.fpy) },
  { key: "apy", label: "APY", tip: "Annual percentage yield in α; ignores α depreciation due to root sell pressure", views: ["o", "y", "a"], cell: (s) => F.pct(s.apy) },
  { key: "drop1d", label: "drop 1d", tip: "Simulated price drop due to root selling in 1 day", views: ["y", "a"], cell: (s) => toned(s.drop1d, F.pct(s.drop1d, 2), F.dropTone(s.drop1d)) },
  { key: "drop1w", label: "drop 7d", tip: "Simulated price drop due to root selling in 7 days", views: ["y", "a"], cell: (s) => toned(s.drop1w, F.pct(s.drop1w, 2), F.dropTone(s.drop1w)) },
  { key: "drop4w", label: "drop 28d", tip: "Simulated price drop due to root selling in 28 days", views: ["y", "a"], cell: (s) => toned(s.drop4w, F.pct(s.drop4w, 2), F.dropTone(s.drop4w)) },
  { key: "net4w", label: "4w yld", tip: "Combined result of 4 week yield and price drop, excludes other sell pressure", views: ["y", "a"], cell: (s) => toned(s.net4w, F.signed(s.net4w), F.tone(s.net4w)) },
  { key: "minerBurn", label: "miner burn%", tip: "Miner burn %", views: ["y", "a"], cell: (s) => F.pct(s.minerBurn) },
  { key: "est4w", label: "4w est", tip: "Combined result of 4 week yield, price drop, including miner sell pressure (assuming miners sell all their earnings)", views: ["o", "y", "a"], cell: (s) => toned(s.est4w, F.signed(s.est4w), F.tone(s.est4w)) },
];

export const VIEWS: { id: ViewId; label: string; short?: string }[] = [
  { id: "o", label: "Overview" },
  { id: "l", label: "Liquidity" },
  { id: "y", label: "Yield" },
  { id: "a", label: "All columns", short: "All" },
];

export const forView = (id: ViewId) => COLUMNS.filter((c) => c.views.includes(id));

export function sortValue(key: SortKey, s: Subnet): number | null {
  if (key === "flag") return s.flag === "risk" ? 3 : s.flag === "takeover" ? 2 : s.underwater ? 1 : 0;
  return s[key];
}
