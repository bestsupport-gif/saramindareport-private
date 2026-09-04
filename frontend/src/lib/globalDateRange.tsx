// 전역 날짜 범위 — 예전엔 탭(매체)마다 따로 날짜를 골랐는데, 탭을 옮기면 매번
// 다시 골라야 해서 화면 우상단에 한 번만 설정하면 모든 탭이 그 값을 그대로
// 쓰도록 바꿨다. null/null(미설정)은 "전체 기간"을 뜻한다.
import { createContext, useContext, useState, type ReactNode } from "react"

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
