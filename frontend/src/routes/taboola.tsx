import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import type { KpiCardSpec } from "#/components/ui"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 클릭 합계 / 평균 CPC(관례대로 지출÷클릭, 원 단위).
// ⚠ 한때 요청 원문("클릭수 합계 ÷ 지출금액 합계")을 그대로 따라 분자/분모를
// 뒤집어뒀었는데(건/원 단위, 예: 0.024), 화면에서 보면 "평균 CPC가 왜 이렇게
// 작냐"는 혼란만 준다는 피드백으로 관례적인 방향(지출÷클릭, 원)으로 되돌렸다.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpc = totals.clicks ? totals.spend / totals.clicks : 0
  const prevCpc = prevTotals?.clicks ? prevTotals.spend / prevTotals.clicks : null
  const cpe = totals.totalOpens ? totals.spend / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.spend / prevTotals.totalOpens : null
  return [
    { key: "spend", label: "지출 합계", value: totals.spend, unit: "원", prevValue: prevTotals?.spend },
    { key: "clicks", label: "클릭 합계", value: totals.clicks, unit: "건", prevValue: prevTotals?.clicks },
    { key: "cpc", label: "평균 CPC", value: cpc, unit: "원", prevValue: prevCpc },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/taboola")({
  component: () => (
    <MediaReport
      config={{
        prefix: "taboola",
        source: "taboola",
        title: "Taboola",
        logo: "/logos/taboola.png",
        desc: "Taboola Backstage API 실시간 연동 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: null,
        defaultBucket: null,
        metricDefs: STANDARD_METRIC_DEFS,
        kpiCards,
        optimization: { spendKey: "spend", conversionKey: "install", conversionLabel: "설치" },
        goal: { label: "CPC", unit: "원", currentValue: (t) => (t.clicks ? t.spend / t.clicks : 0) },
        budget: { spendKey: "spend" },
        notes: true,
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "taboola"인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { channel: "taboola" },
      }}
    />
  ),
})
