import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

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
        dimension: { key: "network", label: "매체" },
        dimensionUi: "multiselect",
        rowFilter: (r) => r.network !== "Buzzvil_CPY" && !(r.network === "Buzzvil" && /cpa/i.test(String(r.os ?? ""))),
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
