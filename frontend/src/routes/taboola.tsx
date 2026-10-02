import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import type { KpiCardSpec } from "#/components/ui"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 클릭 합계 / 평균 CPC.
// ⚠ CPC 정의가 관례(지출÷클릭)와 반대다 — 요청 원문이 "클릭수 합계 ÷ 지출
// 금액 합계"로 명시해서 그대로 구현한다.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpc = totals.spend ? totals.clicks / totals.spend : 0
  const prevCpc = prevTotals?.spend ? prevTotals.clicks / prevTotals.spend : null
  return [
    { key: "spend", label: "지출 합계", value: totals.spend, unit: "원", prevValue: prevTotals?.spend },
    { key: "clicks", label: "클릭 합계", value: totals.clicks, unit: "건", prevValue: prevTotals?.clicks },
    { key: "cpc", label: "평균 CPC", value: cpc, unit: "건/원", decimals: 6, prevValue: prevCpc },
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
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "taboola"인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { channel: "taboola" },
      }}
    />
  ),
})
