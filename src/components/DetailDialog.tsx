"use client";
import { useEffect, useRef, type ReactNode } from "react";
import * as F from "@/lib/format";
import type { Subnet } from "@/lib/types";
import { PriceLadder } from "./PriceLadder";

function Row({ label, value }: { label: string; value: ReactNode }) {
  if (value == null || value === "—") return null;
  return (
    <div className="flex justify-between gap-2.5 border-b border-dashed border-line py-[5px] text-[13px]">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 text-right font-mono">{value}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold tracking-[.01em] text-muted">{title}</h3>
      <dl className="m-0">{children}</dl>
    </section>
  );
}

const toned = (v: number | null) => (v != null ? <span className={F.tone(v)}>{F.signed(v)}</span> : null);

export function DetailDialog({ subnet, onClose }: { subnet: Subnet | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (subnet && !d.open) {
      d.showModal();
      closeRef.current?.focus();
    }
    if (!subnet && d.open) d.close();
  }, [subnet]);

  const s = subnet;
  return (
    <dialog
      ref={ref}
      aria-labelledby="detail-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="max-h-[calc(100vh-40px)] w-[min(760px,calc(100vw-24px))] rounded-[14px] border border-line bg-panel p-0 text-ink"
    >
      {s && (
        <div className="px-4 pb-4 pt-4 sm:px-[22px] sm:pb-[18px] sm:pt-5">
          <header className="flex items-center gap-3.5">
            <span className="uid h-12 min-w-[48px] rounded-[10px] text-lg text-ink">{s.sn}</span>
            <div>
              <p className="m-0 text-[13px] text-muted">
                Subnet {s.sn}
                {s.registeredAt != null && ` · registered at block #${F.int(s.registeredAt)}`}
              </p>
              <h2 id="detail-title" className="m-0 font-mono text-[21px] font-semibold tracking-tight sm:text-[26px]">
                {F.mtau(s.price)} <small className="text-[13px] font-medium text-muted">mτ/α</small>
              </h2>
            </div>
            <button ref={closeRef} type="button" className="icon-btn ml-auto" aria-label="Close details" onClick={onClose}>
              ✕
            </button>
          </header>

          {s.flag && (
            <p className={`mt-3.5 rounded-lg border px-3 py-[9px] text-[13px] ${
              s.flag === "risk" ? "border-down/40 bg-down/10 text-down" : "border-line bg-panel2"
            }`}>
              {s.flagNote || (s.flag === "risk" ? "Deregistration risk" : "Takeover note")}
            </p>
          )}
          {s.underwater && <p className="mt-3.5 rounded-lg border border-line bg-panel2 px-3 py-[9px] text-[13px]">Marked underwater in the data.</p>}

          <PriceLadder s={s} />

          <div className="mt-5 grid gap-[18px] border-t border-line pt-4 md:grid-cols-3">
            <Group title="Pool">
              <Row label="τ in" value={F.taoExact(s.taoIn)} />
              <Row label="τ locked" value={F.taoExact(s.taoLocked)} />
              <Row label="τ dereg excess" value={F.taoExact(s.deregExcess)} />
              <Row label="α in" value={F.alpha(s.alphaIn)} />
              <Row label="α out" value={F.alpha(s.alphaOut)} />
              <Row label="α held" value={F.alpha(s.alphaHeld)} />
              <Row label="α protocol" value={F.alpha(s.alphaProtocol)} />
              <Row label="α burned" value={s.alphaBurned != null ? `${F.alpha(s.alphaBurned)} · ${F.pct(s.burnedPct)}` : null} />
              <Row label="αin:αheld" value={F.ratio(s.ratio)} />
              <Row label="low%" value={F.pct(s.lowPct)} />
              <Row label="liq ratio" value={F.pct(s.liqPct)} />
            </Group>
            <Group title="Yield in α">
              <Row label="Root prop" value={F.share(s.rootProp)} />
              <Row label="Day" value={F.pct(s.dpy, 3)} />
              <Row label="Week" value={F.pct(s.wpy, 2)} />
              <Row label="4 weeks" value={F.pct(s.fpy, 2)} />
              <Row label="Year" value={F.pct(s.apy)} />
            </Group>
            <Group title="4-week outlook">
              <Row label="Price drop 1d" value={F.pct(s.drop1d, 2)} />
              <Row label="Price drop 7d" value={F.pct(s.drop1w, 2)} />
              <Row label="Price drop 28d" value={F.pct(s.drop4w, 2)} />
              <Row label="4w yield" value={toned(s.net4w)} />
              <Row label="Miner burn" value={F.pct(s.minerBurn)} />
              <Row label="4w estimate" value={toned(s.est4w)} />
            </Group>
          </div>

          <details className="mt-[18px]">
            <summary className="cursor-pointer text-[13px] text-muted">Every field for this subnet</summary>
            <pre className="mt-2 max-h-60 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed">
              {JSON.stringify(s.raw, null, 2)}
            </pre>
          </details>
          <p className="mb-0 mt-3.5 text-[13px]">
            <a href={`https://taostats.io/subnets/${s.sn}`} target="_blank" rel="noopener">
              View subnet {s.sn} on taostats ↗
            </a>
          </p>
        </div>
      )}
    </dialog>
  );
}
