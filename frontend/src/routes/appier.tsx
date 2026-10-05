import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

const APPIER_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

// 요약 카드 3개: 지출 합계 / 설치 합계(MMP install) / 지원완료 합계(MMP applyCompleted).
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "install", label: "설치 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "applyCompleted", label: "지원완료 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/appier")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "appier",
        source: "appier",
        title: "Appier",
        badge: "DA",
        logo: "/logos/appier.png",
        desc: "매체 리포트 엑셀 업로드 — signup_AOS/iOS·install_iOS 별 성과",
        metricDefs: APPIER_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "install", conversionLabel: "설치" },
        goal: { label: "CPI", unit: "원", currentValue: (t) => (t.install ? t.cost / t.install : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "appier"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["appier"], as: "appier" }] },
        // 구글시트/에어브릿지 자동 연동을 계속 시도했지만 문제가 반복돼(탭 공유,
        // 헤더 포맷 등) 엑셀 업로드로 대체했다 — 아래 버튼으로 올리면 그 즉시
        // 반영되고, PVC 에 저장돼 새로고침해도 유지된다.
        uploadSource: "appier",
        emptyText: "※ 아직 업로드된 데이터가 없습니다 — 위 \"엑셀 업로드\" 버튼으로 리포트를 올려주세요",
      }}
    />
  ),
})
