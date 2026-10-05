// 헤더 클릭 정렬 테이블 — 기존 data-table 동작 이식
import type { ReactNode } from "react"
import { cn } from "#/lib/utils"
import type { SortState } from "#/lib/report"

export interface Column<T> {
  key: string
  label: string
  sortable?: boolean
  render?: (row: T) => ReactNode
  /* 정렬 방향 — 안 주면 첫 컬럼(식별자)은 왼쪽, 나머지(대부분 숫자 지표)는
     오른쪽을 기본값으로 쓴다. "목적 지표" 태그처럼 숫자가 아닌데 첫 컬럼도
     아닌 경우에만 명시적으로 "center"를 준다. */
  align?: "left" | "center" | "right"
}

function colAlign<T>(c: Column<T>, i: number): "left" | "center" | "right" {
  return c.align ?? (i === 0 ? "left" : "right")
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
    // rounded-2xl: Card(부모)와 같은 모서리 반경(16px). 표가 카드보다 넓어서
    // 가로 스크롤이 걸리면 sticky 첫 컬럼(아래 pl-5)이 스크롤 컨테이너 왼쪽
    // 끝에 딱 붙는데, 이 div 자체에 모서리를 안 주면 각진 sticky 셀이 카드의
    // 둥근 모서리 바깥으로 삐져나와 보인다. overflow-x-auto 와 함께 줘야 실제로 잘린다.
    <div className="overflow-x-auto rounded-2xl">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr>
            {columns.map((c, i) => {
              const isSortable = c.sortable !== false && !!onSort
              const active = sort && sort.key === c.key
              const arrow = active ? (sort!.dir === "desc" ? " ▼" : " ▲") : ""
              // 정렬 상태를 스크린리더에도 알린다 — 정렬 불가 컬럼은 속성 자체를
              // 안 준다(aria-sort="none" 은 "정렬 가능한데 아직 안 했다"는 뜻이라
              // 정렬이 안 되는 컬럼에 주면 오히려 오해를 준다).
              const ariaSort = isSortable ? (active ? (sort!.dir === "desc" ? "descending" : "ascending") : "none") : undefined
              const align = colAlign(c, i)
              const alignCls = align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center"
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    "whitespace-nowrap border-b border-line text-[11px] font-semibold uppercase tracking-wide text-ink-faint",
                    i === 0 && "sticky left-0 z-10 bg-surface",
                  )}
                >
                  {isSortable ? (
                    // th 전체를 <button> 하나로 채운다 — 예전엔 th 자체의 onClick
                    // 뿐이라 키보드로는 포커스조차 안 가고 정렬을 바꿀 방법이 없었다.
                    // button 이면 Tab 으로 포커스되고 Enter/Space 로 기본 동작하며,
                    // 클릭 가능 영역(패딩 포함)도 이전과 동일하게 유지된다.
                    <button
                      type="button"
                      onClick={() => onSort!(c.key)}
                      className={cn("w-full cursor-pointer select-none px-2.5 py-2 hover:text-primary-dark", alignCls, i === 0 && "pl-5")}
                    >
                      {c.label}
                      {arrow}
                    </button>
                  ) : (
                    <span className={cn("block px-2.5 py-2", alignCls, i === 0 && "pl-5")}>{c.label}</span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={rowKey(row, ri)} className={cn("group", rowClassName?.(row))}>
              {columns.map((c, i) => {
                const align = colAlign(c, i)
                const alignCls = align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center"
                return (
                  <td
                    key={c.key}
                    className={cn(
                      "whitespace-nowrap border-b border-line px-2.5 py-2 group-hover:bg-bg",
                      alignCls,
                      // 첫 컬럼은 이 표 전체에서 항상 날짜/캠페인명/소재명/그룹명 같은
                      // 식별자다 — 숫자 지표 컬럼과 구분되게 볼드로 준다. sticky 라서
                      // 배경을 안 깔면 스크롤 시 밑에 내용이 비치므로 항상 불투명해야
                      // 하는데, 기본값(bg-surface)만 고정이면 rowClassName 으로 강조한
                      // 행(합계 행 등)에서 이 칸만 흰 박스처럼 따로 떠 보인다 — 행
                      // 배경색을 여기도 그대로 이어받는다(twMerge 가 뒤에 오는 bg-* 를
                      // 우선시해 bg-surface 를 덮어쓴다).
                      i === 0 && "sticky left-0 z-[5] bg-surface pl-5 font-bold",
                      i === 0 && rowClassName?.(row),
                    )}
                  >
                    {c.render ? c.render(row) : String(row[c.key] ?? "—")}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
