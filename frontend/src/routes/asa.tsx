import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('asa') 지표 그대로
const ASA_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "installs", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "clicks", label: "탭(클릭)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#3E9A63", raw: true },
]

export const Route = createFileRoute("/asa")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "asa",
        source: "asa",
        title: "ASA (Apple Search Ads)",
        badge: "CPI",
        logo: "/logos/asa.png",
        desc: "Apple Search Ads API 실시간 연동",
        metricDefs: ASA_METRIC_DEFS,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
