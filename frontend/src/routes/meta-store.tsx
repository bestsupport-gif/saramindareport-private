import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import type { KpiCardSpec } from "#/components/ui"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 매출 합계(MMP 구매액) / ROAS(=구매액÷지출×100%).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const roas = totals.spend ? (totals.purchaseAmount / totals.spend) * 100 : 0
  const prevRoas = prevTotals?.spend ? (prevTotals.purchaseAmount / prevTotals.spend) * 100 : null
  const cpe = totals.totalOpens ? totals.spend / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.spend / prevTotals.totalOpens : null
  return [
    { key: "spend", label: "지출 합계", value: totals.spend, unit: "원", prevValue: prevTotals?.spend },
    { key: "purchaseAmount", label: "매출 합계", value: totals.purchaseAmount, unit: "원", prevValue: prevTotals?.purchaseAmount },
    { key: "roas", label: "ROAS", value: roas, unit: "%", decimals: 1, prevValue: prevRoas },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/meta-store")({
  component: () => (
    <MediaReport
      config={{
        prefix: "metaStore",
        source: "meta",
        title: "Meta (사람인스토어)",
        logo: "/logos/meta.png",
        logoScale: 2 / 3,
        desc: "사람인스토어 전환 캠페인 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: "store",
        defaultBucket: "store",
        metricDefs: STANDARD_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "purchaseCompleted", conversionLabel: "구매완료" },
        goal: { label: "ROAS", unit: "%", lowerIsBetter: false, currentValue: (t) => (t.spend ? (t.purchaseAmount / t.spend) * 100 : 0) },
        budget: { spendKey: "spend" },
        notes: true,
        // ⚠ MMP_DA 시트에서 Meta 의 Channel 값이 "meta"가 아니라 "buzzscreen"으로
        // 적재된다는 힌트가 있었다(요청 원문의 제외 규칙 설명 참고) — 확인 못 했다.
        // objective 로 스토어/Install 버킷을 가른다(정확한 문자열도 가정).
        mmpMerge: { channel: "buzzscreen", objective: "store" },
      }}
    />
  ),
})
