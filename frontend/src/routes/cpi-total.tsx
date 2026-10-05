import { createFileRoute } from "@tanstack/react-router"
import { Apple, Search } from "lucide-react"
import { GroupTotalReport, type GroupMediaSpec } from "#/components/GroupTotalReport"
import type { KpiCardSpec } from "#/components/ui"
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

// 상단 KPI 카드 3개: 지출 합계(원화 환산, 클릭/노출 합계는 안 보여준다) /
// 설치 합계 / 지원완료 합계. ASA=달러라 원래 지출을 안 더했지만, 매체별
// 요약 표처럼 환율 환산액으로는 더할 수 있어 "원화로 총 얼마 썼는지"
// 카드를 보여준다 — blendSpend(표의 지출 열용) 와는 별개다.
const kpiCards = (totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] => {
  const cpe = totals.totalOpens ? totals.spendWon / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.spendWon / prevTotals.totalOpens : null
  return [
    { key: "spendWon", label: "지출 합계", value: totals.spendWon, unit: "원", prevValue: prevTotals?.spendWon },
    { key: "install", label: "설치 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "applyCompleted", label: "지원완료 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/cpi-total")({
  component: () => (
    <GroupTotalReport
      config={{
        title: "CPI 합계",
        badge: "CPI",
        media: CPI_MEDIA,
        // ASA=달러, Google Ads=원 — 매체별 표의 "지출" 열은 합산하지 않고
        // 매체별로 보여준다(위 kpiCards 의 지출 합계 카드는 환율 환산액
        // 기준이라 따로 계산한다).
        blendSpend: false,
        kpiCards,
      }}
    />
  ),
})
