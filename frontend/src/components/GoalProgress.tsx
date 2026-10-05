// "목표 CPI/CPA 대비 달성률" — 탭마다 목표값을 직접 입력해두면, 그 탭의
// 현재(선택한 기간) 수치와 비교해 퍼센트로 보여준다. 목표값은 탭 코드에
// 하드코딩하지 않고 settings.json 에 prefix 별로 저장한다(ASA 환율 수동입력과
// 같은 패턴) — 마케터가 캠페인 상황에 맞춰 직접 조정할 수 있어야 하기 때문.
import { useEffect, useState } from "react"
import { Target } from "lucide-react"
import { Card } from "#/components/ui"
import { fetchGoalTarget, saveGoalTarget } from "#/lib/api"

export function GoalProgress({
  prefix, label, unit, current, lowerIsBetter = true,
}: {
  prefix: string
  label: string
  unit: string
  current: number | null
  lowerIsBetter?: boolean
}) {
  const [target, setTarget] = useState<number | null>(null)
  const [input, setInput] = useState("")
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle")

  useEffect(() => {
    fetchGoalTarget(prefix)
      .then((t) => { setTarget(t.value); if (t.value != null) setInput(String(t.value)) })
      .catch(() => {})
  }, [prefix])

  const onSave = async () => {
    const n = Number(input)
    if (!Number.isFinite(n) || n <= 0) {
      setStatus("error")
      return
    }
    setStatus("saving")
    try {
      const t = await saveGoalTarget(prefix, n)
      setTarget(t.value)
      setEditing(false)
      setStatus("idle")
    } catch {
      setStatus("error")
    }
  }

  // 목표를 아직 아무도 설정 안 했으면 조용히 "목표 설정" 버튼 하나만 보여준다
  // — 모든 탭에 강제로 배너를 띄우면 소음이 된다.
  if (target == null && !editing) {
    return (
      <div className="flex items-center gap-2 text-[11.5px] text-ink-faint">
        <Target size={13} strokeWidth={2} />
        <button type="button" onClick={() => setEditing(true)} className="cursor-pointer underline decoration-dotted hover:text-ink">
          목표 {label} 설정하기
        </button>
      </div>
    )
  }

  if (editing) {
    return (
      <Card className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink"><Target size={13} strokeWidth={2.5} />목표 {label}</span>
          <input
            type="number" min="0" step="0.01" inputMode="decimal" value={input}
            onChange={(e) => { setInput(e.target.value); setStatus("idle") }}
            placeholder={`예: 1500`}
            className="w-[120px] rounded-lg border border-line bg-surface px-2.5 py-[6px] font-sans text-[12px] text-ink"
          />
          <span className="text-[11.5px] text-ink-faint">{unit}</span>
          <button
            type="button" onClick={onSave} disabled={status === "saving"}
            className="cursor-pointer rounded-lg border border-primary bg-primary-tint px-3 py-[6px] font-sans text-[11.5px] font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
          >
            저장
          </button>
          <button type="button" onClick={() => setEditing(false)} className="cursor-pointer text-[11.5px] text-ink-faint underline">
            취소
          </button>
          {status === "error" && <span className="text-bad text-[11px] font-semibold">값을 확인해주세요</span>}
        </div>
      </Card>
    )
  }

  if (current == null || target == null) return null

  const pct = lowerIsBetter ? (target / current) * 100 : (current / target) * 100
  const achieved = Number.isFinite(pct) ? Math.max(0, Math.min(200, pct)) : 0
  const good = achieved >= 100
  const barColor = good ? "bg-good" : achieved >= 80 ? "bg-[#E8A33D]" : "bg-bad"

  // 목표 대비 현재 값이 실제로 몇 % 낮은지/높은지(방향 그대로) — 좋음/나쁨
  // 색상은 good(=lowerIsBetter 반영)으로 따로 판정하고, 이 문구는 그냥
  // "숫자가 어느 쪽으로 몇 % 벗어났는지"만 말한다.
  const diffPct = ((current - target) / target) * 100
  const diffDir = diffPct >= 0 ? "높음" : "낮음"

  const scaleMax = Math.max(target, current) * 1.3
  const markerPct = scaleMax > 0 ? Math.min(100, (target / scaleMax) * 100) : 0
  const fillPct = scaleMax > 0 ? Math.max(0, Math.min(100, (current / scaleMax) * 100)) : 0
  const fmtAxis = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 0 })

  return (
    <Card className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
          <Target size={13} strokeWidth={2.5} />
          목표 {label} 달성
        </div>
        <button type="button" onClick={() => setEditing(true)} className="cursor-pointer text-[11px] text-ink-faint underline decoration-dotted hover:text-ink">
          목표값 수정
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <span className="text-[26px] font-bold leading-none tracking-[-0.03em] text-ink">
          {current.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}{unit}
        </span>
        <span className="text-[12px] text-ink-faint">/ 목표 {target.toLocaleString("ko-KR")}{unit}</span>
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
            good ? "bg-good-bg text-good-text" : "bg-[#FDECEC] text-[#DC2626] dark:bg-[#3A1414] dark:text-[#F87171]"
          }`}
        >
          목표보다 {Math.abs(diffPct).toFixed(1)}% {diffDir}
        </span>
      </div>
      <div className="relative mt-3 h-[8px] overflow-visible rounded-full bg-bg dark:bg-[#1C2B4A]">
        <div className={`h-full rounded-full transition-[width] duration-700 ease-out ${barColor}`} style={{ width: `${fillPct}%` }} />
        <div
          className="absolute top-1/2 h-[14px] w-[2px] -translate-y-1/2 bg-ink dark:bg-ink-faint"
          style={{ left: `${markerPct}%` }}
          title={`목표 ${target.toLocaleString("ko-KR")}${unit}`}
        />
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-ink-faint">
        <span>0{unit}</span>
        <span>목표 {target.toLocaleString("ko-KR")}{unit}</span>
        <span>{fmtAxis(scaleMax)}{unit}</span>
      </div>
    </Card>
  )
}
