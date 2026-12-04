import { COLUMNS } from "@/lib/columns";

export function ColumnGuide() {
  return (
    <section id="columns" aria-labelledby="columns-title" className="mb-6 mt-12 scroll-mt-20 border-t border-line pt-6">
      <h2 id="columns-title" className="mb-1.5 mt-0 text-xl font-semibold">
        What each column means
      </h2>
      <p className="mb-4 mt-0 max-w-[760px] text-muted">
        The same figures as the{" "}
        <a href="https://dtaostats.io" target="_blank" rel="noopener">dtaostats.io</a>{" "}
        tokenomics table, read from its JSON. Figures refresh automatically from dtaostats.io every few minutes.
      </p>
      <ul className="m-0 grid list-none gap-px overflow-hidden rounded border border-line bg-line p-0 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
        {COLUMNS.map((c) => (
          <li key={c.key} className="bg-panel px-3.5 py-[9px]">
            <b className="font-mono text-[13px]">{c.label}</b>
            {c.unit && <span className="text-muted"> {c.unit}</span>}
            <p className="m-0 mt-[3px] text-[12.5px] text-muted">{c.tip}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
