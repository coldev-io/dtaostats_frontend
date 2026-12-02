import * as F from "@/lib/format";
import type { Subnet } from "@/lib/types";

/** The subnet's price levels side by side, current price highlighted. */
export function PriceLadder({ s }: { s: Subnet }) {
  const levels: [string, number | null, string][] = [
    ["Low price", s.lowPrice, "if all holders dump their α"],
    ["Liquidation", s.liqPrice, "if the subnet is dissolved"],
    ["Current", s.price, "trading price"],
    ["Moving avg", s.movingPrice, "used for dereg order"],
    ["Equilibrium", s.eqPrice, "price at equilibrium"],
  ];
  const pts = levels.filter((p): p is [string, number, string] => p[1] != null);
  if (pts.length < 2) return null;
  const max = Math.max(...pts.map((p) => p[1])) || 1;

  return (
    <section aria-label="Price levels" className="mt-[18px]">
      <h3 className="mb-2 text-[13px] font-semibold tracking-[.01em] text-muted">
        Price levels <small>mτ/α</small>
      </h3>
      {pts.map(([label, v, note]) => {
        const now = label === "Current";
        return (
          <div key={label} className="grid grid-cols-[110px_1fr_72px] items-center gap-2 py-[5px] sm:grid-cols-[170px_1fr_90px] sm:gap-3">
            <span className="text-[13px] font-medium">
              {label}
              <small className="block text-[11px] font-normal text-muted">{note}</small>
            </span>
            <span className="h-2 overflow-hidden rounded bg-panel2">
              <i
                className={`block h-full rounded ${now ? "bg-accent" : "bg-muted/55"}`}
                style={{ width: `${Math.max(2, (v / max) * 100)}%` }}
              />
            </span>
            <span className={`text-right font-mono text-[13px] ${now ? "font-semibold text-accent" : "font-medium"}`}>{F.mtau(v)}</span>
          </div>
        );
      })}
    </section>
  );
}
