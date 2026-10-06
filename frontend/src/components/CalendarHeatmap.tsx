// 일별 성과를 캘린더(주간 그리드) 형태로 보여주는 히트맵 — 참고 목업에서
// Playwright 로 실측(getComputedStyle)한 값 그대로 이식했다: 월~일 7열 그리드,
// 셀 배경은 프라이머리 색(#1266FF)의 투명도를 그 날짜 값 크기에 비례해 0.08~0.6
// 사이로 선형 보간(opacity = 0.08 + (value-min)/(max-min) * 0.52), 배경이
// 진해지면(opacity > 0.5) 글자색을 흰색으로 바꿔 대비를 유지한다.
import { cn } from "#/lib/utils"
import type { DualAxisPoint } from "#/components/DualAxisGroupedBarChart"

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"]
const numFmt = (v: number) => Math.round(v).toLocaleString("ko-KR")

function dayLabel(dateStr: string, isFirst: boolean): string {
  const d = new Date(`${dateStr}T00:00:00`)
  const day = d.getDate()
  if (isFirst || day === 1) return `${d.getMonth() + 1}월 ${day}일`
  return `${day}일`
}

export function CalendarHeatmap({ data, valueLabel }: { data: DualAxisPoint[]; valueLabel: string }) {
  if (!data.length) {
    return <div className="px-2.5 py-8 text-center text-[12.5px] text-ink-faint">표시할 데이터가 없습니다</div>
  }

  const sorted = [...data].sort((a, b) => a.date.localeCompare(b.date))
  const values = sorted.map((d) => d.right)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1

  // 그리드는 월요일 시작 — 첫 데이터 요일이 월요일이 아니면 그만큼 빈 칸을 앞에 채운다.
  const firstDow = new Date(`${sorted[0].date}T00:00:00`).getDay() // 0=일 ... 6=토
  const leadingBlanks = (firstDow + 6) % 7

  const cells: ({ date: string; value: number } | null)[] = [
    ...Array(leadingBlanks).fill(null),
    ...sorted.map((d) => ({ date: d.date, value: d.right })),
  ]

  return (
    <div className="flex flex-col gap-1.5 px-1.5 py-1">
      <div className="mb-0.5 text-[11.5px] font-semibold text-ink-faint">{valueLabel} · 날짜별</div>
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAY_LABELS.map((w, i) => (
          <div
            key={w}
            className={cn(
              "px-1 text-[12px] font-bold",
              i === 5 ? "text-primary" : i === 6 ? "text-bad" : "text-ink-faint",
            )}
          >
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((c, i) => {
          if (!c) return <div key={`b${i}`} className="h-[76px] rounded-[10px]" />
          const opacity = 0.08 + ((c.value - min) / span) * 0.52
          const light = opacity > 0.5
          return (
            <div
              key={c.date}
              className="flex h-[76px] flex-col justify-between rounded-[10px] px-2.5 py-2 transition-colors"
              style={{ background: `rgba(18,102,255,${opacity.toFixed(3)})`, color: light ? "#fff" : "var(--color-ink)" }}
            >
              <span className="text-[12px] font-semibold">{dayLabel(c.date, i === leadingBlanks)}</span>
              <span className="text-[15px] font-bold tracking-[-0.01em]">{numFmt(c.value)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
