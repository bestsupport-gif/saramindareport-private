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
  columns, rows, sort, onSort, rowKey, rowClassName,
}: {
  columns: Column<T>[]
  rows: T[]
  sort?: SortState
  onSort?: (key: string) => void
  rowKey: (row: T, idx: number) => string
  /* 특정 행(예: 합계 행)만 다르게 강조하고 싶을 때 쓴다 — 기본은 전부 동일. */
  rowClassName?: (row: T) => string | undefined
}) {
  return (
    // rounded-[20px]: Card(부모)와 같은 모서리 반경. 표가 카드보다 넓어서 가로
    // 스크롤이 걸리면 sticky 첫 컬럼(아래 pl-5)이 스크롤 컨테이너 왼쪽 끝에
    // 딱 붙는데, 이 div 자체에 모서리를 안 주면 각진 sticky 셀이 카드의 둥근
    // 모서리 바깥으로 삐져나와 보인다. overflow-x-auto 와 함께 줘야 실제로 잘린다.
    <div className="overflow-x-auto rounded-[20px]">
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
                    "whitespace-nowrap border-b border-line px-2.5 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-faint dark:border-[#243352]",
                    i === 0 && "sticky left-0 z-10 bg-surface pl-5 dark:bg-[#141E33]",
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
            <tr key={rowKey(row, ri)} className={cn("group", rowClassName?.(row))}>
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={cn(
                    "whitespace-nowrap border-b border-line px-2.5 py-2 text-center group-hover:bg-bg dark:border-[#243352] dark:group-hover:bg-[#0C1424]",
                    // 첫 컬럼은 이 표 전체에서 항상 날짜/캠페인명/소재명/그룹명 같은
                    // 식별자다 — 숫자 지표 컬럼과 구분되게 볼드로 준다.
                    i === 0 && "sticky left-0 z-[5] bg-surface pl-5 font-bold dark:bg-[#141E33]",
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
