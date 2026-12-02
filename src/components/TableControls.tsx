import { Fragment } from "react";
import { VIEWS } from "@/lib/columns";
import type { FilterId, Network, ViewId } from "@/lib/types";

interface Props {
  net: Network;
  view: ViewId;
  setView: (v: ViewId) => void;
  filter: FilterId;
  setFilter: (f: FilterId) => void;
  query: string;
  setQuery: (q: string) => void;
  shown: number;
}

interface PaginationProps {
  page: number;
  pageCount: number;
  first: number;
  last: number;
  total: number;
  setPage: (page: number) => void;
}

const pageButton = "h-9 rounded-lg border border-line bg-panel px-3 text-ink enabled:hover:bg-panel2 disabled:opacity-50";

export function SubnetPagination({ page, pageCount, first, last, total, setPage }: PaginationProps) {
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, pageCount].filter((number) => number >= 1 && number <= pageCount))];

  return (
    <nav aria-label="Subnet pagination" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
      <span role="status">Showing {first}–{last} of {total} matching subnets</span>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={pageButton} disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        {pageNumbers.map((pageNumber, index) => {
          const isCurrent = pageNumber === page;
          return (
            <Fragment key={pageNumber}>
              {index > 0 && pageNumber - pageNumbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
              <button
                type="button"
                aria-label={`Page ${pageNumber}`}
                aria-current={isCurrent ? "page" : undefined}
                className={`h-9 min-w-9 rounded-lg border px-2 tabular-nums ${
                  isCurrent ? "border-accent bg-accent font-semibold text-accent-ink" : "border-line bg-panel text-ink hover:bg-panel2"
                }`}
                onClick={() => setPage(pageNumber)}
              >
                {pageNumber}
              </button>
            </Fragment>
          );
        })}
        <button type="button" className={pageButton} disabled={page === pageCount} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
}

export function ViewTabs({ view, setView }: Pick<Props, "view" | "setView">) {
  return (
    <div role="tablist" aria-label="Table view" className="inline-flex w-full gap-0.5 rounded-[10px] border border-line bg-panel p-[3px] md:w-auto">
      {VIEWS.map((v) => {
        const on = v.id === view;
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => setView(v.id)}
            className={`h-[34px] flex-1 rounded-[7px] px-1.5 text-[13px] md:flex-none md:px-3.5 ${
              on ? "bg-accent font-semibold text-accent-ink" : "font-medium text-muted hover:text-ink"
            }`}
          >
            {v.short ? (
              <>
                <span className="md:hidden">{v.short}</span>
                <span className="hidden md:inline">{v.label}</span>
              </>
            ) : (
              v.label
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Toolbar({ net, filter, setFilter, query, setQuery, shown }: Omit<Props, "view" | "setView">) {
  const chips: { id: FilterId; label: string; n?: number }[] = [
    { id: "all", label: "All" },
    { id: "risk", label: "Dereg risk", n: net.risk },
    { id: "takeover", label: "Takeover", n: net.takeover },
    { id: "underwater", label: "Underwater", n: net.underwater },
    { id: "clear", label: "No flags" },
  ];
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <div className="w-full md:w-auto md:max-w-[380px] md:flex-[1_1_260px]">
        <label htmlFor="search" className="sr-only">
          Find a subnet by number
        </label>
        <input
          id="search"
          name="search"
          type="search"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Find subnet number, e.g. 64"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 w-full rounded-lg border border-line bg-panel px-3.5 text-sm text-ink outline-none placeholder:text-muted focus:border-accent focus:ring-[3px] focus:ring-accent/25"
        />
      </div>
      <div role="group" aria-label="Filter subnets" className="no-scrollbar flex w-full gap-1.5 overflow-x-auto pb-0.5 md:w-auto">
        {chips.map((c) => {
          const on = c.id === filter;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(c.id)}
              className={`h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${
                on ? "border-muted bg-panel2 text-ink" : "border-line text-muted hover:text-ink"
              }`}
            >
              {c.label}
              {c.n != null && <span className="ml-1 font-mono text-[11px] opacity-80">{c.n}</span>}
            </button>
          );
        })}
      </div>
      <span className="w-full text-[13px] text-muted md:ml-auto md:w-auto">
        {shown} of {net.count} subnets
      </span>
    </div>
  );
}
