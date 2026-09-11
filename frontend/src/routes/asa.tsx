import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('asa') 지표 그대로. costKRW 는
// fetch-asa.js 가 한국수출입은행 매매기준율로 환산해 붙여주는 필드 — KPI
// 카드는 raw 앞 3개(지출·설치·클릭)만 그려지므로 순서를 안 바꾸려고 맨 뒤에 둔다.
const ASA_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "installs", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "clicks", label: "탭(클릭)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#3E9A63", raw: true },
  { key: "costKRW", label: "지출(원화 환산)", unit: "원", color: "#8B5CF6", raw: true },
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
        // ⚠ CPI_Raw_Fin 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다.
        mmpMerge: {
          map: [{ match: ["asa", "apple search ads"], as: "asa" }],
          source: "cpi-mmp",
          metricDefs: CPI_MMP_METRIC_DEFS,
        },
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
