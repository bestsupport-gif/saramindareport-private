import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

const YT_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

// 요약 카드 3개: 지출 합계 / 전환수(action 필드) / CPA(관례대로 지출÷전환,
// 원 단위) — 타불라 CPC 와 같은 이유로 관례 방향으로 통일.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpa = totals.action ? totals.cost / totals.action : 0
  const prevCpa = prevTotals?.action ? prevTotals.cost / prevTotals.action : null
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "action", label: "전환수", value: totals.action, unit: "건", prevValue: prevTotals?.action },
    { key: "cpa", label: "CPA", value: cpa, unit: "원", prevValue: prevCpa },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/youtube-video")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "ytVideo",
        source: "reward",
        title: "rCPY",
        logo: "/logos/youtube.png",
        logoScale: 2 / 3,
        desc: "버즈빌 CPY 캠페인 (사람인_CPY_ALL 계열)",
        metricDefs: YT_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "action", conversionLabel: "전환" },
        goal: { label: "CPA", unit: "원", currentValue: (t) => (t.action ? t.cost / t.action : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        // rCPA/rCPE 와 같은 패턴 — 이 탭은 버즈빌 CPY 단일 네트워크만 다뤄
        // "매체" 차원 값이 사실상 하나뿐이지만(귀속 비교용은 아님), 이 값이
        // 있어야 "최적화 제안" 배너가 켜진다.
        dimension: { key: "network", label: "매체" },
        dimensionUi: "multiselect",
        // 버즈빌 CPY(유튜브 동영상 구독형) 캠페인만 이 탭에서 다룸
        rowFilter: (r) => r.network === "Buzzvil_CPY",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { map: [{ match: ["buzzvil_cpy", "buzzvil"], as: "buzzvil_cpy" }] },
        statusPrefix: "버즈빌 CPY · ",
        emptyText: "※ 버즈빌 CPY 데이터가 아직 없습니다 (리워드매체 워크플로우 재실행 필요)",
      }}
    />
  ),
})
