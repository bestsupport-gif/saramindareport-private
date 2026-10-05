import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 회원가입 전체 합계(MMP signup) / CPA(관례대로
// 지출÷전환, 원 단위) — 타불라 CPC 와 같은 이유로 관례 방향으로 통일.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpa = totals.signup ? totals.cost / totals.signup : 0
  const prevCpa = prevTotals?.signup ? prevTotals.cost / prevTotals.signup : null
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "signup", label: "회원가입 전체 합계", value: totals.signup, unit: "건", prevValue: prevTotals?.signup },
    { key: "cpa", label: "CPA", value: cpa, unit: "원", prevValue: prevCpa },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

// 버즈빌은 캠페인명(os 필드에 저장됨, 예: "사람인_CPA_ALL_2608_AOS")에 과금 타입이
// 들어있다 — 기존 CPY(유튜브 동영상) 판별과 같은 방식. CPA 타입만 이 탭에서 다룬다.
export const Route = createFileRoute("/rcpa")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "rcpa",
        source: "reward",
        title: "rCPA",
        badge: "DA",
        desc: "Buzzvil CPA(액션당 과금) 캠페인",
        metricDefs: COST_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "signup", conversionLabel: "회원가입" },
        goal: { label: "CPA", unit: "원", currentValue: (t) => (t.signup ? t.cost / t.signup : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "network", label: "매체" },
        dimensionUi: "multiselect",
        rowFilter: (r) => r.network === "Buzzvil" && /cpa/i.test(String(r.os ?? "")),
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { map: [{ match: ["buzzvil_cpa", "buzzvil"], as: "buzzvil_cpa" }] },
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
