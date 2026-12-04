import * as F from "@/lib/format";
import type { NumericKey, SortState, Subnet } from "@/lib/types";

interface List {
  title: string;
  key: NumericKey;
  note: string;
  fmt: (v: number | null) => string;
  tone: (v: number | null) => string;
}

const LISTS: List[] = [
  { title: "Best 4-week estimate", key: "est4w", note: "Yield after simulated root-selling and miner sell pressure", fmt: F.signed, tone: F.tone },
  { title: "Highest APY", key: "apy", note: "Annual α yield; ignores price depreciation", fmt: (v) => F.pct(v), tone: () => "" },
  { title: "Deepest pools", key: "taoIn", note: "Most τ in the liquidity pool", fmt: F.tao, tone: () => "" },
];

interface Props {
  subnets: Subnet[];
  onOpen: (s: Subnet) => void;
  onSort: (s: SortState) => void;
}

export function Highlights({ subnets, onOpen, onSort }: Props) {
  return (
    <section id="highlights" aria-label="Highlights" className="mt-5 scroll-mt-20">
      <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-1.5 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
        {LISTS.map((l) => {
          const top = subnets
            .filter((s) => s[l.key] != null)
            .sort((a, b) => (b[l.key] as number) - (a[l.key] as number))
            .slice(0, 5);
          return (
            <article key={l.key} className="card w-[82%] shrink-0 snap-start px-4 pb-2.5 pt-3.5 sm:w-[46%] lg:w-auto">
              <header className="flex items-baseline justify-between gap-2">
                <h3 className="m-0 text-[15px] font-semibold">{l.title}</h3>
                <button
                  type="button"
                  className="p-1 text-[13px] font-medium text-accent hover:underline"
                  onClick={() => {
                    onSort({ key: l.key, dir: -1 });
                    document.getElementById("subnets")?.scrollIntoView();
                  }}
                >
                  Sort table
                </button>
              </header>
              <p className="mb-2 mt-0.5 text-xs text-muted">{l.note}</p>
              <ol className="m-0 list-none p-0">
                {top.map((s) => (
                  <li key={s.sn}>
                    <button
                      type="button"
                      onClick={() => onOpen(s)}
                      className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-1.5 py-[7px] text-left font-mono text-[13px] hover:bg-panel2"
                    >
                      <span className="uid min-w-[40px]">{s.sn}</span>
                      <span>
                        {F.mtau(s.price)} <small className="text-[11px] text-muted">mτ/α</small>
                      </span>
                      <span className={`font-semibold ${l.tone(s[l.key])}`}>{l.fmt(s[l.key])}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </article>
          );
        })}
      </div>
    </section>
  );
}
