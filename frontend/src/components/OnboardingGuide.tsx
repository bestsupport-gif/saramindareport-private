// 각 탭에 처음 들어갔을 때, 화면 상단 "기간 선택" → 왼쪽 사이드바 "지금
// 갱신" 순서로 쓰도록 안내하는 한 줄짜리 배너. 과하게 막는 모달/투어 대신
// 조용히 닫을 수 있는 배너로 — 탭(경로)마다 따로 기억해서, 그 탭에서 한 번
// 닫으면(X) 그 탭에서만 다시 안 보이고 아직 안 들어가본 다른 탭에서는 다시
// 뜬다. 예전엔 "날짜를 한 번이라도 고르면 전체 탭에서 영구히 숨김"이었는데
// — 전역 기간 필터라 아무 탭에서나 날짜를 한 번 고르면 다른 탭을 처음
// 들어가도 다시는 안 보여서, 사이드바에 탭이 많아진 지금은 안내가 필요한
// 새 탭에서까지 묻혀버리는 문제가 있었다.
import { useEffect, useState } from "react"
import { useLocation } from "@tanstack/react-router"
import { X } from "lucide-react"
import { cn } from "#/lib/utils"

const STORAGE_KEY = "onboardingDismissedTabs"

function loadDismissedTabs(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")
    return new Set(Array.isArray(raw) ? raw : [])
  } catch {
    return new Set()
  }
}

export function OnboardingGuide() {
  const { pathname } = useLocation()
  // SSR/첫 렌더 깜빡임 방지 — mount 후 실제 localStorage 값으로 교체.
  const [dismissedTabs, setDismissedTabs] = useState<Set<string> | null>(null)

  useEffect(() => {
    setDismissedTabs(loadDismissedTabs())
  }, [])

  const [closing, setClosing] = useState(false)

  const dismiss = () => {
    // 바로 사라지면 눈에 거슬려서 짧게 페이드아웃한 뒤 실제로 치운다.
    setClosing(true)
    setTimeout(() => {
      setDismissedTabs((prev) => {
        const next = new Set(prev)
        next.add(pathname)
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]))
        } catch { /* 용량 초과 등 — 무시 */ }
        return next
      })
    }, 200)
  }

  if (!dismissedTabs || dismissedTabs.has(pathname)) return null

  return (
    <div
      className={cn(
        "mb-4 flex items-center gap-3 rounded-[14px] bg-primary-tint px-4 py-3 text-primary transition-all duration-200",
        closing && "-translate-y-1 opacity-0",
      )}
    >
      <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
        <span className="font-bold">처음 오셨나요?</span>
        {" "}① 조회 기간을 선택하고 ② 왼쪽의 "지금 갱신"을 눌러 최신 데이터를 가져오세요.
      </div>
      <button
        type="button"
        onClick={dismiss}
        title="이 탭에서 다시 보지 않기"
        className="flex shrink-0 cursor-pointer items-center justify-center rounded-full p-1 hover:bg-primary/10"
      >
        <X size={15} strokeWidth={2.5} />
      </button>
    </div>
  )
}
