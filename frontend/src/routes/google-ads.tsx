import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('gads') 지표 그대로.
// 사람인SA + 사람인_UAC(WB) 두 계정을 합친 값 — MCC 에는 지표를 요청할 수 없어
// 수집 스크립트가 하위 계정을 각각 조회해 합친다.
// KPI 카드는 raw 앞 3개만 그려진다. CPI 매체라 전환을 앞에 둔다 — ASA 탭이
// 지출·설치·클릭 순인 것과 같은 이유다. 노출은 KPI 에서 빠지지만 표에는 나온다.
const GADS_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "conversions", label: "전환", unit: "건", color: "#3E9A63", raw: true, decimals: 2 },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

export const Route = createFileRoute("/google-ads")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "gads",
        source: "google-ads",
        title: "Google Ads",
        badge: "CPI",
        logo: "/logos/google-ads.webp",
        desc: "Google Ads API 실시간 연동 (사람인SA · 사람인_UAC 합계)",
        metricDefs: GADS_METRIC_DEFS,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        // ⚠ CPI_Raw_Fin 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다.
        mmpMerge: {
          map: [{ match: ["google ads", "googleads"], as: "google-ads" }],
          source: "cpi-mmp",
          metricDefs: CPI_MMP_METRIC_DEFS,
        },
        // 그룹은 매체 자체 수집엔 없고 MMP 병합 데이터(cpi-mmp)에만 있다.
        extraDimensions: [{ key: "adGroup", label: "그룹" }],
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
