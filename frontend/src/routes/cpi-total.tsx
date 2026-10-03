import { createFileRoute } from "@tanstack/react-router"
import { Apple, Search } from "lucide-react"
import { GroupTotalReport, type GroupMediaSpec } from "#/components/GroupTotalReport"
import type { MetricDef } from "#/lib/report"

// asa.tsx / google-ads.tsx 와 동일한 지표 정의 — 통화가 달라(달러/원) 그대로 재사용해서
// 매체별 요약 표에 올바른 단위가 뜨게 한다.
const ASA_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "installs", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "clicks", label: "탭(클릭)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#3E9A63", raw: true },
]
const GADS_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "conversions", label: "전환", unit: "건", color: "#3E9A63", raw: true, decimals: 2 },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

const CPI_MEDIA: GroupMediaSpec[] = [
  {
    source: "asa", label: "ASA", icon: Apple, metricDefs: ASA_METRIC_DEFS,
    mmp: { source: "cpi-mmp", match: ["asa", "apple search ads"], installKey: "installsApp" },
    convertToKRW: true,
  },
  { source: "google-ads", label: "Google Ads", icon: Search, metricDefs: GADS_METRIC_DEFS, mmp: { source: "cpi-mmp", match: ["google ads", "googleads"], installKey: "installsApp" } },
]

export const Route = createFileRoute("/cpi-total")({
  component: () => (
    <GroupTotalReport
      config={{
        title: "CPI 합계",
        badge: "CPI",
        media: CPI_MEDIA,
        // ASA=달러, Google Ads=원 — 통화가 달라 지출은 합산하지 않는다.
        blendSpend: false,
      }}
    />
  ),
})
