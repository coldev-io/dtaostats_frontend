// Reads the dtaostats data served at /api/stats (or the raw dtaostats.io JSON) into one typed shape.
import type { Dataset, Network, Subnet } from "./types";

type Raw = Record<string, unknown>;

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const pick = (o: Raw, ...keys: string[]): number | null => {
  for (const k of keys) {
    const n = num(o[k]);
    if (n != null) return n;
  }
  return null;
};

function subnet(o: Raw, fallbackSn: number): Subnet {
  const s: Subnet = {
    sn: num(o.sn ?? o.netuid) ?? fallbackSn,
    registeredAt: pick(o, "registered_at"),
    price: pick(o, "price", "trading_price"),
    movingPrice: pick(o, "moving_price"),
    lowPrice: pick(o, "low_price"),
    lowPct: pick(o, "low_price/price%"),
    eqPrice: pick(o, "eq_price"),
    taoIn: pick(o, "tao_in"),
    alphaIn: pick(o, "alpha_in"),
    alphaOut: pick(o, "alpha_out"),
    alphaHeld: pick(o, "alpha_held"),
    alphaProtocol: pick(o, "alpha_protocol"),
    alphaBurned: pick(o, "alpha_burned"),
    burnedPct: pick(o, "alpha_burned%"),
    ratio: pick(o, "alpha_in/alpha_held", "alpha_ratio"),
    taoLocked: pick(o, "tao_locked"),
    deregExcess: pick(o, "tao_dereg_excess"),
    liqPrice: pick(o, "liq_price"),
    liqPct: pick(o, "liq_price/price%"),
    rootProp: pick(o, "root_prop"),
    dpy: pick(o, "yield_per_day%"),
    wpy: pick(o, "yield_per_week%"),
    fpy: pick(o, "yield_per_4week%"),
    apy: pick(o, "yield_per_year%"),
    drop1d: pick(o, "price_drop_one_day%"),
    drop1w: pick(o, "price_drop_one_week%"),
    drop4w: pick(o, "price_drop_four_weeks%"),
    net4w: pick(o, "net_yield_per_4week%"),
    minerBurn: pick(o, "miner_burn"),
    est4w: pick(o, "est_yield_per_4week%", "yield_4wpct"),
    underwater: o.underwater === true || o.underwater === "True" || o.underwater === "true",
    flag: o.dereg_flag === "risk" || o.dereg_flag === "takeover" ? o.dereg_flag : null,
    flagNote: typeof o.dereg_note === "string" ? o.dereg_note : "",
    raw: o,
  };
  // Fill in what the published dtaostats formulas allow when a field is missing.
  if (s.alphaHeld == null && s.alphaOut != null && s.alphaBurned != null) s.alphaHeld = s.alphaOut - s.alphaBurned;
  if (s.ratio == null && s.alphaIn != null && s.alphaHeld) s.ratio = s.alphaIn / s.alphaHeld;
  if (s.burnedPct == null && s.alphaBurned != null && s.alphaOut) s.burnedPct = (s.alphaBurned / s.alphaOut) * 100;
  if (s.liqPrice == null && s.taoIn != null && s.alphaHeld) s.liqPrice = s.taoIn / s.alphaHeld;
  if (s.lowPrice == null && s.taoLocked != null && s.alphaIn != null && s.alphaHeld != null)
    s.lowPrice = s.taoLocked / (s.alphaIn + s.alphaHeld);
  if (s.lowPct == null && s.lowPrice != null && s.price) s.lowPct = (s.lowPrice / s.price) * 100;
  if (s.liqPct == null && s.liqPrice != null && s.price) s.liqPct = (s.liqPrice / s.price) * 100;
  return s;
}

function rows(data: unknown): Subnet[] {
  if (Array.isArray(data)) return data.map((o, i) => subnet(o as Raw, i));
  const d = data as Raw;
  if (Array.isArray(d.subnets)) return (d.subnets as Raw[]).map((o, i) => subnet(o, i));
  return Object.keys(d)
    .filter((k) => /^sn\d+$/.test(k))
    .map((k) => subnet(d[k] as Raw, Number(k.slice(2))));
}

export function parse(data: unknown): Dataset {
  if (!data || typeof data !== "object") throw new Error("not an object");
  const subnets = rows(data).filter((s) => s.price != null || s.taoIn != null);
  if (!subnets.length) throw new Error("no subnets");
  const d = data as Raw;
  const n = (d.network as Raw) || {};
  const t = d.time ?? d.updated_at ?? null;
  let time: Date | null = typeof t === "number" ? new Date(t < 1e12 ? t * 1000 : t) : t ? new Date(String(t)) : null;
  if (time && Number.isNaN(time.getTime())) time = null;
  const sum = (k: "taoIn" | "taoLocked") => subnets.reduce((a, s) => a + (s[k] ?? 0), 0);
  const network: Network = {
    time,
    block: num(d.block),
    emission: num(n.emission_per_block),
    rootSelling: num(n.root_selling_per_block),
    burned: num(n.burned_per_block),
    lockedIncrease: num(n.locked_increase_per_block),
    taoInTotal: sum("taoIn"),
    taoLockedTotal: sum("taoLocked"),
    count: subnets.length,
    risk: subnets.filter((s) => s.flag === "risk").length,
    takeover: subnets.filter((s) => s.flag === "takeover").length,
    underwater: subnets.filter((s) => s.underwater).length,
    live: d.served === "live",
  };
  return { network, subnets };
}
