// 필터바 조각: 기간 선택 / 캠페인 멀티선택 / 칩 토글 / 저장된 뷰
import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { cn } from "#/lib/utils"
import { fetchSavedViews, saveSavedViews } from "#/lib/api"
import { type SavedView } from "#/lib/report"

const dateInputCls =
  "rounded-lg border border-line bg-surface px-2.5 py-[7px] font-sans text-[12.5px] text-ink"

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
      <input type="date" aria-label="시작일" className={dateInputCls} value={start || ""} min={min} max={max}
        onChange={(e) => onChange(e.target.value || null, end)} />
      <span className="text-[11.5px] text-ink-faint">~</span>
      <input type="date" aria-label="종료일" className={dateInputCls} value={end || ""} min={min} max={max}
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
              ? "border-line bg-bg text-ink-sub"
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
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    // 바깥 클릭 말고는 닫을 방법이 없었다 — 키보드 전용 사용자는 Esc 로 닫는
    // 일반적 기대 동작이 전혀 안 먹혔다. 닫을 때 트리거 버튼으로 포커스를
    // 되돌려서(focus trap 없이도) 드롭다운이 사라진 자리에서 헤매지 않게 한다.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); triggerRef.current?.focus() }
    }
    document.addEventListener("click", onDoc)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("click", onDoc)
      document.removeEventListener("keydown", onKey)
    }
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
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="min-w-[140px] cursor-pointer rounded-lg border border-line bg-surface px-3.5 py-[7px] text-left font-sans text-[12.5px] font-bold text-ink hover:border-primary"
      >
        {label}
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[min(280px,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-2.5 shadow-[0_16px_40px_rgba(0,0,0,.14)]">
          <input
            type="text"
            className="mb-2 w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-sans text-[12px] text-ink"
            placeholder={`${dimLabel} 검색...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mb-2 flex gap-1.5">
            <button type="button" className="flex-1 cursor-pointer rounded-md border border-line bg-bg py-1 font-sans text-[11px] font-bold text-ink-sub"
              onClick={() => onChange(allCampaigns.slice())}>전체선택</button>
            <button type="button" className="flex-1 cursor-pointer rounded-md border border-line bg-bg py-1 font-sans text-[11px] font-bold text-ink-sub"
              onClick={() => onChange([])}>전체해제</button>
          </div>
          <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto">
            {filtered.length ? (
              filtered.map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 text-[12px] hover:bg-bg">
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
  // 팀 전체 공유 저장소(백엔드 settings.json, ASA 환율과 같은 파일) — 누가
  // 저장하든 이 탭을 여는 모두가 같은 목록을 본다. 예전엔 브라우저
  // localStorage 라 저장한 사람에게만 보였다.
  const [views, setViews] = useState<SavedView[]>([])
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchSavedViews(prefix)
      .then((v) => { if (!cancelled) setViews(v as SavedView[]) })
      .catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true }
  }, [prefix])

  const save = async () => {
    const name = prompt('저장할 필터 이름을 입력하세요 (예: "지난주 브랜드캠페인")')
    if (!name) return
    setBusy(true)
    try {
      // 저장 직전에 서버 최신 목록을 한 번 더 받아온다 — 그 사이 다른 사람이
      // 추가한 항목을 내 저장으로 덮어쓰지 않기 위해서다.
      const latest = await fetchSavedViews(prefix).catch(() => views)
      const list = [...(latest as SavedView[]), buildView(name)]
      const saved = await saveSavedViews(prefix, list)
      setViews(saved as SavedView[])
      setLoadError(false)
    } catch {
      alert("필터 저장에 실패했습니다 — 잠시 후 다시 시도해주세요.")
    } finally {
      setBusy(false)
    }
  }
  const remove = async (idx: number) => {
    setBusy(true)
    try {
      const list = views.slice()
      list.splice(idx, 1)
      const saved = await saveSavedViews(prefix, list)
      setViews(saved as SavedView[])
    } catch {
      alert("필터 삭제에 실패했습니다 — 잠시 후 다시 시도해주세요.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="cursor-pointer rounded-full border border-primary bg-primary-tint px-3.5 py-1.5 font-sans text-[12px] font-extrabold text-primary-dark disabled:cursor-default disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
      >
        현재 필터 저장
      </button>
      <div className="mt-2 flex w-full flex-wrap items-center gap-1.5">
        {loadError ? (
          <span className="text-[11.5px] text-bad">저장된 필터를 불러오지 못했습니다 — 새로고침 후 다시 시도해주세요.</span>
        ) : views.length ? (
          // 이전엔 바깥 전체가 <span onClick> 하나라 키보드로는 포커스조차 안
          // 갔다(Tab 으로 못 감) — 적용/삭제 두 동작을 각각 포커스·Enter/Space
          // 가능한 <button> 으로 분리했다(button 안에 button 은 중첩 불가라
          // 바깥은 상호작용 없는 <span> 래퍼로 바꿨다). 삭제 버튼은 아이콘만
          // 있어 aria-label 을 붙이고, 패딩을 늘려 터치 영역도 12px→약 24px 로 키웠다.
          views.map((v, i) => (
            <span
              key={`${v.name}-${i}`}
              className="inline-flex items-center gap-0.5 rounded-full border border-line bg-bg py-[3px] pl-2.5 pr-1 text-[11.5px] font-semibold text-ink-sub"
            >
              <button type="button" onClick={() => onApply(v)} className="cursor-pointer py-1 hover:text-primary-dark">
                {v.name}
              </button>
              <button
                type="button"
                aria-label={`${v.name} 필터 삭제`}
                onClick={() => remove(i)}
                className="inline-flex cursor-pointer items-center justify-center rounded-full p-1 opacity-50 hover:bg-bg hover:text-bad hover:opacity-100"
              >
                <X size={12} strokeWidth={2.5} />
              </button>
            </span>
          ))
        ) : (
          <span className="text-[11.5px] text-ink-faint">
            저장된 필터가 아직 없습니다 — 원하는 조건으로 맞춘 뒤 "현재 필터 저장"을 눌러보세요(팀 전체에 공유됩니다).
          </span>
        )}
      </div>
    </>
  )
}
