// DualAxisGroupedBarChart 와 같은 데이터(날짜별 광고비 vs 목적 지표)를 막대
// 대신 선으로 보여주는 버전 — "추세를 선으로 보고 싶다"는 요청으로
// ChartKind 에 네 번째 옵션("line")으로 추가했다. 데이터/축/툴팁 구성은
// 막대 버전과 동일하게 맞춰서 두 모양을 오갈 때 같은 그래프처럼 읽히게 한다.
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { DualAxisPoint } from "#/components/DualAxisGroupedBarChart"

const numFmt = (v: number) => Math.round(v).toLocaleString("ko-KR")

export function DualAxisLineChart({
  data, rightLabel, spendLabel = "광고비", categorical = false,
}: {
  data: DualAxisPoint[]
  rightLabel: string
  spendLabel?: string
  categorical?: boolean
}) {
  const chartData = data.map((d) => ({ ...d, label: categorical ? String(d.date) : String(d.date).slice(5) }))
  return (
    <div className="w-full" style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="#EEF2FA" className="dark:opacity-20" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <YAxis
            yAxisId="left" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={numFmt}
          />
          <YAxis
            yAxisId="right" orientation="right" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={numFmt}
          />
          <Tooltip
            formatter={(v) => numFmt(Number(v))}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
            contentStyle={{ fontSize: 12, borderRadius: 10 }}
          />
          <Legend verticalAlign="bottom" iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          <Line
            yAxisId="left" type="monotone" dataKey="spend" name={spendLabel}
            stroke="#6C5CE7" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}
          />
          <Line
            yAxisId="right" type="monotone" dataKey="right" name={rightLabel}
            stroke="#A5B4FC" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
