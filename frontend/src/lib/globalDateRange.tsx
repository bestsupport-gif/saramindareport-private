// 전역 날짜 범위 — 예전엔 탭(매체)마다 따로 날짜를 골랐는데, 탭을 옮기면 매번
// 다시 골라야 해서 화면 우상단에 한 번만 설정하면 모든 탭이 그 값을 그대로
// 쓰도록 바꿨다. null/null(미설정)은 "전체 기간"을 뜻한다.
import { createContext, useContext, useState, type ReactNode } from "react"
import { X } from "lucide-react"
import { DateRange } from "#/components/filters"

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

// 각 탭의 필터 Card 줄 안에 넣는 전역 기간 선택 컨트롤 — 예전엔 화면 우상단에
// 따로 한 줄을 차지해서 로고/타이틀 위로 어색한 여백이 생겼다. 이제 탭마다
// 있는 필터 줄(캠페인 선택 등) 안에 같이 넣어서 그 여백을 없앤다.
export function GlobalDateRangeControl() {
  const { start, end, setRange } = useGlobalDateRange()
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">기간</span>
      <DateRange start={start} end={end} onChange={setRange} />
      {(start || end) && (
        <button
          type="button"
          onClick={() => setRange(null, null)}
          title="전체 기간으로"
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-bold text-ink-faint hover:bg-bg hover:text-ink-sub dark:hover:bg-[#0C1424]"
        >
          <X size={11} strokeWidth={2.5} />전체
        </button>
      )}
    </div>
  )
}
