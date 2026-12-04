import type { Subnet } from "@/lib/types";

const base = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 font-sans text-[11px] font-semibold tracking-wide";

export function FlagTag({ s }: { s: Subnet }) {
  if (s.flag === "risk")
    return (
      <span title={s.flagNote} className={`${base} border-down/45 bg-down/10 text-down`}>
        Dereg risk
      </span>
    );
  if (s.flag === "takeover")
    return (
      <span title={s.flagNote} className={`${base} border-line bg-panel2 text-ink`}>
        Takeover
      </span>
    );
  if (s.underwater)
    return (
      <span title="Marked underwater in the data" className={`${base} border-dashed border-line text-muted`}>
        Underwater
      </span>
    );
  return null;
}
