// 전역 날짜 범위 — 예전엔 탭(매체)마다 따로 날짜를 골랐는데, 탭을 옮기면 매번
// 다시 골라야 해서 화면 우상단에 한 번만 설정하면 모든 탭이 그 값을 그대로
// 쓰도록 바꿨다. null/null(미설정)은 "전체 기간"을 뜻한다.
import { createContext, useContext, useState, type ReactNode } from "react"
import { X } from "lucide-react"
import { DateRange } from "#/components/filters"
import { toLocalISODate } from "#/lib/report"

const STORAGE_KEY = "globalDateRange"

export interface GlobalDateRangeValue {
  start: string | null
  end: string | null
  setRange: (start: string | null, end: string | null) => void
}

const GlobalDateRangeContext = createContext<GlobalDateRangeValue | null>(null)

function loadInitial(): { start: string | null; end: string | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")
    if (saved && typeof saved === "object") return { start: saved.start ?? null, end: saved.end ?? null }
  } catch { /* 무시 */ }
  return { start: null, end: null }
}

export function GlobalDateRangeProvider({ children }: { children: ReactNode }) {
  const [{ start, end }, setState] = useState(loadInitial)

  const setRange = (s: string | null, e: string | null) => {
    setState({ start: s, end: e })
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ start: s, end: e }))
    } catch { /* 용량 초과 등 — 무시 */ }
  }

  return (
    <GlobalDateRangeContext.Provider value={{ start, end, setRange }}>
      {children}
    </GlobalDateRangeContext.Provider>
  )
}

export function useGlobalDateRange(): GlobalDateRangeValue {
  const ctx = useContext(GlobalDateRangeContext)
  if (!ctx) throw new Error("useGlobalDateRange 는 GlobalDateRangeProvider 안에서만 쓸 수 있습니다")
  return ctx
}

// 자주 쓰는 기간을 매번 달력에서 고르지 않도록 바로가기 버튼으로 둔다 —
// 전부 "오늘"(로컬 기준) 기준으로 계산한다. toLocalISODate 를 꼭 써야 한다 —
// d.toISOString() 로 바꾸면 UTC 기준으로 잘려서, 한국(UTC+9)처럼 UTC보다
// 앞선 타임존에서는 로컬 자정이 전날 UTC로 밀려 모든 프리셋이 하루씩
// 당겨져 버린다(예: "지난달"이 9/1~9/30 대신 8/31~9/29로 잡히던 버그).
const PRESETS: { label: string; range: () => [string, string] }[] = [
  { label: "오늘", range: () => { const t = toLocalISODate(new Date()); return [t, t] } },
  { label: "어제", range: () => { const d = new Date(); d.setDate(d.getDate() - 1); const t = toLocalISODate(d); return [t, t] } },
  {
    label: "지난 7일",
    range: () => {
      const end = new Date()
      const start = new Date()
      start.setDate(start.getDate() - 6) // 오늘 포함 7일
      return [toLocalISODate(start), toLocalISODate(end)]
    },
  },
  {
    label: "이번 달",
    range: () => {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      return [toLocalISODate(start), toLocalISODate(now)]
    },
  },
  {
    label: "지난달",
    range: () => {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const end = new Date(now.getFullYear(), now.getMonth(), 0) // 이번 달 1일 - 1일 = 지난달 말일
      return [toLocalISODate(start), toLocalISODate(end)]
    },
  },
]

// 각 탭의 필터 Card 줄 안에 넣는 전역 기간 선택 컨트롤 — 예전엔 화면 우상단에
// 따로 한 줄을 차지해서 로고/타이틀 위로 어색한 여백이 생겼다. 이제 탭마다
// 있는 필터 줄(캠페인 선택 등) 안에 같이 넣어서 그 여백을 없앤다.
export function GlobalDateRangeControl() {
  const { start, end, setRange } = useGlobalDateRange()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">기간</span>
      <DateRange start={start} end={end} onChange={setRange} />
      <div className="flex flex-wrap items-center gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => { const [s, e] = p.range(); setRange(s, e) }}
            className="cursor-pointer rounded-md border border-line bg-surface px-2 py-[3px] text-[11px] font-bold text-ink-sub hover:border-primary hover:text-primary-dark dark:text-[#AEBBD6]"
          >
            {p.label}
          </button>
        ))}
      </div>
      {(start || end) && (
        <button
          type="button"
          onClick={() => setRange(null, null)}
          title="전체 기간으로"
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-bold text-ink-faint hover:bg-bg hover:text-ink-sub"
        >
          <X size={11} strokeWidth={2.5} />전체
        </button>
      )}
    </div>
  )
}
