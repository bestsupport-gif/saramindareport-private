import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

const RTBH_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

// 요약 카드 3개: 광고비 합계 / 입사지원 수 합계(MMP applyCompleted) / CPA.
// ⚠ CPA 정의가 관례(지출÷전환)와 반대다 — 요청 원문이 "입사지원수 합계 ÷
// 지출 금액 합계"로 명시해서 그대로 구현한다(임의로 "일반적인 정의"로
// 바꾸지 말라는 지시).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpa = totals.cost ? totals.applyCompleted / totals.cost : 0
  const prevCpa = prevTotals?.cost ? prevTotals.applyCompleted / prevTotals.cost : null
  return [
    { key: "cost", label: "광고비 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "applyCompleted", label: "입사지원 수 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpa", label: "CPA", value: cpa, unit: "건/원", decimals: 6, prevValue: prevCpa },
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
