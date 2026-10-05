// "일별 성과" 표에서 전일 대비 급등락(지출 계열 컬럼)을 빨간 배지로 강조하는
// 셀 — 예전엔 네이티브 title 툴팁(모양도 못 바꾸고 뜨는 속도도 브라우저
// 마음대로)뿐이었는데, 왜 빨간색인지(전일 대비 몇 %, 실제 전일→오늘 값)를
// 커서 옆에 바로 보여주는 커스텀 팝업으로 바꿨다. Meta 소재 이미지 미리보기
// 팝업과 같은 패턴(마우스 올리면 뜨고 떼면 바로 사라짐).
import { useState } from "react"
import { createPortal } from "react-dom"
import { Zap } from "lucide-react"
import type { ReactNode } from "react"

export function SpikeBadge({
  children, pct, prevValue, curValue, unit = "", decimals = 0,
}: {
  children: ReactNode // 이미 포맷된 현재 값 표시(숫자 그대로)
  pct: number // 부호 있는 변동률(0.63 = +63%, -0.3 = -30%)
  prevValue: number
  curValue: number
  unit?: string
  decimals?: number
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const fmtNum = (v: number) =>
    v.toLocaleString("ko-KR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const pctText = `${pct >= 0 ? "+" : ""}${Math.round(pct * 100)}%`

  return (
    <>
      <span
        tabIndex={0}
        role="button"
        aria-label={`전일 대비 ${pctText} 변동, 전일 ${fmtNum(prevValue)}${unit}에서 오늘 ${fmtNum(curValue)}${unit}`}
        className="inline-flex cursor-help items-center gap-1 rounded-md bg-[#FDEDED] px-1.5 py-0.5 font-bold text-bad focus:outline-2 focus:outline-offset-2 focus:outline-primary dark:bg-[#3A1F24]"
        onMouseEnter={(e) => setPos({ x: e.clientX, y: e.clientY })}
        onMouseMove={(e) => setPos({ x: e.clientX, y: e.clientY })}
        onMouseLeave={() => setPos(null)}
        onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPos({ x: r.left, y: r.bottom }) }}
        onBlur={() => setPos(null)}
      >
        {children}
        <Zap size={11} strokeWidth={2.5} />
      </span>
      {pos && createPortal(
        <div
          className="pointer-events-none fixed z-[999] max-w-[240px] rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px] leading-snug shadow-[0_8px_24px_rgba(0,0,0,.18)]"
          style={{ left: pos.x + 14, top: pos.y + 14 }}
        >
          <div className="font-bold text-bad">전일 대비 {pctText} 변동</div>
          <div className="mt-0.5 text-ink-faint">
            전일 {fmtNum(prevValue)}{unit} → 오늘 {fmtNum(curValue)}{unit}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
