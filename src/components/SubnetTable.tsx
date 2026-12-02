import { forView, sortValue } from "@/lib/columns";
import type { SortKey, SortState, Subnet, ViewId } from "@/lib/types";

interface Props {
  rows: Subnet[];
  view: ViewId;
  sort: SortState;
  onSort: (key: SortKey) => void;
  onOpen: (s: Subnet) => void;
}

export function sortRows(list: Subnet[], sort: SortState): Subnet[] {
  return [...list].sort((a, b) => {
    const x = sortValue(sort.key, a);
    const y = sortValue(sort.key, b);
    if (x == null && y == null) return a.sn - b.sn;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * sort.dir || a.sn - b.sn;
  });
}

const cellBase = "whitespace-nowrap border-b border-line px-3.5 py-[11px]";
const stickyCls = "sticky left-0 z-[1] bg-panel group-hover:bg-panel2";

export function SubnetTable({ rows, view, sort, onSort, onOpen }: Props) {
  const cols = forView(view);
  return (
    <div className="overflow-x-auto rounded border border-line bg-panel">
      <table className={`w-full border-collapse text-[13.5px] ${view === "a" ? "min-w-[2400px]" : "min-w-[1080px]"}`}>
        <thead>
          <tr>
            {cols.map((c) => {
              const on = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  title={c.tip}
                  aria-sort={on ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
                  className={`sticky top-0 border-b border-line bg-panel2 p-0 align-bottom text-[12.5px] font-semibold tracking-[.01em] ${
                    on ? "text-ink" : "text-muted"
                  } ${c.sticky ? "left-0 z-[2]" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className={`flex w-full gap-1 px-3.5 py-[11px] focus-visible:outline-offset-[-2px] ${c.left ? "justify-start text-left" : "justify-end text-right"}`}
                  >
                    <span className={`flex flex-col leading-tight ${c.left ? "items-start" : "items-end"}`}>
                      {c.label}
                      <small className="text-[11px] font-medium text-muted">{c.unit ?? "\u00a0"}</small>
                    </span>
                    <span aria-hidden="true" className="w-2.5 opacity-80">
                      {on ? (sort.dir > 0 ? "▲" : "▼") : ""}
                    </span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr
              key={s.sn}
              tabIndex={0}
              aria-label={`Subnet ${s.sn}, open details`}
              onClick={() => onOpen(s)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(s);
                }
              }}
              className="group cursor-pointer focus-visible:outline-offset-[-2px] [&:last-child>td]:border-b-0"
            >
              {cols.map((c) => (
                <td
                  key={c.key}
                  className={`${cellBase} font-mono tabular-nums group-hover:bg-panel2 ${c.left ? "text-left" : "text-right"} ${
                    c.sticky ? stickyCls : ""
                  } ${c.sticky && s.flag === "risk" ? "shadow-[inset_3px_0_0_var(--down)]" : ""} ${
                    c.key === "flag" ? "px-1.5 sm:px-3.5" : ""
                  }`}
                >
                  {c.cell(s)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
