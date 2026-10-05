import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS } from "#/lib/report"

// 요약 카드 3개: 지출 합계 / 앱 오픈 수(MMP totalOpens) / CPE(관례대로
// 지출÷전환, 원 단위) — 타불라 CPC 와 같은 이유로 관례 방향으로 통일.
function kpiCards(totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] {
  const cpe = totals.totalOpens ? totals.cost / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.cost / prevTotals.totalOpens : null
  return [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "totalOpens", label: "앱 오픈 수", value: totals.totalOpens, unit: "건", prevValue: prevTotals?.totalOpens },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
    { key: "install", label: "앱 설치수", value: totals.install, unit: "건", prevValue: prevTotals?.install },
  ]
}

// 버즈빌 이외 리워드 매체(AdisonOfferwall/CookieOven/Greenp/Pincrux) 전체 + 버즈빌의
// CPE(참여당 과금) 캠페인. 버즈빌 CPY(유튜브 동영상 구독형)는 "유튜브 동영상 캠페인"
// 탭에서, CPA는 rCPA 탭에서 각각 따로 다루므로 여기서는 제외한다.
export const Route = createFileRoute("/rcpe")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "rcpe",
        source: "reward",
        title: "rCPE",
        badge: "DA",
        desc: "AdisonOfferwall · CookieOven · Greenp · Pincrux · Buzzvil CPE(참여당 과금)",
        metricDefs: COST_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "totalOpens", conversionLabel: "앱 오픈" },
        goal: { label: "CPE", unit: "원", currentValue: (t) => (t.totalOpens ? t.cost / t.totalOpens : 0) },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "network", label: "매체" },
        dimensionUi: "multiselect",
        rowFilter: (r) => r.network !== "Buzzvil_CPY" && !(r.network === "Buzzvil" && /cpa/i.test(String(r.os ?? ""))),
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백). 이 탭은
        // 여러 리워드 매체를 한데 묶어 보여주므로(설명 참고) MMP 쪽도 그만큼
        // 후보 채널명을 넓게 잡는다.
        mmpMerge: {
          map: [{ match: ["buzzvil_cpe", "buzzvil", "adisonofferwall", "cookieoven", "greenp", "pincrux"], as: "reward" }],
        },
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
