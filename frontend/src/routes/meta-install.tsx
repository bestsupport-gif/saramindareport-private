import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import type { KpiCardSpec } from "#/components/ui"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 설치 합계(MMP install) / 평균 CPI(=지출÷설치).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpi = totals.install ? totals.spend / totals.install : 0
  const prevCpi = prevTotals?.install ? prevTotals.spend / prevTotals.install : null
  const cpe = totals.totalOpens ? totals.spend / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.spend / prevTotals.totalOpens : null
  return [
    { key: "spend", label: "지출 합계", value: totals.spend, unit: "원", prevValue: prevTotals?.spend },
    { key: "install", label: "설치 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "cpi", label: "평균 CPI", value: cpi, unit: "원", prevValue: prevCpi },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/meta-install")({
  component: () => (
    <MediaReport
      config={{
        prefix: "metaInstall",
        source: "meta",
        title: "Meta (Install)",
        logo: "/logos/meta.png",
        logoScale: 2 / 3,
        desc: "앱 설치(install) 캠페인 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: "install",
        defaultBucket: "install",
        metricDefs: STANDARD_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "install", conversionLabel: "설치" },
        goal: { label: "CPI", unit: "원", currentValue: (t) => (t.install ? t.spend / t.install : 0) },
        budget: { spendKey: "spend" },
        notes: true,
        // ⚠ meta-store.tsx 와 같은 가정 — 확인 못 했다.
        mmpMerge: { channel: "buzzscreen", objective: "install" },
      }}
    />
  ),
})
