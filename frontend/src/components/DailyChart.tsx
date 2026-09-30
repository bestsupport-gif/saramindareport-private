// 일별 추이 라인 차트 — 기존 Chart.js 이중축 라인을 recharts 로 이식
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts"
import type { MetricDef } from "#/lib/report"

export function DailyChart({
  data, metricDefs,
}: {
  data: Record<string, any>[]
  metricDefs: MetricDef[] // 앞의 raw 2개를 좌/우 축에 그림 (기존 동작 동일)
}) {
  const lines = metricDefs.filter((m) => m.raw).slice(0, 2)
  const chartData = data.map((g) => ({ ...g, label: String(g.date).slice(5) }))
  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="#EEF2FA" className="dark:opacity-20" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          {/* width 를 고정 안 하면 recharts 가 눈금 숫자의 자릿수에 맞춰 축
              너비를 자동으로 바꾼다 — 필터를 바꿔 값의 자릿수가 달라질 때마다
              플롯 영역 자체가 좌우로 살짝씩 밀리는 원인이라 고정폭을 준다. */}
          <YAxis yAxisId="left" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={(v: number) => v.toLocaleString("ko-KR")} />
          <YAxis yAxisId="right" orientation="right" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={(v: number) => v.toLocaleString("ko-KR")} />
          <Tooltip formatter={(v) => Number(v).toLocaleString("ko-KR")} labelStyle={{ fontSize: 12 }}
            contentStyle={{ fontSize: 12, borderRadius: 10 }} />
          <Legend verticalAlign="bottom" iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          {lines.map((m, i) => (
            <Line
              key={m.key}
              yAxisId={i === 0 ? "left" : "right"}
              type="monotone"
              dataKey={m.key}
              name={m.label}
              stroke={m.color}
              strokeWidth={2}
              dot={{ r: 1 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
