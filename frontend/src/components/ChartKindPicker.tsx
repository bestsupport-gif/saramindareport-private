// "그래프 만들기"로 생성한 차트의 모양을 고르는 작은 아이콘 버튼들. 차트를
// 만들 때마다 매번 같은 막대 그래프만 나오는 대신, 보고 싶은 형태를 직접
// 고를 수 있게 해달라는 요청으로 추가했다.
import { BarChart3, BarChartHorizontal, CalendarDays, LineChart, PieChart } from "lucide-react"
import { cn } from "#/lib/utils"

export type ChartKind = "bar-v" | "bar-h" | "line" | "donut" | "calendar"

const OPTIONS: { kind: ChartKind; label: string; Icon: typeof BarChart3 }[] = [
  { kind: "bar-v", label: "세로 막대", Icon: BarChart3 },
  { kind: "bar-h", label: "가로 막대", Icon: BarChartHorizontal },
  { kind: "line", label: "선 그래프", Icon: LineChart },
  { kind: "calendar", label: "캘린더형", Icon: CalendarDays },
  { kind: "donut", label: "도넛", Icon: PieChart },
]

export function ChartKindPicker({
  value, onChange, allowed,
}: {
  value: ChartKind
  onChange: (k: ChartKind) => void
  /* 날짜별 추이처럼 캘린더형이 의미 있는 곳에서만 명시적으로 준다 — 안 주면
     캠페인/그룹명처럼 날짜가 아닌 카테고리 차트용 기존 4종(캘린더 제외). */
  allowed?: ChartKind[]
}) {
  const options = allowed ? OPTIONS.filter((o) => allowed.includes(o.kind)) : OPTIONS.filter((o) => o.kind !== "calendar")
  return (
    <div className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5">
      {options.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          type="button"
          title={label}
          onClick={() => onChange(kind)}
          className={cn(
            "inline-flex cursor-pointer items-center justify-center rounded px-1.5 py-1 transition-colors",
            value === kind
              ? "bg-primary text-white"
              : "text-ink-faint hover:bg-bg hover:text-ink-sub",
          )}
        >
          <Icon size={13} strokeWidth={2.25} />
        </button>
      ))}
    </div>
  )
}
