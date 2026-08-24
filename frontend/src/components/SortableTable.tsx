// 헤더 클릭 정렬 테이블 — 기존 data-table 동작 이식
import type { ReactNode } from "react"
import { cn } from "#/lib/utils"
import type { SortState } from "#/lib/report"

export interface Column<T> {
  key: string
  label: string
  sortable?: boolean
  render?: (row: T) => ReactNode
}

export function SortableTable<T extends Record<string, any>>({
  columns, rows, sort, onSort, rowKey,
}: {
  columns: Column<T>[]
  rows: T[]
  sort?: SortState
  onSort?: (key: string) => void
  rowKey: (row: T, idx: number) => string
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr>
            {columns.map((c, i) => {
              const arrow = sort && sort.key === c.key ? (sort.dir === "desc" ? " ▼" : " ▲") : ""
              return (
                <th
                  key={c.key}
                  onClick={c.sortable !== false && onSort ? () => onSort(c.key) : undefined}
                  className={cn(
                    "whitespace-nowrap border-b border-line px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint dark:border-[#243352]",
                    i === 0 ? "sticky left-0 z-10 bg-surface pl-5 text-left dark:bg-[#141E33]" : "text-right",
                    c.sortable !== false && onSort && "cursor-pointer select-none hover:text-primary-dark",
                  )}
                >
                  {c.label}
                  {arrow}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={rowKey(row, ri)} className="group">
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={cn(
                    "whitespace-nowrap border-b border-line px-2.5 py-2 group-hover:bg-bg dark:border-[#243352] dark:group-hover:bg-[#0C1424]",
                    i === 0 ? "sticky left-0 z-[5] bg-surface pl-5 text-left dark:bg-[#141E33]" : "text-right",
                  )}
                >
                  {c.render ? c.render(row) : String(row[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
