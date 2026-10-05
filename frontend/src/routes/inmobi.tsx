import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

const INMOBI_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

// 요약 카드 3개: 지출 합계 / 설치 합계(MMP install) / 평균 CPI(=지출÷설치).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpi = totals.install ? totals.cost / totals.install : 0
  const prevCpi = prevTotals?.install ? prevTotals.cost / prevTotals.install : null
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "install", label: "설치 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "cpi", label: "평균 CPI", value: cpi, unit: "원", prevValue: prevCpi },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/inmobi")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "inmobi",
        source: "inmobi",
        title: "Inmobi",
        badge: "DA",
        logo: "/logos/inmobi.png",
        desc: "매체 리포트 엑셀 업로드 — OS별 성과",
        metricDefs: INMOBI_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "install", conversionLabel: "설치" },
        goal: { label: "CPI", unit: "원", currentValue: (t) => (t.install ? t.cost / t.install : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "inmobi"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["inmobi"], as: "inmobi" }] },
        // 구글시트 연동(연월별 RAW 탭)을 계속 시도했지만 문제가 반복돼 엑셀
        // 업로드로 대체했다 — 아래 버튼으로 올리면 그 즉시 반영되고, PVC 에
        // 저장돼 새로고침해도 유지된다.
        uploadSource: "inmobi",
        emptyText: "※ 아직 업로드된 데이터가 없습니다 — 위 \"엑셀 업로드\" 버튼으로 리포트를 올려주세요",
      }}
    />
  ),
})
