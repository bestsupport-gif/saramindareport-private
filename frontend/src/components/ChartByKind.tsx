// "그래프 만들기"로 생성하는 차트 공통 렌더러 — ChartKindPicker 로 고른
// 모양에 맞는 실제 차트 컴포넌트를 골라 그린다. 여러 섹션(캠페인별/그룹별/
// 소재별 성과)에서 매번 같은 분기를 반복하지 않도록 한 곳에 모았다.
import type { ChartKind } from "#/components/ChartKindPicker"
import { DualAxisGroupedBarChart, type DualAxisPoint } from "#/components/DualAxisGroupedBarChart"
import { DualAxisLineChart } from "#/components/DualAxisLineChart"
import { DonutChart } from "#/components/DonutChart"
import { CalendarHeatmap } from "#/components/CalendarHeatmap"

export function ChartByKind({
  kind, data, rightLabel, spendLabel, categorical,
}: {
  kind: ChartKind
  data: DualAxisPoint[]
  rightLabel: string
  spendLabel?: string
  categorical?: boolean
}) {
  if (kind === "donut") return <DonutChart data={data} valueLabel={spendLabel ?? "광고비"} />
  if (kind === "calendar") return <CalendarHeatmap data={data} valueLabel={rightLabel} />
  if (kind === "line") return <DualAxisLineChart data={data} rightLabel={rightLabel} spendLabel={spendLabel} categorical={categorical} />
  return (
    <DualAxisGroupedBarChart
      data={data}
      rightLabel={rightLabel}
      spendLabel={spendLabel}
      categorical={categorical}
      horizontal={kind === "bar-h"}
    />
  )
}
