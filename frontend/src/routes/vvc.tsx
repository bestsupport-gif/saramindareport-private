import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"

// "유튜브 동영상 캠페인" 밑에 배치하는 VVC 탭 — Google Ads 탭(google-ads.tsx)의
// 완전한 복제본이다. 구조/로직은 그대로고 prefix/title/route 경로만 다르다
// (prefix 를 다르게 둔 이유는 저장된 필터(localStorage)가 Google Ads 탭과
// 서로 안 섞이게 하려는 것뿐 — 데이터 소스와 지표 정의는 동일하다).
const VVC_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "conversions", label: "전환", unit: "건", color: "#3E9A63", raw: true, decimals: 2 },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

export const Route = createFileRoute("/vvc")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "vvc",
        source: "google-ads",
        title: "VVC",
        badge: "CPI",
        logo: "/logos/google-ads.webp",
        desc: "Google Ads API 실시간 연동 (사람인SA · 사람인_UAC 합계)",
        metricDefs: VVC_METRIC_DEFS,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        // Google Ads 탭과 데이터 소스가 같아(위 주석) MMP 매칭도 그대로 재사용한다.
        mmpMerge: {
          map: [{ match: ["google ads", "googleads"], as: "google-ads" }],
          source: "cpi-mmp",
          metricDefs: CPI_MMP_METRIC_DEFS,
        },
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
