// "그래프 만들기" 차트 모양 선택(세로 막대/가로 막대/도넛) 중 도넛 — 막대
// 차트(지출 vs 목적 지표, 서로 다른 단위의 이중축)와 달리 도넛은 "전체 중
// 비중"을 보여주는 그림이라 한 지표만 쓴다. 기본은 지출 비중(왼쪽 축 값) —
// 예산이 날짜/캠페인/소재 중 어디에 많이 쓰였는지 한눈에 보여주는 게 가장
// 보편적으로 유용하다.
import { Cell, Legend, Pie, PieChart as RePieChart, ResponsiveContainer, Tooltip } from "recharts"
import type { DualAxisPoint } from "#/components/DualAxisGroupedBarChart"

const numFmt = (v: number) => Math.round(v).toLocaleString("ko-KR")

// 브랜드 보라(#6C5CE7) 계열로 통일하되, 조각이 서로 구분되도록 명도/색상을
// 조금씩 바꾼 팔레트 — 막대 차트의 "지출" 막대색(#6C5CE7)과 같은 계열이라
// 같은 지표를 가리킨다는 인상을 준다.
const COLORS = [
  "#6C5CE7", "#8B7CF6", "#A5B4FC", "#C4B5FD", "#7C6FE0",
  "#9D8DF1", "#B8A6F9", "#5B4BD6", "#D4C7FC", "#8070E8",
]

export function DonutChart({
  data, valueLabel = "광고비", maxSlices = 8,
}: {
  data: DualAxisPoint[]
  valueLabel?: string
  // 조각이 너무 많으면(날짜가 긴 기간 등) 알아보기 어려워, 상위 N개만
  // 보여주고 나머지는 "기타"로 묶는다.
  maxSlices?: number
}) {
  const sorted = [...data].filter((d) => d.spend > 0).sort((a, b) => b.spend - a.spend)
  const top = sorted.slice(0, maxSlices)
  const restTotal = sorted.slice(maxSlices).reduce((s, d) => s + d.spend, 0)
  const slices = restTotal > 0 ? [...top, { date: "기타", spend: restTotal, right: 0 }] : top

  if (!slices.length) {
    return <div className="flex h-[300px] items-center justify-center text-[12.5px] text-ink-faint">표시할 값이 없습니다</div>
  }

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RePieChart margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <Pie
            data={slices}
            dataKey="spend"
            nameKey="date"
            innerRadius="55%"
            outerRadius="80%"
            paddingAngle={2}
            strokeWidth={2}
          >
            {slices.map((s, i) => (
              <Cell key={s.date} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v) => `${numFmt(Number(v))} (${valueLabel})`} contentStyle={{ fontSize: 12, borderRadius: 10 }} />
          <Legend
            layout="vertical" verticalAlign="middle" align="right"
            wrapperStyle={{ fontSize: 11.5, maxHeight: 280, overflowY: "auto" }}
          />
        </RePieChart>
      </ResponsiveContainer>
    </div>
  )
}
