import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

const RTBH_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

// 요약 카드 3개: 광고비 합계 / 입사지원 수 합계(MMP applyCompleted) / CPA(관례대로
// 지출÷전환, 원 단위).
// ⚠ 한때 "입사지원수 합계 ÷ 지출 금액 합계"(건/원, 예: 0.000223)로 뒤집어
// 뒀었는데, 화면에서 보면 CPA 값이 왜 이렇게 작냐는 혼란만 준다는 피드백으로
// 관례적인 방향(지출÷전환, 원)으로 되돌렸다 — 타불라 CPC 와 같은 이유.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpa = totals.applyCompleted ? totals.cost / totals.applyCompleted : 0
  const prevCpa = prevTotals?.applyCompleted ? prevTotals.cost / prevTotals.applyCompleted : null
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "광고비 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "applyCompleted", label: "입사지원 수 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpa", label: "CPA", value: cpa, unit: "원", prevValue: prevCpa },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/rtbhouse")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "rtbh",
        source: "rtbhouse",
        title: "RTBH",
        logo: "/logos/rtbhouse.png",
        desc: "RTB House API 실시간 연동 — AOS/iOS 서브캠페인별 성과",
        metricDefs: RTBH_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "applyCompleted", conversionLabel: "입사지원" },
        goal: { label: "CPA", unit: "원", currentValue: (t) => (t.applyCompleted ? t.cost / t.applyCompleted : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "rtbhouse"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["rtbhouse"], as: "rtbhouse" }] },
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
