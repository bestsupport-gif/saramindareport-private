// 예산 페이싱 — "이번 달 예산 대비 지금 얼마나 썼고, 이 속도면 월말에
// 얼마나 쓰게 될지"를 보여준다. 전역 날짜 필터와 무관하게 항상 "이번 달
// (오늘 기준 달력월)" 기준으로 계산한다 — 사용자가 8월만 조회 중이어도
// 페이싱은 "지금 이 순간" 기준이어야 의미가 있기 때문에, 호출부가 조회
// 기간 필터를 거치기 전(전체 rows)의 지출을 넘겨준다.
import { useEffect, useState } from "react"
import { Wallet } from "lucide-react"
import { Card } from "#/components/ui"
import { fetchBudget, saveBudget } from "#/lib/api"

export function BudgetPacing({ prefix, monthToDateSpend }: { prefix: string; monthToDateSpend: number }) {
  const [budget, setBudget] = useState<number | null>(null)
  const [input, setInput] = useState("")
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle")

  useEffect(() => {
    fetchBudget(prefix)
      .then((b) => { setBudget(b.monthlyBudget); if (b.monthlyBudget != null) setInput(String(b.monthlyBudget)) })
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
      const b = await saveBudget(prefix, n)
      setBudget(b.monthlyBudget)
      setEditing(false)
      setStatus("idle")
    } catch {
      setStatus("error")
    }
  }

  if (budget == null && !editing) {
    return (
      <div className="mb-5 flex items-center gap-2 text-[11.5px] text-ink-faint">
        <Wallet size={13} strokeWidth={2} />
        <button type="button" onClick={() => setEditing(true)} className="cursor-pointer underline decoration-dotted hover:text-ink">
          이번 달 예산 설정하기
        </button>
      </div>
    )
  }

  if (editing) {
    return (
      <Card className="mb-5 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink"><Wallet size={13} strokeWidth={2.5} />이번 달 예산</span>
          <input
            type="number" min="0" step="1" inputMode="numeric" value={input}
            onChange={(e) => { setInput(e.target.value); setStatus("idle") }}
            placeholder="예: 30000000"
            className="w-[160px] rounded-lg border border-line bg-surface px-2.5 py-[6px] font-sans text-[12px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
          />
          <span className="text-[11.5px] text-ink-faint">원</span>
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

  if (budget == null) return null

  const now = new Date()
  const dayOfMonth = now.getDate()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const usedPct = (monthToDateSpend / budget) * 100
  const expectedPct = (dayOfMonth / daysInMonth) * 100
  const projectedSpend = dayOfMonth > 0 ? (monthToDateSpend / dayOfMonth) * daysInMonth : 0
  const overPace = usedPct > expectedPct + 10 // 날짜 경과율보다 10%p 이상 앞서 쓰면 과속 소진으로 본다
  const barColor = usedPct > 100 ? "bg-bad" : overPace ? "bg-[#E8A33D]" : "bg-good"

  return (
    <Card className="mb-5 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
          <Wallet size={13} strokeWidth={2.5} />
          이번 달 예산 소진 현황
        </div>
        <button type="button" onClick={() => setEditing(true)} className="cursor-pointer text-[11px] text-ink-faint underline decoration-dotted hover:text-ink">
          예산 수정
        </button>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="h-[8px] flex-1 overflow-hidden rounded-full bg-bg dark:bg-[#1C2B4A]">
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, usedPct)}%` }} />
        </div>
        <span className="shrink-0 text-[13px] font-bold text-ink">{usedPct.toFixed(0)}%</span>
      </div>
      <div className="mt-1.5 text-[11px] text-ink-faint">
        {monthToDateSpend.toLocaleString("ko-KR")}원 / {budget.toLocaleString("ko-KR")}원 소진 ({dayOfMonth}/{daysInMonth}일 경과) · 이 속도면 월말 예상 지출{" "}
        <b className={projectedSpend > budget ? "text-bad" : "text-ink"}>{Math.round(projectedSpend).toLocaleString("ko-KR")}원</b>
        {projectedSpend > budget && " — 예산 초과 예상"}
      </div>
    </Card>
  )
}
