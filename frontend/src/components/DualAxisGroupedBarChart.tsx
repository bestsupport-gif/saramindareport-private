// 그룹명(캠페인) 하나를 골라 그 날짜별 광고비(왼쪽 축) vs 목적 지표(오른쪽
// 축, resolveObjectiveMetric 로 결정)를 나란히 보여주는 이중축 차트.
// 참고 목업대로 "광고비=막대 / 목적 지표=선 + 점선 평균선"의 콤보 형태가
// 기본(세로) 모양이다 — 가로 막대(캠페인/그룹명처럼 날짜가 아닌 카테고리
// 비교용)만 막대 2개를 그대로 쓴다(콤보+평균선은 날짜 축에서만 의미가 있다).
// recharts(기존 프로젝트가 이미 쓰는 라이브러리) 그대로 사용 — 새 의존성 없음.
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
  BarChart,
} from "recharts"

export interface DualAxisPoint {
  date: string
  spend: number
  right: number
}

const numFmt = (v: number) => Math.round(v).toLocaleString("ko-KR")

// 목업의 축 눈금 표기(10M/7.5M, 10K/8K)에 맞춘 축약 포맷 — 툴팁/표는 그대로
// 전체 숫자(numFmt)를 쓰고, 축 눈금만 공간이 좁아 축약한다.
function compactNum(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1_000_000) {
    const n = v / 1_000_000
    return `${Number(n.toFixed(n % 1 === 0 ? 0 : 1)).toLocaleString("ko-KR")}M`
  }
  if (abs >= 1_000) {
    const n = v / 1_000
    return `${Number(n.toFixed(n % 1 === 0 ? 0 : 1)).toLocaleString("ko-KR")}K`
  }
  return numFmt(v)
}

export function DualAxisGroupedBarChart({
  data, rightLabel, spendLabel = "광고비", categorical = false, horizontal = false,
}: {
  data: DualAxisPoint[]
  rightLabel: string
  spendLabel?: string
  // true 면 x축 라벨을 날짜(앞 "YYYY-" 잘라내기)가 아니라 그대로 쓴다 —
  // 캠페인/그룹명처럼 날짜가 아닌 이름을 카테고리로 쓰는 차트용.
  categorical?: boolean
  // true 면 막대를 가로로 눕힌다(recharts 용어로는 layout="vertical") —
  // "그래프 만들기" 차트 모양 선택(세로/가로/도넛) 중 가로 막대용.
  horizontal?: boolean
}) {
  const chartData = data.map((d) => ({ ...d, label: categorical ? String(d.date) : String(d.date).slice(5) }))
  const height = horizontal ? Math.max(220, chartData.length * 32 + 40) : 300

  if (horizontal) {
    // 가로 막대(카테고리 비교용)는 콤보/평균선 개념이 없다 — 막대 2개 그대로.
    return (
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barGap={3}>
            <CartesianGrid stroke="#EEF2FA" className="dark:opacity-20" vertical />
            <YAxis dataKey="label" type="category" width={110} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
            <XAxis xAxisId="left" type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={compactNum} />
            <XAxis xAxisId="right" type="number" orientation="top" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={compactNum} />
            <Tooltip
              cursor={{ fill: "#EEF1F6", radius: 8 }}
              formatter={(v) => numFmt(Number(v))}
              labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
              contentStyle={{ fontSize: 12, borderRadius: 10 }}
            />
            <Legend verticalAlign="bottom" iconType="square" wrapperStyle={{ fontSize: 12 }} />
            <Bar xAxisId="left" dataKey="spend" name={spendLabel} fill="#B5D0FF" radius={[0, 6, 6, 0]} />
            <Bar xAxisId="right" dataKey="right" name={rightLabel} fill="#7A2BE0" radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  // 오른쪽 축 지표의 "기간 평균" — 점선 가로선을 모든 데이터 포인트에 같은
  // 값으로 깔아 Line 하나로 그린다(ReferenceLine 은 범례에 자동으로 안 잡혀
  // 범례 항목을 수동 조립해야 하는데, 이 방식이 훨씬 간단하다).
  const rightAvg = chartData.length ? chartData.reduce((s, d) => s + (Number(d.right) || 0), 0) / chartData.length : 0
  const withAvg = chartData.map((d) => ({ ...d, _avg: rightAvg }))

  // 주말(토/일) 배경 음영 — categorical(날짜가 아닌 캠페인/그룹명) 차트에는
  // 의미가 없어 건너뛴다.
  const weekendBands: { x1: string; x2: string }[] = []
  if (!categorical) {
    withAvg.forEach((d) => {
      const day = new Date(`${d.date}T00:00:00`).getDay()
      if (day === 0 || day === 6) weekendBands.push({ x1: d.label, x2: d.label })
    })
  }

  const legendItems: { value: string; type: "line" | "square"; color: string; dashed?: boolean }[] = [
    { value: `${spendLabel} (왼쪽 축)`, type: "square", color: "#B5D0FF" },
    { value: `${rightLabel} (오른쪽 축)`, type: "line", color: "#7A2BE0" },
    { value: `${rightLabel} 기간 평균`, type: "line", color: "#A77BEA", dashed: true },
    ...(weekendBands.length > 0 ? [{ value: "주말", type: "square" as const, color: "rgba(137,147,168,.18)" }] : []),
  ]

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={withAvg} margin={{ top: 20, right: 8, bottom: 0, left: 8 }} barGap={3}>
          <CartesianGrid stroke="#EEF2FA" className="dark:opacity-20" vertical={false} />
          {/* 목업은 라이트모드 고정 배경(#F5F6F8)을 쓰지만, 다크모드에서는
              그 밝은 회색이 그대로 튀어 보여(배경과 역전) 반투명 회색으로
              대신한다 — 두 테마 모두에서 "살짝 음영진" 느낌만 유지한다. */}
          {weekendBands.map((b, i) => (
            <ReferenceArea key={i} x1={b.x1} x2={b.x2} yAxisId="left" fill="#8993A8" fillOpacity={0.09} ifOverflow="extendDomain" />
          ))}
          <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          {/* width 고정 — 그룹/필터를 바꿔 값의 자릿수가 달라질 때마다 recharts
              가 축 너비를 다시 계산해서 플롯 영역이 좌우로 흔들리는 것을 막는다. */}
          <YAxis
            yAxisId="left" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={compactNum}
            label={{ value: spendLabel, position: "top", offset: 12, fontSize: 11, fill: "#8993A8" }}
          />
          <YAxis
            yAxisId="right" orientation="right" width={56} tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            tickFormatter={compactNum}
            label={{ value: rightLabel, position: "top", offset: 12, fontSize: 11, fill: "#8993A8" }}
          />
          <Tooltip
            formatter={(v) => numFmt(Number(v))}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
            contentStyle={{ fontSize: 12, borderRadius: 10 }}
          />
          <Legend
            verticalAlign="bottom"
            wrapperStyle={{ fontSize: 12 }}
            // 범례 순서를 목업과 같게(광고비 → 지표선 → 평균선 → 주말) 고정한다
            // — recharts 기본은 선/막대 타입별로 먼저 묶어버려 순서가 달라졌다.
            // <Legend> 는 공개 타입에서 payload prop 을 막아놔 content 렌더
            // 함수로 직접 그린다.
            content={() => (
              <ul className="m-0 mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 p-0 text-[12px] text-ink-sub">
                {legendItems.map((it) => (
                  <li key={it.value} className="flex items-center gap-1.5">
                    {it.type === "line" ? (
                      <span
                        className="inline-block h-0 w-[14px] border-t-2"
                        style={{ borderColor: it.color, borderStyle: it.dashed ? "dashed" : "solid" }}
                      />
                    ) : (
                      <span className="inline-block h-[10px] w-[10px] rounded-[2px]" style={{ background: it.color }} />
                    )}
                    {it.value}
                  </li>
                ))}
              </ul>
            )}
          />
          <Bar yAxisId="left" dataKey="spend" name={`${spendLabel} (왼쪽 축)`} fill="#B5D0FF" radius={[4, 4, 0, 0]} legendType="none" />
          <Line
            yAxisId="right" type="monotone" dataKey="right" name={`${rightLabel} (오른쪽 축)`}
            stroke="#7A2BE0" strokeWidth={2.25} dot={{ r: 3, fill: "#7A2BE0", strokeWidth: 0 }} activeDot={{ r: 5 }} legendType="none"
          />
          <Line
            yAxisId="right" type="linear" dataKey="_avg" name={`${rightLabel} 기간 평균`}
            stroke="#A77BEA" strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} legendType="none"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
