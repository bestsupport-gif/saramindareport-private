// 필터바 조각: 기간 선택 / 캠페인 멀티선택 / 칩 토글 / 저장된 뷰
import { useEffect, useRef, useState } from "react"
import { cn } from "#/lib/utils"
import { loadSavedViews, persistSavedViews, type SavedView } from "#/lib/report"

const dateInputCls =
  "rounded-lg border border-line bg-surface px-2.5 py-[7px] font-sans text-[12.5px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"

export function DateRange({
  start, end, min, max, onChange,
}: {
  start: string | null
  end: string | null
  min?: string
  max?: string
  onChange: (start: string | null, end: string | null) => void
}) {
  return (
    <>
      <input type="date" className={dateInputCls} value={start || ""} min={min} max={max}
        onChange={(e) => onChange(e.target.value || null, end)} />
      <span className="text-[11.5px] text-ink-faint">~</span>
      <input type="date" className={dateInputCls} value={end || ""} min={min} max={max}
        onChange={(e) => onChange(start, e.target.value || null)} />
    </>
  )
}

export function Chips({
  items, excluded, onToggle,
}: {
  items: string[]
  excluded: Set<string>
  onToggle: (item: string) => void
}) {
  if (!items.length) return <span className="text-[11.5px] text-ink-faint">데이터가 없습니다</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <button
          key={it}
          type="button"
          onClick={() => onToggle(it)}
          className={cn(
            "cursor-pointer rounded-lg border px-3 py-1.5 font-sans text-[12px] font-bold transition-colors",
            excluded.has(it)
              ? "border-line bg-bg text-ink-sub dark:border-[#243352] dark:bg-[#0C1424] dark:text-[#9EACC9]"
              : "border-primary-dark bg-primary-dark text-white",
          )}
        >
          {it}
        </button>
      ))}
    </div>
  )
}

export function CampaignMultiSelect({
  allCampaigns, selected, onChange, label: dimLabel = "캠페인",
}: {
  allCampaigns: string[]
  selected: string[]
  onChange: (selected: string[]) => void
  /* 차원 이름(예: "캠페인"/"OS"). 버튼 라벨·검색창 placeholder 에 쓰인다. */
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("click", onDoc)
    return () => document.removeEventListener("click", onDoc)
  }, [open])

  const label = !selected.length
    ? `${dimLabel} 전체`
    : selected.length === 1
      ? selected[0]
      : `${dimLabel} ${selected.length}개 선택됨`
  const filtered = allCampaigns.filter((c) => c.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="min-w-[140px] cursor-pointer rounded-lg border border-line bg-surface px-3.5 py-[7px] text-left font-sans text-[12.5px] font-bold text-ink hover:border-primary dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
      >
        {label}
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[min(280px,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-2.5 shadow-[0_16px_40px_rgba(0,0,0,.14)] dark:border-[#243352] dark:bg-[#141E33]">
          <input
            type="text"
            className="mb-2 w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-sans text-[12px] text-ink dark:border-[#243352] dark:bg-[#0C1424] dark:text-[#E9EFFC]"
            placeholder={`${dimLabel} 검색...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mb-2 flex gap-1.5">
            <button type="button" className="flex-1 cursor-pointer rounded-md border border-line bg-bg py-1 font-sans text-[11px] font-bold text-ink-sub dark:border-[#243352] dark:bg-[#0C1424]"
              onClick={() => onChange(allCampaigns.slice())}>전체선택</button>
            <button type="button" className="flex-1 cursor-pointer rounded-md border border-line bg-bg py-1 font-sans text-[11px] font-bold text-ink-sub dark:border-[#243352] dark:bg-[#0C1424]"
              onClick={() => onChange([])}>전체해제</button>
          </div>
          <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto">
            {filtered.length ? (
              filtered.map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 text-[12px] hover:bg-bg dark:hover:bg-[#0C1424]">
                  <input
                    type="checkbox"
                    className="m-0"
                    checked={selected.includes(c)}
                    onChange={(e) =>
                      onChange(e.target.checked ? [...selected, c] : selected.filter((x) => x !== c))
                    }
                  />
                  <span>{c}</span>
                </label>
              ))
            ) : (
              <div className="p-2 text-[11.5px] text-ink-faint">검색 결과가 없습니다</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function SavedViews({
  prefix, buildView, onApply,
}: {
  prefix: string
  buildView: (name: string) => SavedView
  onApply: (view: SavedView) => void
}) {
  const [views, setViews] = useState<SavedView[]>(() => loadSavedViews(prefix))

  const save = () => {
    const name = prompt('저장할 필터 이름을 입력하세요 (예: "지난주 브랜드캠페인")')
    if (!name) return
    const list = [...loadSavedViews(prefix), buildView(name)]
    persistSavedViews(prefix, list)
    setViews(list)
  }
  const remove = (idx: number) => {
    const list = loadSavedViews(prefix)
    list.splice(idx, 1)
    persistSavedViews(prefix, list)
    setViews(list)
  }

  return (
    <>
      <button
        type="button"
        onClick={save}
        className="cursor-pointer rounded-full border border-primary bg-primary-tint px-3.5 py-1.5 font-sans text-[12px] font-extrabold text-primary-dark dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
      >
        현재 필터 저장
      </button>
      <div className="mt-2 flex w-full flex-wrap items-center gap-1.5">
        {views.length ? (
          views.map((v, i) => (
            <span
              key={`${v.name}-${i}`}
              onClick={() => onApply(v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-[5px] text-[11.5px] font-semibold text-ink-sub hover:border-primary hover:text-primary-dark dark:border-[#243352] dark:bg-[#0C1424] dark:text-[#9EACC9]"
            >
              {v.name}
              <span
                className="font-extrabold opacity-50 hover:text-bad hover:opacity-100"
                onClick={(e) => { e.stopPropagation(); remove(i) }}
              >
                ✕
              </span>
            </span>
          ))
        ) : (
          <span className="text-[11.5px] text-ink-faint">
            저장된 필터가 아직 없습니다 — 원하는 조건으로 맞춘 뒤 "현재 필터 저장"을 눌러보세요.
          </span>
        )}
      </div>
    </>
  )
}
