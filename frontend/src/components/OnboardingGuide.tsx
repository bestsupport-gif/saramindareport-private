// 최초 접속(또는 기간 미선택 상태)일 때, 화면 상단 "기간 선택" → 왼쪽
// 사이드바 "지금 갱신" 순서로 쓰도록 안내하는 한 줄짜리 배너. 과하게
// 막는 모달/투어 대신 조용히 닫을 수 있는 배너로 — 한 번 닫히거나(X)
// 기간을 직접 고르면(의도를 이미 파악한 것) 다시는 안 보인다.
import { useEffect, useState } from "react"
import { Sparkles, X } from "lucide-react"
import { useGlobalDateRange } from "#/lib/globalDateRange"

const STORAGE_KEY = "onboardingDismissed"

export function OnboardingGuide() {
  const { start, end } = useGlobalDateRange()
  const [dismissed, setDismissed] = useState(true) // SSR/첫 렌더 깜빡임 방지 — mount 후 실제 값으로 교체

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(STORAGE_KEY) === "1")
    } catch {
      setDismissed(false)
    }
  }, [])

  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(STORAGE_KEY, "1")
    } catch { /* 용량 초과 등 — 무시 */ }
  }

  // 기간을 한 번이라도 직접 고르면 그 자체로 가이드를 이해했다는 뜻이라 —
  // 그 즉시 닫고, 이후 "전체 기간"으로 되돌려도 다시 뜨지 않게 영구 저장한다.
  useEffect(() => {
    if (start || end) dismiss()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end])

  if (dismissed || start || end) return null

  return (
    <div className="mb-4 flex items-center gap-3 rounded-[14px] bg-gradient-to-r from-[#6C5CE7] to-[#8B7CF6] px-4 py-3 text-white shadow-[0_4px_16px_rgba(108,92,231,.25)]">
      <Sparkles size={18} strokeWidth={2} className="shrink-0" />
      <div className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug">
        처음 오셨나요?
        <span className="font-normal opacity-90"> ① 아래에서 조회 기간을 선택하고 ② 왼쪽 사이드바의 "지금 갱신"을 눌러 최신 데이터를 가져오세요.</span>
      </div>
      <button
        type="button"
        onClick={dismiss}
        title="다시 보지 않기"
        className="flex shrink-0 cursor-pointer items-center justify-center rounded-full p-1 hover:bg-white/20"
      >
        <X size={15} strokeWidth={2.5} />
      </button>
    </div>
  )
}
