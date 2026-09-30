import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('criteo') 지표 그대로
const CRITEO_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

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
