// "그래프 만들기"로 생성한 차트의 모양(세로 막대/가로 막대/도넛)을 고르는
// 작은 아이콘 버튼 3개. 차트를 만들 때마다 매번 같은 막대 그래프만 나오는
// 대신, 보고 싶은 형태를 직접 고를 수 있게 해달라는 요청으로 추가했다.
import { BarChart3, BarChartHorizontal, LineChart, PieChart } from "lucide-react"
import { cn } from "#/lib/utils"

export type ChartKind = "bar-v" | "bar-h" | "line" | "donut"

const OPTIONS: { kind: ChartKind; label: string; Icon: typeof BarChart3 }[] = [
  { kind: "bar-v", label: "세로 막대", Icon: BarChart3 },
  { kind: "bar-h", label: "가로 막대", Icon: BarChartHorizontal },
  { kind: "line", label: "선 그래프", Icon: LineChart },
  { kind: "donut", label: "도넛", Icon: PieChart },
]

export function ChartKindPicker({ value, onChange }: { value: ChartKind; onChange: (k: ChartKind) => void }) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5">
      {OPTIONS.map(({ kind, label, Icon }) => (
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
