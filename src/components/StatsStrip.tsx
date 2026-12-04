import * as F from "@/lib/format";
import type { Network } from "@/lib/types";

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="m-0 bg-panel px-4 py-3.5">
      <dt className="text-[12.5px] font-semibold tracking-[.01em] text-muted">{label}</dt>
      <dd className="m-0 mt-1 font-mono text-[17px] font-semibold tracking-tight md:text-xl">{value}</dd>
      {note && <small className="mt-0.5 block text-xs text-muted">{note}</small>}
    </div>
  );
}

const perBlock = (v: number | null) => (v != null ? `${v.toFixed(3)} τ` : "—");

export function StatsStrip({ net }: { net: Network }) {
  const lockedShare = net.taoInTotal ? (net.taoLockedTotal / net.taoInTotal) * 100 : null;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="τ in pools" value={F.compact(net.taoInTotal)} note={`across ${net.count} subnets`} />
      <Stat label="τ locked" value={F.compact(net.taoLockedTotal)} note={lockedShare != null ? `${lockedShare.toFixed(1)}% of pool τ` : undefined} />
      <Stat label="Emission" value={perBlock(net.emission)} note="per block" />
      <Stat label="Root selling" value={perBlock(net.rootSelling)} note="per block" />
      <Stat label="Burned as α" value={perBlock(net.burned)} note="per block" />
      <Stat label="Dereg risk" value={String(net.risk)} note={`${net.underwater} underwater`} />
    </dl>
  );
}
