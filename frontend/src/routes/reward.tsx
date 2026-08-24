import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

export const Route = createFileRoute("/reward")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "reward",
        source: "reward",
        title: "Reward",
        desc: "AdisonOfferwall · CookieOven · Greenp · Pincrux · Buzzvil (5개 매체 통합)",
        metricDefs: COST_METRIC_DEFS,
        dimension: { key: "network", label: "매체" },
        // Buzzvil의 CPY(유튜브 동영상 구독형) 캠페인은 별도 "유튜브 동영상 캠페인" 탭에서 다룸
        rowFilter: (r) => r.network !== "Buzzvil_CPY",
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
