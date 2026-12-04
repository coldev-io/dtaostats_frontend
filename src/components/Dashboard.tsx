"use client";
import { useMemo, useState } from "react";
import { forView } from "@/lib/columns";
import * as F from "@/lib/format";
import type { Dataset, FilterId, SortKey, SortState, Subnet, ViewId } from "@/lib/types";
import { DetailDialog } from "./DetailDialog";
import { Highlights } from "./Highlights";
import { StatsStrip } from "./StatsStrip";
import { SubnetTable, sortRows } from "./SubnetTable";
import { SubnetPagination, Toolbar, ViewTabs } from "./TableControls";

const SUBNETS_PER_PAGE = 10;

function matches(s: Subnet, filter: FilterId, query: string) {
  if (filter === "risk" && s.flag !== "risk") return false;
  if (filter === "takeover" && s.flag !== "takeover") return false;
  if (filter === "underwater" && !s.underwater) return false;
  if (filter === "clear" && (s.flag || s.underwater)) return false;
  const q = query.trim().replace(/^sn/i, "");
  return !q || String(s.sn).startsWith(q);
}

export function Dashboard({ data }: { data: Dataset }) {
  const { network: net, subnets } = data;
  const [view, setViewState] = useState<ViewId>("o");
  const [sort, setSortState] = useState<SortState>({ key: "price", dir: -1 });
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Subnet | null>(null);

  const rows = useMemo(
    () => sortRows(subnets.filter((s) => matches(s, filter, query)), sort),
    [subnets, filter, query, sort],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / SUBNETS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * SUBNETS_PER_PAGE;
  const pageRows = rows.slice(start, start + SUBNETS_PER_PAGE);

  function setView(v: ViewId) {
    setViewState(v);
    if (!forView(v).some((c) => c.key === sort.key)) {
      setSortState({ key: "price", dir: -1 });
      setPage(1);
    }
  }
  function sortBy(key: SortKey) {
    setSortState((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "sn" ? 1 : -1 }));
    setPage(1);
  }
  function sortFromHighlight(next: SortState) {
    setSortState(next);
    setPage(1);
    if (!forView(view).some((c) => c.key === next.key)) setViewState("a");
  }

  return (
    <>
      <section aria-labelledby="overview-title" className="pt-7">
        <p className="eyebrow mb-1">Bittensor dTAO tokenomics</p>
        <h1 id="overview-title" className="m-0 text-[23px] font-bold tracking-tight md:text-[30px]">
          Every subnet&apos;s pool, price floor and yield
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          {net.block != null && (
            <>
              Block <b className="font-mono font-semibold text-ink">#{net.block.toLocaleString("en-US")}</b>
            </>
          )}
          {net.time && (
            <> · {F.when(net.time)} <span>({F.ago(net.time)})</span></>
          )}{" "}
          <span className="whitespace-nowrap">
            · source: <a href="https://dtaostats.io" target="_blank" rel="noopener">dtaostats.io</a>
          </span>
        </p>
        <StatsStrip net={net} />
      </section>

      <Highlights subnets={subnets} onOpen={setOpen} onSort={sortFromHighlight} />

      <section id="subnets" aria-labelledby="subnets-title" className="mt-6 scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="subnets-title" className="m-0 text-xl font-semibold tracking-tight">
            Subnets
          </h2>
          <ViewTabs view={view} setView={setView} />
        </div>
        <Toolbar
          net={net}
          filter={filter}
          setFilter={(next) => {
            setFilter(next);
            setPage(1);
          }}
          query={query}
          setQuery={(next) => {
            setQuery(next);
            setPage(1);
          }}
          shown={rows.length}
        />
        <p className="mb-2.5 mt-0 text-[12.5px] text-muted">
          Prices are in mτ/α (thousandths of τ per α). Hover a column name for its meaning; choose a row for the full breakdown.
        </p>
        <SubnetTable rows={pageRows} view={view} sort={sort} onSort={sortBy} onOpen={setOpen} />
        {rows.length === 0 && <p className="p-7 text-center text-muted">No subnets match that number or filter.</p>}
        {pageCount > 1 && (
          <SubnetPagination
            page={currentPage}
            pageCount={pageCount}
            first={start + 1}
            last={start + pageRows.length}
            total={rows.length}
            setPage={setPage}
          />
        )}
      </section>

      <DetailDialog subnet={open} onClose={() => setOpen(null)} />
    </>
  );
}
