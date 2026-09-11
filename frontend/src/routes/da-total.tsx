import { createFileRoute } from "@tanstack/react-router"
import { GroupTotalReport, type GroupMediaSpec } from "#/components/GroupTotalReport"
import { COST_METRIC_DEFS, STANDARD_METRIC_DEFS } from "#/lib/report"

// reward 는 rowFilter 없이 전체(버즈빌 CPY 포함)를 그대로 합산한다 — Reward 탭과
// "유튜브 동영상 캠페인" 탭이 reward 소스를 network 로 나눠 보여주는 두 조각일 뿐이라,
// 전체를 한 번만 더하면 두 탭의 합과 같다(이중 집계 방지).
const DA_MEDIA: GroupMediaSpec[] = [
  { source: "meta", label: "Meta", icon: "📘", metricDefs: STANDARD_METRIC_DEFS },
  { source: "taboola", label: "Taboola", icon: "📰", metricDefs: STANDARD_METRIC_DEFS },
  { source: "rtbhouse", label: "RTBH", icon: "🖥️", metricDefs: COST_METRIC_DEFS },
  { source: "reward", label: "Reward(유튜브 포함)", icon: "🎁", metricDefs: COST_METRIC_DEFS },
  { source: "criteo", label: "Criteo", icon: "🎯", metricDefs: COST_METRIC_DEFS },
  { source: "appier", label: "Appier", icon: "🎮", metricDefs: COST_METRIC_DEFS },
  { source: "inmobi", label: "Inmobi", icon: "📲", metricDefs: COST_METRIC_DEFS },
]

export const Route = createFileRoute("/da-total")({
  component: () => (
    <GroupTotalReport
      config={{
        title: "DA 합계",
        badge: "DA",
        media: DA_MEDIA,
        // 전부 원화라 지출을 하나로 합산해도 된다.
        blendSpend: true,
      }}
    />
  ),
})
