import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import type { MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('criteo') 지표 그대로
const CRITEO_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

// 요약 카드 3개: 지출 합계 / 설치 합계(MMP install) / 지원완료 합계(MMP applyCompleted).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "install", label: "설치 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "applyCompleted", label: "지원완료 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/criteo")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "criteo",
        source: "criteo",
        title: "Criteo",
        badge: "DA",
        logo: "/logos/criteo.png",
        logoScale: 2 / 3,
        desc: "Criteo Marketing Solutions API 실시간 연동 (사람인 광고주 advertiser_id 89000)",
        metricDefs: CRITEO_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "install", conversionLabel: "설치" },
        goal: { label: "CPI", unit: "원", currentValue: (t) => (t.install ? t.cost / t.install : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "criteo"인지 확인 못 했다(라이브
        // 시트를 직접 열어보지 못한 상태에서 추가) — 다르면 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["criteo"], as: "criteo" }] },
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
