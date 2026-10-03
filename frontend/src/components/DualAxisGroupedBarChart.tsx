// 그룹명(캠페인) 하나를 골라 그 날짜별 광고비(왼쪽 축) vs 목적 지표(오른쪽
// 축, resolveObjectiveMetric 로 결정)를 나란히 보여주는 이중축 막대 차트.
// recharts(기존 프로젝트가 이미 쓰는 라이브러리) 그대로 사용 — 새 의존성 없음.
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

export interface DualAxisPoint {
  date: string
  spend: number
  right: number
}

const numFmt = (v: number) => Math.round(v).toLocaleString("ko-KR")

export function DualAxisGroupedBarChart({
  data, rightLabel, spendLabel = "광고비", categorical = false,
}: {
  data: DualAxisPoint[]
  rightLabel: string
  spendLabel?: string
  // true 면 x축 라벨을 날짜(앞 "YYYY-" 잘라내기)가 아니라 그대로 쓴다 —
  // 캠페인/그룹명처럼 날짜가 아닌 이름을 카테고리로 쓰는 차트용.
  categorical?: boolean
}) {
  const chartData = data.map((d) => ({ ...d, label: categorical ? String(d.date) : String(d.date).slice(5) }))
  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barGap={3}>
          <CartesianGrid stroke="#EEF2FA" className="dark:opacity-20" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          {/* width 고정 — 그룹/필터를 바꿔 값의 자릿수가 달라질 때마다 recharts
              가 축 너비를 다시 계산해서 플롯 영역이 좌우로 흔들리는 것을 막는다. */}
          <YAxis
            yAxisId="left" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={numFmt}
          />
          <YAxis
            yAxisId="right" orientation="right" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={numFmt}
          />
          {/* hover 시 그 날짜의 막대 쌍 전체를 감싸는 둥근 회색 배경 —
              recharts Tooltip 의 cursor 에 Rectangle 프리셋 속성을 그대로 준다. */}
          <Tooltip
            cursor={{ fill: "#EEF1F6", radius: 8 }}
            formatter={(v) => numFmt(Number(v))}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
            contentStyle={{ fontSize: 12, borderRadius: 10 }}
          />
          <Legend verticalAlign="bottom" iconType="square" wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="left" dataKey="spend" name={spendLabel} fill="#6C5CE7" radius={[6, 6, 0, 0]} />
          <Bar yAxisId="right" dataKey="right" name={rightLabel} fill="#A5B4FC" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
